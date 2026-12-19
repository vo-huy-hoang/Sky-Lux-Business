import {
  CUSTOMER_EMAIL_REGEX,
  CUSTOMER_PHONE_FORMAT_REGEX,
  evaluateCustomerContact,
  evaluateCustomerContactWarnings,
  extractEmailFromExcelCell,
  extractPhoneFromExcelCell,
  isValidCustomerEmail,
  isValidCustomerPhone,
  normalizeCustomerEmail,
  normalizeCustomerName,
  normalizeCustomerPhone,
} from './customer-contact-policy';
import { CustomerIdentityIndex } from './queue/customer-identity-index';

describe('customer-contact-policy', () => {
  describe('normalizeCustomerPhone', () => {
    it('normalizes Vietnamese +84 and 84 prefixes to 0-prefixed local numbers', () => {
      expect(normalizeCustomerPhone('+84 90 123 4567')).toBe('0901234567');
      expect(normalizeCustomerPhone('+84 (090) 123-4567')).toBe('0901234567');
      expect(normalizeCustomerPhone('84974231560')).toBe('0974231560');
      expect(normalizeCustomerPhone('+84 24 3999 8888')).toBe('02439998888');
    });

    it('recovers 9-digit numeric Excel phones starting with valid Vietnamese prefixes [235789]', () => {
      expect(normalizeCustomerPhone(974231560)).toBe('0974231560');
      expect(normalizeCustomerPhone('974,231,560')).toBe('0974231560');
      expect(normalizeCustomerPhone(388112233)).toBe('0388112233');
    });

    it('does not turn 9-digit currency totals starting with 1 (e.g. 145,800,000) into 0-prefixed phones', () => {
      expect(normalizeCustomerPhone(145800000)).toBe('145800000');
      expect(normalizeCustomerPhone('145,800,000')).toBe('145800000');
    });

    it('preserves local numbers starting with 084 without falsely stripping 84', () => {
      expect(normalizeCustomerPhone('084 123 4567')).toBe('0841234567');
    });
  });

  describe('extractPhoneFromExcelCell', () => {
    it('extracts labeled numeric Excel phones and 84 country-code integers while rejecting currency sums', () => {
      expect(
        extractPhoneFromExcelCell(974231560, { allowNumericNineDigit: true }),
      ).toBe('0974231560');
      expect(
        extractPhoneFromExcelCell(84974231560, { allowNumericNineDigit: true }),
      ).toBe('0974231560');
      expect(
        extractPhoneFromExcelCell('350.500.000', {
          allowNumericNineDigit: true,
        }),
      ).toBe('');
      expect(
        extractPhoneFromExcelCell('145,800,000*', {
          allowNumericNineDigit: true,
        }),
      ).toBe('');
      expect(
        extractPhoneFromExcelCell(145800000, { allowNumericNineDigit: true }),
      ).toBe('');
    });

    it('extracts clean email cells and skips multi-field banner lines', () => {
      expect(
        extractEmailFromExcelCell('  Địa chỉ email: HuyHoangDN2005@Gmail.com '),
      ).toBe('huyhoangdn2005@gmail.com');
      expect(
        extractEmailFromExcelCell(
          'Hotline: 1900 6868 | Email: booking@skyluxtravel.com',
        ),
      ).toBe('');
      expect(extractEmailFromExcelCell('not-an-email')).toBe('');
    });

    it('rejects unlabeled numeric currency integers (even starting with 3 or 9) when not prefixed', () => {
      expect(
        extractPhoneFromExcelCell(350000000, { allowNumericNineDigit: false }),
      ).toBe('');
      expect(
        extractPhoneFromExcelCell('0974 231 560', {
          allowNumericNineDigit: false,
        }),
      ).toBe('0974231560');
      expect(
        extractPhoneFromExcelCell('+84 974 231 560', {
          allowNumericNineDigit: false,
        }),
      ).toBe('0974231560');
    });
  });

  describe('normalize & validation helpers', () => {
    it('exports single-source regexes and validates emails & phones consistently', () => {
      expect(CUSTOMER_EMAIL_REGEX.test('invoice.vn@satgurutravel.com')).toBe(
        true,
      );
      expect(CUSTOMER_PHONE_FORMAT_REGEX.test('+84 974 231 560')).toBe(true);

      expect(normalizeCustomerEmail('  HuyHoangDN2005@Gmail.COM ')).toBe(
        'huyhoangdn2005@gmail.com',
      );
      expect(normalizeCustomerName('  Đoàn   Văn  Đức ')).toBe('doan van duc');

      expect(isValidCustomerEmail('invoice.vn@satgurutravel.com')).toBe(true);
      expect(isValidCustomerEmail('invalid-email')).toBe(false);

      expect(isValidCustomerPhone('0974231560')).toBe(true);
      expect(isValidCustomerPhone('+84 974 231 560')).toBe(true);
      expect(isValidCustomerPhone('974231560')).toBe(true);
      expect(isValidCustomerPhone('145800000')).toBe(false);
      expect(isValidCustomerPhone('350.500.000')).toBe(false);
      expect(isValidCustomerPhone('--------')).toBe(false);
      expect(isValidCustomerPhone('12345')).toBe(false);
    });
  });

  describe('evaluateCustomerContact & evaluateCustomerContactWarnings', () => {
    const index = new CustomerIdentityIndex([
      {
        id: 'cust-1',
        displayName: 'Công Ty Codluck',
        phone: '0974231560',
        email: 'huyhoangdn2005@gmail.com',
      },
    ]);

    it('reports INVALID_* errors instead of false MISSING_CUSTOMER_CONTACT on malformed inputs', () => {
      const result = evaluateCustomerContact({
        customerName: 'Anh Min',
        phone: 'abc',
        email: 'bad-email',
        identityIndex: index,
      });

      expect(result.errors.map((e) => e.code)).toEqual([
        'INVALID_CUSTOMER_EMAIL',
        'INVALID_CUSTOMER_PHONE',
      ]);
      expect(result.warnings).toEqual([]);
    });

    it('emits structured CUSTOMER_IDENTITY_CONFLICT with matchedField & conflictingCustomerNames and resolves EXISTING when matching', () => {
      const conflictResult = evaluateCustomerContact({
        customerName: 'Võ Huy Hoàng',
        phone: '+84 974 231 560',
        email: 'huyhoangdn2005@gmail.com',
        identityIndex: index,
      });

      expect(conflictResult.normalizedPhone).toBe('0974231560');
      expect(conflictResult.customerResolution?.status).toBe(
        'NEW_TO_BE_CREATED',
      );
      expect(conflictResult.warnings[0]).toEqual(
        expect.objectContaining({
          type: 'CUSTOMER_IDENTITY_CONFLICT',
          matchedField: 'both',
          conflictingCustomerNames: ['Công Ty Codluck'],
        }),
      );

      const matchedResult = evaluateCustomerContact({
        customerName: 'Công Ty Codluck',
        phone: 974231560,
        email: 'HUYHOANGDN2005@GMAIL.COM',
        identityIndex: index,
      });
      expect(matchedResult.errors).toEqual([]);
      expect(matchedResult.warnings).toEqual([]);
      expect(matchedResult.customerResolution).toEqual({
        status: 'EXISTING',
        id: 'cust-1',
        name: 'Công Ty Codluck',
      });
    });

    it('emits MISSING_CUSTOMER_CONTACT when both phone and email are empty', () => {
      const warnings = evaluateCustomerContactWarnings({
        customerName: 'Anh Min',
        phone: '',
        email: '',
        identityIndex: index,
      });

      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toEqual(
        expect.objectContaining({
          type: 'MISSING_CUSTOMER_CONTACT',
          missingFields: ['phone', 'email'],
        }),
      );
    });

    it('emits MISSING_CUSTOMER_CONTACT when only phone, only email, or customerName is missing, while still running conflict detection', () => {
      const phoneMissingWarnings = evaluateCustomerContactWarnings({
        customerName: 'Anh Min',
        phone: '',
        email: 'huyhoangdn2005@gmail.com',
        identityIndex: index,
      });
      expect(phoneMissingWarnings).toEqual([
        expect.objectContaining({
          type: 'MISSING_CUSTOMER_CONTACT',
          missingFields: ['phone'],
        }),
        expect.objectContaining({
          type: 'CUSTOMER_IDENTITY_CONFLICT',
          matchedField: 'email',
        }),
      ]);

      const emailMissingWarnings = evaluateCustomerContactWarnings({
        customerName: 'Anh Min',
        phone: '0912345678',
        email: '',
        identityIndex: index,
      });
      expect(emailMissingWarnings).toEqual([
        expect.objectContaining({
          type: 'MISSING_CUSTOMER_CONTACT',
          missingFields: ['email'],
        }),
      ]);

      const nameMissingWarnings = evaluateCustomerContactWarnings({
        customerName: '',
        phone: '0912345678',
        email: 'ok@example.com',
        identityIndex: index,
      });
      expect(nameMissingWarnings).toEqual([
        expect.objectContaining({
          type: 'MISSING_CUSTOMER_CONTACT',
          missingFields: ['customerName'],
        }),
      ]);

      const phoneMissingWithInvalidEmail = evaluateCustomerContact({
        customerName: 'Anh Min',
        phone: '',
        email: 'invalid-email',
        identityIndex: index,
      });
      expect(phoneMissingWithInvalidEmail.errors.map((e) => e.code)).toEqual([
        'INVALID_CUSTOMER_EMAIL',
      ]);
      expect(phoneMissingWithInvalidEmail.warnings).toEqual([
        expect.objectContaining({
          type: 'MISSING_CUSTOMER_CONTACT',
          missingFields: ['phone'],
        }),
      ]);
    });

    it('emits CUSTOMER_IDENTITY_CONFLICT across +84 / 9-digit Excel phone variants when name differs', () => {
      const warnings = evaluateCustomerContactWarnings({
        customerName: 'Võ Huy Hoàng',
        phone: '+84 974 231 560',
        email: 'huyhoangdn2005@gmail.com',
        identityIndex: index,
      });

      expect(warnings).toHaveLength(1);
      expect(warnings[0].type).toBe('CUSTOMER_IDENTITY_CONFLICT');
      expect(warnings[0].message).toContain('Công Ty Codluck');
    });

    it('returns no contact warnings when phone/email/name match cleanly', () => {
      const warnings = evaluateCustomerContactWarnings({
        customerName: 'CONG TY CODLUCK',
        phone: 974231560 as unknown as string,
        email: 'HUYHOANGDN2005@GMAIL.COM',
        identityIndex: index,
      });

      expect(warnings).toEqual([]);
    });
  });
});
