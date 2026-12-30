import {
  reportFilename,
  revenueOverviewFilename,
  salesReportFilename,
  showPdfPreview,
} from '@/lib/report-download';

describe('report filenames', () => {
  it('includes the sales name and selected period', () => {
    expect(salesReportFilename('Nguyễn Thu Hà', '2026-12'))
      .toBe('Bao-cao-ket-qua-kinh-doanh_Nguyen-Thu-Ha_Thang-2026-12.pdf');
    expect(salesReportFilename('Đào Thị Sự'))
      .toBe('Bao-cao-ket-qua-kinh-doanh_Dao-Thi-Su_Tat-ca-thoi-gian.pdf');
  });

  it('names revenue overview analytical exports by month and format', () => {
    expect(revenueOverviewFilename('2026-12', 'PDF'))
      .toBe('Phan-tich-doanh-thu-chi-phi_Thang-2026-12.pdf');
    expect(revenueOverviewFilename('2026-12', 'XLSX'))
      .toBe('Phan-tich-doanh-thu-chi-phi_Thang-2026-12.xlsx');
  });

  it('names revenue exports by report and date range', () => {
    expect(reportFilename('revenue', '20261201', '20261231', 'PDF'))
      .toBe('Bao-cao-doanh-thu_20261201-20261231.pdf');
    expect(reportFilename('revenue', '20261201', '20261231', 'XLSX'))
      .toBe('Bao-cao-doanh-thu_20261201-20261231.xlsx');
  });

  it('opens the PDF directly in the native viewer', () => {
    jest.useFakeTimers();
    const createUrl = jest.fn().mockReturnValue('blob:report');
    const revokeUrl = jest.fn();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = revokeUrl;
    const replace = jest.fn();
    const preview = { location: { replace }, closed: false } as unknown as Window;
    showPdfPreview(preview, new Blob(['pdf'], { type: 'application/pdf' }));
    expect(replace).toHaveBeenCalledWith('blob:report');
    (preview as any).closed = true;
    jest.advanceTimersByTime(1500);
    expect(revokeUrl).toHaveBeenCalledWith('blob:report');
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    jest.useRealTimers();
  });
});
