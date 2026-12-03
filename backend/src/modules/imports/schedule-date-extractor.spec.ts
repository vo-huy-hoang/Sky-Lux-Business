import * as xlsx from 'xlsx';
import {
  deriveEndDateFromDuration,
  extractDatesFromStagingRecord,
  extractScheduleDatesFromWorkbookSheet,
  extractScheduleRangeFromText,
  isBirthDateLabel,
  normalizeCalendarDate,
} from './schedule-date-extractor';

describe('ScheduleDateExtractor (Deep Module)', () => {
  describe('normalizeCalendarDate', () => {
    it('parses Vietnamese DD/MM/YYYY without US month/day swapping', () => {
      expect(normalizeCalendarDate('02/12/2026')).toBe('2026-12-02');
      expect(normalizeCalendarDate('15/12/2026')).toBe('2026-12-15');
      expect(normalizeCalendarDate('05.12.2026')).toBe('2026-12-05');
      expect(normalizeCalendarDate('05-12-2026')).toBe('2026-12-05');
      expect(normalizeCalendarDate('15/12/26')).toBe('2026-12-15');
    });

    it('parses ISO YYYY-MM-DD and YYYY/MM/DD accurately', () => {
      expect(normalizeCalendarDate('2026-12-02')).toBe('2026-12-02');
      expect(normalizeCalendarDate('2026/12/02')).toBe('2026-12-02');
      expect(normalizeCalendarDate('2026-12-02T17:30:00.000Z')).toBe('2026-12-02');
    });

    it('handles local-midnight Date and UTC-midnight Date without timezone off-by-one shifts', () => {
      const localMidnight = new Date(2026, 11, 2, 0, 0, 0);
      expect(normalizeCalendarDate(localMidnight)).toBe('2026-12-02');

      const utcMidnight = new Date('2026-12-02T00:00:00.000Z');
      expect(normalizeCalendarDate(utcMidnight)).toBe('2026-12-02');
    });

    it('handles native Excel serial numbers', () => {
      const serial = 46358; // 2026-12-02 in Excel 1900 date system
      expect(normalizeCalendarDate(serial)).toBe('2026-12-02');
    });

    it('rejects invalid calendar dates like 31/02/2026 or 15/13/2026', () => {
      expect(normalizeCalendarDate('31/02/2026')).toBeUndefined();
      expect(normalizeCalendarDate('15/13/2026')).toBeUndefined();
      expect(normalizeCalendarDate('not-a-date')).toBeUndefined();
      expect(normalizeCalendarDate('')).toBeUndefined();
    });
  });

  describe('extractScheduleRangeFromText', () => {
    it('extracts prefixed ranges, tilde/den separators, dot separators, and cross-year ranges', () => {
      expect(extractScheduleRangeFromText('Ngày: 15/12 - 18/12/2026')).toEqual({
        startDate: '2026-12-15',
        endDate: '2026-12-18',
        explicitRange: true,
      });

      expect(
        extractScheduleRangeFromText('Thời gian: Từ 02.12.2026 đến 05.12.2026'),
      ).toEqual({
        startDate: '2026-12-02',
        endDate: '2026-12-05',
        explicitRange: true,
      });

      expect(extractScheduleRangeFromText('15/12/2026 ~ 18/12/2026')).toEqual({
        startDate: '2026-12-15',
        endDate: '2026-12-18',
        explicitRange: true,
      });

      expect(extractScheduleRangeFromText('30/12 - 02/01/2027')).toEqual({
        startDate: '2026-12-30',
        endDate: '2027-01-02',
        explicitRange: true,
      });
    });

    it('extracts same-month shorthand ranges (dd1-dd2/mm/yyyy, en-dash, and referenceYear fallback) without misreading single dates', () => {
      expect(extractScheduleRangeFromText('11-14/12/2026')).toEqual({
        startDate: '2026-12-11',
        endDate: '2026-12-14',
        explicitRange: true,
      });

      expect(extractScheduleRangeFromText('11–14/12/2026')).toEqual({
        startDate: '2026-12-11',
        endDate: '2026-12-14',
        explicitRange: true,
      });

      expect(extractScheduleRangeFromText('Ngày: 5-8/1/2027')).toEqual({
        startDate: '2027-01-05',
        endDate: '2027-01-08',
        explicitRange: true,
      });

      expect(
        extractScheduleRangeFromText('11-14/12', { referenceYear: 2026 }),
      ).toEqual({
        startDate: '2026-12-11',
        endDate: '2026-12-14',
        explicitRange: true,
      });

      // Single dash-separated date must still resolve as a single date, never a shorthand range
      expect(extractScheduleRangeFromText('11-12-2026')).toEqual({
        startDate: '2026-12-11',
        explicitRange: false,
      });
    });
  });

  describe('deriveEndDateFromDuration', () => {
    it('derives endDate from startDate and N ngày hints cleanly', () => {
      expect(deriveEndDateFromDuration('2026-12-02', '4 ngày 3 đêm')).toBe(
        '2026-12-05',
      );
      expect(deriveEndDateFromDuration('2026-12-30', '4 ngày 3 đêm')).toBe(
        '2027-01-02',
      );
      expect(deriveEndDateFromDuration('2026-12-02', '1 ngày')).toBe(
        '2026-12-02',
      );
    });
  });

  describe('extractScheduleDatesFromWorkbookSheet', () => {
    it('extracts separate labeled schedule Date cells without colliding with customer dob', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      sheet['B10'] = { v: 'Ngày sinh:', t: 's' };
      sheet['C10'] = { v: new Date('1992-05-10T00:00:00.000Z'), t: 'd' };
      sheet['B11'] = { v: 'Ngày khởi hành:', t: 's' };
      sheet['C11'] = { v: new Date('2026-12-10T00:00:00.000Z'), t: 'd' };
      sheet['E11'] = { v: 'Ngày về:', t: 's' };
      sheet['F11'] = { v: new Date('2026-12-14T00:00:00.000Z'), t: 'd' };

      const result = extractScheduleDatesFromWorkbookSheet(sheet, {
        costHeaderRow: 18,
      });

      expect(isBirthDateLabel('Ngày sinh:')).toBe(true);
      expect(result.startDate).toBe('2026-12-10');
      expect(result.endDate).toBe('2026-12-14');
      expect(result.source).toBe('LABELED_SEPARATE_CELLS');
      expect(result.warnings).toEqual([]);
    });

    it('derives endDate from tourDuration when only Ngày đi is present', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      sheet['B11'] = { v: 'Ngày đi:', t: 's' };
      sheet['C11'] = { v: '02/12/2026', t: 's' };

      const result = extractScheduleDatesFromWorkbookSheet(sheet, {
        costHeaderRow: 18,
        tourDuration: '4 ngày 3 đêm',
      });

      expect(result.startDate).toBe('2026-12-02');
      expect(result.endDate).toBe('2026-12-05');
      expect(result.source).toBe('DURATION_INFERRED');
    });

    it('sets endDate = startDate for single-day tours when no duration or end date is present', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      sheet['B11'] = { v: 'Ngày đi:', t: 's' };
      sheet['C11'] = { v: '20/12/2026', t: 's' };

      const result = extractScheduleDatesFromWorkbookSheet(sheet, {
        costHeaderRow: 18,
      });

      expect(result.startDate).toBe('2026-12-20');
      expect(result.endDate).toBe('2026-12-20');
    });

    it('emits MISSING_SCHEDULE_DATE warning when no schedule date can be found', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      sheet['B10'] = { v: 'Ngày sinh:', t: 's' };
      sheet['C10'] = { v: new Date('1990-01-01T00:00:00.000Z'), t: 'd' };

      const result = extractScheduleDatesFromWorkbookSheet(sheet, {
        costHeaderRow: 18,
      });

      expect(result.startDate).toBeUndefined();
      expect(result.endDate).toBeUndefined();
      expect(result.source).toBe('NONE');
      expect(result.warnings).toEqual(['MISSING_SCHEDULE_DATE']);
    });

    it('extracts same-month shorthand 11-14/12/2026 from workbook sheet cells', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      sheet['E11'] = { v: 'Thời gian:', t: 's' };
      sheet['F11'] = { v: '11-14/12/2026', t: 's' };

      const result = extractScheduleDatesFromWorkbookSheet(sheet, {
        costHeaderRow: 18,
      });

      expect(result.startDate).toBe('2026-12-11');
      expect(result.endDate).toBe('2026-12-14');
      expect(result.source).toBe('LABELED_RANGE');
      expect(result.warnings).toEqual([]);

      const dec10To12Sheet = xlsx.utils.aoa_to_sheet([]);
      dec10To12Sheet['E11'] = { v: 'Thời gian:', t: 's' };
      dec10To12Sheet['F11'] = { v: '10-12/12/2026', t: 's' };
      const dec10To12Result = extractScheduleDatesFromWorkbookSheet(dec10To12Sheet, {
        costHeaderRow: 18,
      });
      expect(dec10To12Result.startDate).toBe('2026-12-10');
      expect(dec10To12Result.endDate).toBe('2026-12-12');
    });
  });

  describe('extractDatesFromStagingRecord', () => {
    it('normalizes DD/MM/YYYY inputs and flags invalid formats or reversed order', () => {
      expect(
        extractDatesFromStagingRecord({
          rawStartDate: '02/12/2026',
          rawEndDate: '05/12/2026',
        }),
      ).toEqual({
        startDate: '2026-12-02',
        endDate: '2026-12-05',
        startDateInvalid: false,
        endDateInvalid: false,
        invalidRangeOrder: false,
      });

      expect(
        extractDatesFromStagingRecord({
          rawStartDate: '11-14/12/2026',
        }),
      ).toEqual({
        startDate: '2026-12-11',
        endDate: '2026-12-14',
        startDateInvalid: false,
        endDateInvalid: false,
        invalidRangeOrder: false,
      });

      expect(
        extractDatesFromStagingRecord({
          rawStartDate: '10/12/2026',
          rawEndDate: '05/12/2026',
        }).invalidRangeOrder,
      ).toBe(true);

      expect(
        extractDatesFromStagingRecord({
          rawStartDate: '31/02/2026',
        }).startDateInvalid,
      ).toBe(true);
    });
  });
});
