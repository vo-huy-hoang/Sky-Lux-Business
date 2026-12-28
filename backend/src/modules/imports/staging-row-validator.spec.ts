import { CUSTOMER_BUDGET_FORMAT } from './customer-budget.parser';
import { CustomerIdentityIndex } from './queue/customer-identity-index';
import { normalizeAndValidateStagingRowSync } from './staging-row-validator';

describe('staging-row-validator (contact policy parity & warning lifecycle)', () => {
  it('rejects currency-formatted phones like 350.500.000 using shared CustomerContactPolicy', () => {
    const result = normalizeAndValidateStagingRowSync({
      incomingRawData: {
        __importFormat: CUSTOMER_BUDGET_FORMAT,
        'Loại hình': 'INBOUND',
        'Tên hồ sơ': 'Tour Đà Nẵng',
        'Tên khách hàng': 'Nguyễn Văn A',
        'Số điện thoại': '350.500.000',
        Email: 'bad-email',
      },
      existingNormalizedData: {},
    });

    expect(result.status).toBe('ERROR');
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Số điện thoại'),
        expect.stringContaining('Email'),
      ]),
    );
  });

  it('blocks missing phone and email and clears the error after correction', () => {
    const missingResult = normalizeAndValidateStagingRowSync({
      incomingRawData: {
        __importFormat: CUSTOMER_BUDGET_FORMAT,
        'Loại hình': 'INBOUND',
        'Tên hồ sơ': 'Tour Đà Nẵng',
        'Tên khách hàng': 'Anh Min',
        'Số điện thoại': '',
        Email: '',
        'Ngày bắt đầu': '2026-12-10',
      },
      existingNormalizedData: {},
    });

    expect(missingResult.status).toBe('ERROR');
    expect(missingResult.normalizedData?.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'MISSING_REQUIRED_CUSTOMER_FIELDS', missingFields: ['phone', 'email'] }),
      ]),
    );

    const resolvedResult = normalizeAndValidateStagingRowSync({
      incomingRawData: {
        __importFormat: CUSTOMER_BUDGET_FORMAT,
        'Loại hình': 'INBOUND',
        'Tên hồ sơ': 'Tour Đà Nẵng',
        'Tên khách hàng': 'Anh Min',
        'Số điện thoại': '+84 974 231 560',
        Email: 'Invoice.VN@Satguru.com',
        'Ngày bắt đầu': '2026-12-10',
      },
      existingNormalizedData: missingResult.normalizedData,
    });

    expect(resolvedResult.status).toBe('VALID');
    expect(resolvedResult.normalizedData?.phone).toBe('0974231560');
    expect(resolvedResult.normalizedData?.email).toBe('invoice.vn@satguru.com');
    expect(resolvedResult.normalizedData?.warnings).toEqual([]);
    expect(resolvedResult.normalizedData?.hasWarning).toBe(false);
  });

  it('evaluates and clears CUSTOMER_IDENTITY_CONFLICT when identityIndex is provided', () => {
    const index = new CustomerIdentityIndex([
      {
        id: 'cust-alpha',
        displayName: 'Công Ty Codluck',
        phone: '0974231560',
        email: 'huyhoangdn2005@gmail.com',
      },
    ]);

    const conflictResult = normalizeAndValidateStagingRowSync({
      incomingRawData: {
        __importFormat: CUSTOMER_BUDGET_FORMAT,
        'Loại hình': 'INBOUND',
        'Tên hồ sơ': 'Tour Codluck',
        'Tên khách hàng': 'Võ Huy Hoàng',
        'Số điện thoại': '974231560',
        Email: 'huyhoangdn2005@gmail.com',
        'Ngày bắt đầu': '2026-12-10',
      },
      existingNormalizedData: {},
      identityIndex: index,
    });

    expect(conflictResult.status).toBe('VALID');
    expect(conflictResult.normalizedData?.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'CUSTOMER_IDENTITY_CONFLICT',
          conflictingCustomerNames: ['Công Ty Codluck'],
        }),
      ]),
    );

    const alignedResult = normalizeAndValidateStagingRowSync({
      incomingRawData: {
        __importFormat: CUSTOMER_BUDGET_FORMAT,
        'Loại hình': 'INBOUND',
        'Tên hồ sơ': 'Tour Codluck',
        'Tên khách hàng': 'Công Ty Codluck',
        'Số điện thoại': '+84 974 231 560',
        Email: 'huyhoangdn2005@gmail.com',
        'Ngày bắt đầu': '2026-12-10',
      },
      existingNormalizedData: conflictResult.normalizedData,
      identityIndex: index,
    });

    expect(alignedResult.status).toBe('VALID');
    expect(alignedResult.normalizedData?.warnings).toEqual([]);
    expect(alignedResult.normalizedData?.customerStatus).toBe('EXISTING');
    expect(alignedResult.normalizedData?.customerId).toBe('cust-alpha');
  });

  it('neutralizes formula-injection prefixes (=, +, -, @, tab, CR) during synchronous staging edits', () => {
    const formulaResult = normalizeAndValidateStagingRowSync({
      incomingRawData: {
        __importFormat: CUSTOMER_BUDGET_FORMAT,
        'Loại hình': 'INBOUND',
        'Mã hồ sơ': '@HYPERLINK("http://evil")',
        'Tên hồ sơ': '=cmd|/c calc!A1',
        'Tên khách hàng': '+SUM(1,2)',
        'Tuyến đường': '\t-1+1',
        'Số điện thoại': '\r=1+1',
        Email: '-bad@invalid',
        'Ngày bắt đầu': '2026-12-10',
      },
      existingNormalizedData: {},
    });

    expect(formulaResult.normalizedData?.code).toBe('\'@HYPERLINK("http://evil")');
    expect(formulaResult.normalizedData?.name).toBe("'=cmd|/c calc!A1");
    expect(formulaResult.normalizedData?.customerName).toBe("'+SUM(1,2)");
    expect(formulaResult.normalizedData?.route).toBe("'\t-1+1");
    expect(formulaResult.normalizedData?.phone).toBe("'\r=1+1");
    expect(formulaResult.normalizedData?.email).toBe("'-bad@invalid");
  });
});
