import { validImportFixture } from '../../../common/testing/import-fixtures';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ImportProcessor } from './import.processor';
import { ImportSession } from '../entities/import-session.entity';
import { ImportRow } from '../entities/import-row.entity';
import { ImportError } from '../entities/import-error.entity';
import { Customer } from '../../customers/entities/customer.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { Dossier } from '../../dossiers/entities/dossier.entity';
import { CUSTOMER_BUDGET_FORMAT } from '../customer-budget.parser';

describe('ImportProcessor', () => {
  let processor: ImportProcessor;
  let sessionRepository: any;
  let rowRepository: any;
  let errorRepository: any;
  let customerRepository: any;
  let supplierRepository: any;
  let dossierRepository: any;

  beforeEach(async () => {
    sessionRepository = {
      findOne: jest.fn(),
      update: jest.fn(),
    };

    rowRepository = {
      delete: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn(),
      find: jest.fn(),
    };

    errorRepository = {
      delete: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn(),
    };

    customerRepository = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((dto) => dto),
      save: jest.fn((entity) =>
        Promise.resolve({ id: 'auto-cust-uuid', ...entity }),
      ),
    };

    supplierRepository = {
      find: jest.fn().mockResolvedValue([]),
    };

    const mockQueryBuilder: any = {
      where: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };

    dossierRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
      _mockQueryBuilder: mockQueryBuilder,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportProcessor,
        {
          provide: getRepositoryToken(ImportSession),
          useValue: sessionRepository,
        },
        {
          provide: getRepositoryToken(ImportRow),
          useValue: rowRepository,
        },
        {
          provide: getRepositoryToken(ImportError),
          useValue: errorRepository,
        },
        {
          provide: getRepositoryToken(Customer),
          useValue: customerRepository,
        },
        {
          provide: getRepositoryToken(Supplier),
          useValue: supplierRepository,
        },
        {
          provide: getRepositoryToken(Dossier),
          useValue: dossierRepository,
        },
      ],
    }).compile();

    processor = module.get<ImportProcessor>(ImportProcessor);
  });

  describe('handleValidateRows with dynamic mappingConfig', () => {
    it.each([
      ['HANDE2701', 'VALID'],
      ['Nguyễn Văn A', 'ERROR'],
    ])('checks the existing customer name for code HANDE2701 (%s)', async (storedName, status) => {
      sessionRepository.findOne.mockResolvedValue({ id: 'session-name', organizationId: 'org-id' });
      rowRepository.find.mockResolvedValue([{
        id: 'row-name', rowNumber: 1, status: 'PENDING',
        rawData: validImportFixture({
          __importFormat: CUSTOMER_BUDGET_FORMAT,
          'Mã hồ sơ': 'D-001',
          'Tên hồ sơ': 'Tour Codluck',
          'Mã khách hàng': 'HANDE2701',
          'Tên khách hàng': 'Võ Huy Hoàng',
          'Số điện thoại': '0974231560',
          Email: 'huyhoangdn2005@gmail.com',
          'Loại hình': 'INBOUND',
        }),
      }]);
      customerRepository.findOne.mockResolvedValue({
        id: 'customer-1', code: 'HANDE2701', displayName: storedName,
      });
      await (processor as any).handleValidateRows('session-name');
      const row = rowRepository.save.mock.calls[0][0];
      expect(row.status).toBe(status);
      expect(row.normalizedData.customerName).toBe('Võ Huy Hoàng');
      if (status === 'VALID') {
        expect(row.normalizedData.customerResolution.name).toBe('Võ Huy Hoàng');
      } else {
        expect(errorRepository.save).toHaveBeenCalledWith(
          expect.arrayContaining([expect.objectContaining({
            errorMessage: expect.stringContaining('khác tên trong Excel'),
          })]),
        );
      }
    });

    it('should validate using default Vietnamese column headers when no template exists', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-1',
          rowNumber: 2,
          rawData: validImportFixture({
            'Mã hồ sơ': 'D-001',
            'Tên hồ sơ': 'My Dossier',
            'Mã khách hàng': 'KH001',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue({ id: 'cust-uuid' });

      // Run private method by casting to any
      await (processor as any).handleValidateRows('session-id');

      expect(rowRepository.save).toHaveBeenCalled();
      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('VALID');
      expect(savedRow.normalizedData).toEqual(
        expect.objectContaining({
          code: 'D-001',
          name: 'My Dossier',
          customerId: 'cust-uuid',
          customerStatus: 'EXISTING',
          customerCode: 'KH001',
          route: '',
          startDate: undefined,
          endDate: undefined,
          priority: 'MEDIUM',
        }),
      );
    });

    it('should validate using custom English column headers from template mappingConfig', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        template: {
          mappingConfig: {
            codeColumn: 'Dossier Code',
            nameColumn: 'Dossier Name',
            customerColumn: 'Cust ID',
          },
        },
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-1',
          rowNumber: 2,
          rawData: validImportFixture({
            'Dossier Code': 'D-ENG-99',
            'Dossier Name': 'English Dossier',
            'Cust ID': 'KH999',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue({ id: 'cust-uuid-99' });

      await (processor as any).handleValidateRows('session-id');

      expect(rowRepository.save).toHaveBeenCalled();
      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('VALID');
      expect(savedRow.normalizedData.code).toBe('D-ENG-99');
      expect(savedRow.normalizedData.name).toBe('English Dossier');
      expect(savedRow.normalizedData.customerId).toBe('cust-uuid-99');
    });

    it('should validate and normalize customer fields (name, phone, email, dateOfBirth) properly', async () => {
      const mockSession = {
        id: 'session-id-custom',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-valid',
          rowNumber: 2,
          rawData: validImportFixture({
            'Mã hồ sơ': 'D-002',
            'Tên hồ sơ': 'Tour Da Nang',
            'Mã khách hàng': 'KH002',
            'Tên khách hàng': 'Tran Van B',
            'Số điện thoại': '0987654321',
            Email: 'vanb@example.com',
            'Ngày sinh nhật': '1995-10-20',
          }),
          status: 'PENDING',
        },
        {
          id: 'row-invalid-email-phone',
          rowNumber: 3,
          rawData: validImportFixture({
            'Mã hồ sơ': 'D-003',
            'Tên hồ sơ': 'Tour Nha Trang',
            'Mã khách hàng': 'KH003',
            'Số điện thoại': 'abc-not-phone',
            Email: 'invalid-email',
            'Ngày sinh nhật': '2099-01-01',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockImplementation(({ where }: any) => {
        if (where.code === 'KH002')
          return Promise.resolve({ id: 'cust-uuid-2' });
        if (where.code === 'KH003')
          return Promise.resolve({ id: 'cust-uuid-3' });
        return Promise.resolve(null);
      });

      await (processor as any).handleValidateRows('session-id-custom');

      expect(rowRepository.save).toHaveBeenCalledTimes(2);

      // Row 1 should be valid with normalized customer data
      const validRow = rowRepository.save.mock.calls[0][0];
      expect(validRow.status).toBe('VALID');
      expect(validRow.normalizedData.customerName).toBe('Tran Van B');
      expect(validRow.normalizedData.phone).toBe('0987654321');
      expect(validRow.normalizedData.email).toBe('vanb@example.com');
      expect(validRow.normalizedData.dateOfBirth).toBe('1995-10-20');

      // Row 2 should have validation errors while preserving parsed preview normalizedData
      const errorRow = rowRepository.save.mock.calls[1][0];
      expect(errorRow.status).toBe('ERROR');
      expect(errorRow.normalizedData).toEqual(
        expect.objectContaining({
          code: 'D-003',
          name: 'Tour Nha Trang',
          customerId: 'cust-uuid-3',
          customerStatus: 'EXISTING',
          customerCode: 'KH003',
          phone: 'abc-not-phone',
          email: 'invalid-email',
        }),
      );
      expect(errorRepository.save).toHaveBeenCalled();
    });

    it('should preserve parsed preview normalizedData (dates, customerStatus, importFormat, costLines) when a budget row fails another validation rule', async () => {
      const mockSession = {
        id: 'session-error-preview-fidelity',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-budget-err-preview',
          rowNumber: 1,
          rawData: validImportFixture({
            'Mã hồ sơ': 'IMP-SATGURU-ERR',
            'Tên hồ sơ': 'SATGURU TOUR WITH BAD PHONE',
            'Tên khách hàng': 'Ms. Priya',
            'Số điện thoại': 'not-a-phone!!!',
            Email: 'booking@satguru.com',
            'Tuyến đường': 'Hà Nội - Hạ Long',
            'Ngày bắt đầu': '2026-12-11',
            'Ngày kết thúc': '2026-12-14',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
            __revenueLines: [],
            __costLines: [
              {
                description: 'Placeholder Row',
                quantity: 0,
                multiplier: 0,
                unitPrice: 0,
                sourceAmount: 0,
                sortOrder: 0,
              },
            ],
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.find.mockResolvedValue([
        {
          id: 'existing-satguru',
          code: 'KH-SATGURU',
          displayName: 'SATGURU Travel',
          email: 'booking@satguru.com',
        },
      ]);

      await (processor as any).handleValidateRows(
        'session-error-preview-fidelity',
      );

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('ERROR');
      expect(savedRow.normalizedData).not.toBeNull();
      expect(savedRow.normalizedData).toEqual(
        expect.objectContaining({
          code: 'IMP-SATGURU-ERR',
          name: 'SATGURU TOUR WITH BAD PHONE',
          customerId: undefined,
          customerStatus: 'NEW_TO_BE_CREATED',
          customerName: 'Ms. Priya',
          email: 'booking@satguru.com',
          route: 'Hà Nội - Hạ Long',
          startDate: '2026-12-11',
          endDate: '2026-12-14',
          importFormat: CUSTOMER_BUDGET_FORMAT,
        }),
      );
      expect(savedRow.normalizedData.costLines).toHaveLength(1);
    });

    it('should NOT create customer in database during validation when customer code does not exist in CRM (read-only validation)', async () => {
      const mockSession = {
        id: 'session-autocreate',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-new-cust',
          rowNumber: 2,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-NEW-01',
            'Tên hồ sơ': 'Tour Phu Quoc 3N2D',
            'Mã khách hàng': 'KH-BRAND-NEW',
            'Tên khách hàng': 'Le Thi C',
            'Số điện thoại': '0933445566',
            Email: 'lethic@gmail.com',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue(null); // Not found

      await (processor as any).handleValidateRows('session-autocreate');

      // Crucial: Customer table must NOT be mutated during validation!
      expect(customerRepository.save).not.toHaveBeenCalled();

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('VALID');
      expect(savedRow.normalizedData.customerId).toBeUndefined();
      expect(savedRow.normalizedData.customerStatus).toBe('NEW_TO_BE_CREATED');
      expect(savedRow.normalizedData.customerCode).toBe('KH-BRAND-NEW');
      expect(savedRow.normalizedData.customerName).toBe('Le Thi C');
    });

    it('should allow duplicate dossier codes during import validation', async () => {
      const mockSession = {
        id: 'session-dup',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-dup-1',
          rowNumber: 2,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-DUPLICATE',
            'Tên hồ sơ': 'Tour 1',
            'Mã khách hàng': 'KH001',
          }),
          status: 'PENDING',
        },
        {
          id: 'row-dup-2',
          rowNumber: 3,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-DUPLICATE',
            'Tên hồ sơ': 'Tour 2',
            'Mã khách hàng': 'KH001',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue({ id: 'cust-uuid' });

      await (processor as any).handleValidateRows('session-dup');

      expect(rowRepository.save.mock.calls[0][0].status).toBe('VALID');
      expect(rowRepository.save.mock.calls[1][0].status).toBe('VALID');
      expect(errorRepository.save).not.toHaveBeenCalled();
    });

    it('should reject invalid date range when endDate is before startDate', async () => {
      const mockSession = {
        id: 'session-invalid-dates',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-date-error',
          rowNumber: 2,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-DATE-ERR',
            'Tên hồ sơ': 'Tour Logic Error',
            'Mã khách hàng': 'KH001',
            'Ngày bắt đầu': '2026-10-10',
            'Ngày kết thúc': '2026-10-05',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue({ id: 'cust-uuid' });

      await (processor as any).handleValidateRows('session-invalid-dates');

      expect(errorRepository.save).toHaveBeenCalled();
      const savedErrors = errorRepository.save.mock.calls[0][0];
      expect(
        savedErrors.some((e: any) =>
          e.errorMessage.includes('không thể trước'),
        ),
      ).toBe(true);
    });

    it('should sanitize formula injection values starting with =, +, -, @', async () => {
      const mockSession = {
        id: 'session-sanitize',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-formula',
          rowNumber: 2,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-SAFE',
            'Tên hồ sơ': '=cmd|/c calc!A1',
            'Mã khách hàng': 'KH001',
            'Tuyến đường': '\t+SUM(1,2)',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue({ id: 'cust-uuid' });

      await (processor as any).handleValidateRows('session-sanitize');

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('VALID');
      expect(savedRow.normalizedData.name).toBe("'=cmd|/c calc!A1");
      expect(savedRow.normalizedData.route).toBe("'\t+SUM(1,2)");
    });

    it('should mark NEW_TO_BE_CREATED when phone matches an existing customer with a different name (Method A)', async () => {
      const mockSession = {
        id: 'session-customer-phone-diff-name',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-customer-phone-diff-name',
          rowNumber: 1,
          rawData: validImportFixture({
            'Mã hồ sơ': 'IMP-PHONE-DIFF-NAME-01',
            'Tên hồ sơ': 'Tour Phone Different Name',
            'Tên khách hàng': 'Nguyễn Văn B',
            Email: 'nguyenvanb@gmail.com',
            'Số điện thoại': '0974231555',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          normalizedData: {
            customerId: 'stale-old-customer',
            customerStatus: 'EXISTING',
            customerResolution: {
              status: 'EXISTING',
              id: 'stale-old-customer',
              name: 'Nguyễn Văn D',
            },
          },
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.find.mockResolvedValue([
        {
          id: 'existing-customer',
          code: 'KH-EX-01',
          displayName: 'Nguyễn Văn D',
          email: 'nguyenvand@gmail.com',
          phone: '0974231555',
        },
      ]);

      await (processor as any).handleValidateRows(
        'session-customer-phone-diff-name',
      );

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('VALID');
      expect(errorRepository.save).not.toHaveBeenCalled();
      expect(savedRow.normalizedData.customerId).toBeUndefined();
      expect(savedRow.normalizedData.customerStatus).toBe('NEW_TO_BE_CREATED');
      expect(savedRow.normalizedData.customerName).toBe('Nguyễn Văn B');
      expect(savedRow.normalizedData.customerResolution).toEqual({
        status: 'NEW_TO_BE_CREATED',
        code: undefined,
        name: 'Nguyễn Văn B',
      });
    });

    it('should reuse existing customer when normalized name AND phone match (even when email is new)', async () => {
      const mockSession = {
        id: 'session-customer-name-phone-match',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-customer-name-phone-match',
          rowNumber: 1,
          rawData: validImportFixture({
            'Mã hồ sơ': 'IMP-NAME-PHONE-MATCH-01',
            'Tên hồ sơ': 'Tour Returning Customer',
            'Tên khách hàng': 'nguyen van d',
            Email: 'newemail@gmail.com',
            'Số điện thoại': '0974 231 555',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.find.mockResolvedValue([
        {
          id: 'existing-customer',
          code: 'KH-EX-01',
          displayName: 'Nguyễn Văn D',
          email: 'nguyenvand@gmail.com',
          phone: '0974231555',
        },
      ]);

      await (processor as any).handleValidateRows(
        'session-customer-name-phone-match',
      );

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('VALID');
      expect(errorRepository.save).not.toHaveBeenCalled();
      expect(savedRow.normalizedData.customerId).toBe('existing-customer');
      expect(savedRow.normalizedData.customerStatus).toBe('EXISTING');
      expect(savedRow.normalizedData.customerName).toBe('nguyen van d');
      expect(savedRow.normalizedData.customerResolution).toEqual(
        expect.objectContaining({
          status: 'EXISTING',
          id: 'existing-customer',
          name: 'Nguyễn Văn D',
        }),
      );
    });

    it('blocks agency import when phone is blank even if email is shared', async () => {
      const mockSession = {
        id: 'session-shared-agency-email',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-shared-agency-email',
          rowNumber: 1,
          rawData: validImportFixture({
            'Mã hồ sơ': 'IMP-SATGURU-01',
            'Tên hồ sơ': 'SATGURU HANOI TOUR',
            'Tên khách hàng': 'Ms. Priya (SATGURU)',
            Email: 'booking@satguru.com',
            'Số điện thoại': '',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.find.mockResolvedValue([
        {
          id: 'existing-satguru',
          code: 'KH-SATGURU',
          displayName: 'SATGURU Travel',
          email: 'booking@satguru.com',
          phone: '02439998888',
        },
      ]);

      await (processor as any).handleValidateRows(
        'session-shared-agency-email',
      );

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('ERROR');
      expect(errorRepository.save).toHaveBeenCalled();
      expect(savedRow.normalizedData.customerId).toBeUndefined();
      expect(savedRow.normalizedData.customerStatus).toBe('NEW_TO_BE_CREATED');
      expect(savedRow.normalizedData.customerName).toBe('Ms. Priya (SATGURU)');
      expect(savedRow.normalizedData.email).toBe('booking@satguru.com');
    });

    it('should allow import without blocking and mark NEW_TO_BE_CREATED when phone and email match different existing customers with different names', async () => {
      const mockSession = {
        id: 'session-cross-customer-nonblocking',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-cross-customer-nonblocking',
          rowNumber: 1,
          rawData: validImportFixture({
            'Mã hồ sơ': 'IMPORT-CROSS-CUSTOMER',
            'Tên hồ sơ': 'Tour Cross Customer',
            'Tên khách hàng': 'Nguyễn Văn E',
            Email: 'nguyenvane@gmail.com',
            'Số điện thoại': '0974231000',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.find.mockResolvedValue([
        {
          id: 'phone-customer',
          displayName: 'Khách hàng theo phone',
          email: 'phone@example.com',
          phone: '0974231000',
        },
        {
          id: 'email-customer',
          displayName: 'Khách hàng theo email',
          email: 'nguyenvane@gmail.com',
          phone: '0974231999',
        },
      ]);

      await (processor as any).handleValidateRows(
        'session-cross-customer-nonblocking',
      );

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('VALID');
      expect(errorRepository.save).not.toHaveBeenCalled();
      expect(savedRow.normalizedData.customerId).toBeUndefined();
      expect(savedRow.normalizedData.customerStatus).toBe('NEW_TO_BE_CREATED');
      expect(savedRow.normalizedData.customerName).toBe('Nguyễn Văn E');
    });

    it('should allow repeated full phone/email pairs for multiple dossiers', async () => {
      const mockSession = {
        id: 'session-repeated-customer',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const sharedContact = {
        Email: 'same-customer@example.com',
        'Số điện thoại': '0974231001',
        __importFormat: CUSTOMER_BUDGET_FORMAT,
      };
      const mockRows = [
        {
          id: 'row-shared-1',
          rowNumber: 1,
          rawData: validImportFixture({
            ...sharedContact,
            'Mã hồ sơ': 'IMPORT-SHARED-1',
            'Tên hồ sơ': 'Tour Shared 1',
            'Tên khách hàng': 'Nguyễn Văn F',
          }),
          status: 'PENDING',
        },
        {
          id: 'row-shared-2',
          rowNumber: 2,
          rawData: validImportFixture({
            ...sharedContact,
            'Mã hồ sơ': 'IMPORT-SHARED-2',
            'Tên hồ sơ': 'Tour Shared 2',
            'Tên khách hàng': 'Nguyễn Văn F',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);

      await (processor as any).handleValidateRows('session-repeated-customer');

      expect(rowRepository.save.mock.calls[0][0].status).toBe('VALID');
      expect(rowRepository.save.mock.calls[1][0].status).toBe('VALID');
      expect(errorRepository.save).not.toHaveBeenCalled();
    });

    it('should allow overlapping dates when the company name is different', async () => {
      const mockSession = {
        id: 'session-overlap-different-company',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      dossierRepository.find.mockResolvedValue([
        {
          name: 'TOUR CÔNG TY ABC',
          startDate: '2026-09-30',
          endDate: '2026-10-02',
        },
      ]);

      const mockRows = [
        {
          id: 'row-overlap-different-company',
          rowNumber: 1,
          rawData: validImportFixture({
            'Mã hồ sơ': 'IMP-300926-TOUR-CONG-TY-XYZ',
            'Tên hồ sơ': 'TOUR CÔNG TY XYZ',
            'Tên khách hàng': 'Nguyễn Văn XYZ',
            'Ngày bắt đầu': '2026-09-30',
            'Ngày kết thúc': '2026-10-02',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);

      await (processor as any).handleValidateRows(
        'session-overlap-different-company',
      );

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('VALID');
      expect(errorRepository.save).not.toHaveBeenCalled();
    });

    it('should allow overlapping dates when the company name is the same', async () => {
      const mockSession = {
        id: 'session-overlap-same-company',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      dossierRepository.find.mockResolvedValue([
        {
          name: 'TOUR CÔNG TY ABC',
          startDate: '2026-09-30',
          endDate: '2026-10-02',
        },
      ]);

      const mockRows = [
        {
          id: 'row-overlap-same-company',
          rowNumber: 1,
          rawData: validImportFixture({
            'Mã hồ sơ': 'IMP-011026-TOUR-CONG-TY-ABC',
            'Tên hồ sơ': 'tour cong ty abc',
            'Tên khách hàng': 'Nguyễn Văn ABC',
            'Ngày bắt đầu': '2026-09-30',
            'Ngày kết thúc': '2026-10-02',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);

      await (processor as any).handleValidateRows(
        'session-overlap-same-company',
      );

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('VALID');
      expect(errorRepository.save).not.toHaveBeenCalled();
    });

    it('persists financialReconciliation and resolves suppliers in normalizedData for budget imports', () => {
      const mockSession = {
        id: 'session-budget-norm',
        organizationId: 'org-id',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-budget-norm',
          rowNumber: 1,
          rawData: validImportFixture({
            'Mã hồ sơ': 'IMP-300726-TOUR-ABC',
            'Tên hồ sơ': 'TOUR CÔNG TY ABC',
            'Tên khách hàng': 'Nguyễn Văn A',
            'Số điện thoại': '0974231555',
            'Ngày bắt đầu': '2026-07-30',
            'Ngày kết thúc': '2026-08-02',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
            __businessLineCode: 'TOUR_DOMESTIC',
            __businessLineName: 'TOUR',
            __marketTypeCode: 'DOMESTIC',
            __marketTypeName: 'NỘI ĐỊA',
            __revenueLines: [
              {
                description: 'Người lớn',
                quantity: 30,
                unitPrice: 4500000,
                sortOrder: 0,
              },
            ],
            __costLines: [
              {
                description: 'Khách sạn Mường Thanh',
                supplierName: 'Mường Thanh',
                quantity: 10,
                multiplier: 3,
                unitPrice: 1000000,
                sourceAmount: 30000000,
                vatRate: 10,
                sortOrder: 0,
              },
            ],
            __sourceSummary: {
              totalRevenue: 135000000,
              totalCost: 30000000,
            },
            __financialReconciliation: {
              calculatedRevenue: 135000000,
              calculatedCost: 30000000,
              calculatedGrossProfit: 105000000,
              calculatedProfitMarginPercent: 77.78,
              revenueDelta: 0,
              costDelta: 0,
              profitDelta: 0,
              status: 'MATCHED',
              warnings: [],
            },
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);

      return (processor as any)
        .handleValidateRows('session-budget-norm')
        .then(() => {
          const savedRow = rowRepository.save.mock.calls[0][0];
          expect(savedRow.status).toBe('VALID');
          expect(savedRow.normalizedData.financialReconciliation).toBeDefined();
          expect(savedRow.normalizedData.financialReconciliation.status).toBe(
            'MATCHED',
          );
          expect(savedRow.normalizedData.supplierResolution).toBeDefined();
          expect(savedRow.normalizedData.supplierResolution).toHaveLength(1);
          expect(savedRow.normalizedData.supplierResolution[0].name).toBe(
            'Mường Thanh',
          );
        });
    });
  });

  describe('handleParseExcel error boundary for Customer Budget', () => {
    it('captures BUDGET_FORMAT_ERROR and avoids silent fallback to dossier rows when budget header is missing', async () => {
      // Create a mock workbook with DỰ TRÙ title but no STT header
      const xlsx = require('xlsx');
      const fs = require('fs');
      const sheet = xlsx.utils.aoa_to_sheet([]);
      sheet['A9'] = { v: 'DỰ TRÙ DOANH THU', t: 's' };
      sheet['D9'] = { v: 'TOUR MALFORMED', t: 's' };
      // Note: deliberately NO STT cell
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

      const mockFilePath = 'temp-malformed-budget.xlsx';
      xlsx.writeFile(workbook, mockFilePath);

      try {
        sessionRepository.findOne.mockResolvedValue({
          id: 'session-malformed-budget',
          organizationId: 'org-id',
        });

        const mockJob: any = {
          data: {
            sessionId: 'session-malformed-budget',
            filePath: mockFilePath,
          },
        };

        await (processor as any).handleParseExcel(mockJob);
        expect(fs.existsSync(mockFilePath)).toBe(true);

        // Verify error boundary: Exactly 1 error row saved with BUDGET_FORMAT_ERROR
        expect(errorRepository.save).toHaveBeenCalled();
        const savedError = errorRepository.save.mock.calls[0][0];
        expect(savedError.errorCode).toBe('BUDGET_FORMAT_ERROR');
        expect(savedError.errorMessage).toContain(
          'Đã nhận diện file Dự toán tour',
        );

        // Verify session updated to READY_FOR_REVIEW with errorRows = 1
        expect(sessionRepository.update).toHaveBeenCalledWith(
          'session-malformed-budget',
          expect.objectContaining({
            errorRows: 1,
            validRows: 0,
            totalRows: 1,
          }),
        );
      } finally {
        if (fs.existsSync(mockFilePath)) {
          fs.unlinkSync(mockFilePath);
        }
      }
    });
  });

  describe('Active Dossier Duplicate Detection & Soft Warnings', () => {
    it('Layer 1: emits soft warning and maintains VALID status when dossier code matches active dossier', async () => {
      const mockSession = {
        id: 'session-dup-code',
        organizationId: 'org-test',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-dup-code',
          rowNumber: 2,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-ACTIVE-100',
            'Tên hồ sơ': 'Tour Hạ Long 3N2Đ',
            'Mã khách hàng': 'KH001',
            'Ngày bắt đầu': '2026-08-01',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue({
        id: 'cust-uuid',
        code: 'KH001',
      });

      // Active dossier found by code
      dossierRepository.findOne.mockResolvedValue({
        id: 'active-dossier-uuid-1',
        code: 'TOUR-ACTIVE-100',
        name: 'Existing Active Hạ Long Tour',
      });

      await (processor as any).handleValidateRows('session-dup-code');

      expect(rowRepository.save).toHaveBeenCalled();
      const savedRow = rowRepository.save.mock.calls[0][0];

      // Non-blocking: status must remain VALID
      expect(savedRow.status).toBe('VALID');
      expect(savedRow.normalizedData.hasWarning).toBe(true);
      expect(savedRow.normalizedData.warnings).toHaveLength(1);
      expect(savedRow.normalizedData.warnings[0]).toEqual({
        type: 'DUPLICATE_ACTIVE_DOSSIER',
        existingDossierId: 'active-dossier-uuid-1',
        existingDossierCode: 'TOUR-ACTIVE-100',
        message: expect.stringContaining('TOUR-ACTIVE-100'),
      });

      expect(sessionRepository.update).toHaveBeenCalledWith(
        'session-dup-code',
        expect.objectContaining({
          validRows: 1,
          errorRows: 0,
          summary: expect.objectContaining({ warningRows: 1 }),
        }),
      );
    });

    it('Layer 2: emits soft warning when customer + startDate + route match active dossier', async () => {
      const mockSession = {
        id: 'session-dup-layer2',
        organizationId: 'org-test',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-dup-layer2',
          rowNumber: 3,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-DIFFERENT-CODE',
            'Tên hồ sơ': 'Tour Đà Nẵng Mùa Hè',
            'Mã khách hàng': 'KH-DA-NANG',
            'Ngày bắt đầu': '2026-07-20',
            'Tuyến đường': 'Hà Nội - Đà Nẵng - Hội An',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue({
        id: 'cust-danang-id',
        code: 'KH-DA-NANG',
      });

      // Layer 1 fails (no match by code)
      dossierRepository.findOne.mockResolvedValue(null);

      // Layer 2 matches via QueryBuilder
      dossierRepository._mockQueryBuilder.getOne.mockResolvedValue({
        id: 'active-dossier-uuid-2',
        code: 'DOS-EXISTING-DANANG',
        name: 'Đà Nẵng Hè Rực Rỡ',
      });

      await (processor as any).handleValidateRows('session-dup-layer2');

      expect(rowRepository.save).toHaveBeenCalled();
      const savedRow = rowRepository.save.mock.calls[0][0];

      expect(savedRow.status).toBe('VALID');
      expect(savedRow.normalizedData.hasWarning).toBe(true);
      expect(savedRow.normalizedData.warnings).toHaveLength(1);
      expect(savedRow.normalizedData.warnings[0]).toEqual({
        type: 'DUPLICATE_ACTIVE_DOSSIER',
        existingDossierId: 'active-dossier-uuid-2',
        existingDossierCode: 'DOS-EXISTING-DANANG',
        message: expect.stringContaining('DOS-EXISTING-DANANG'),
      });

      expect(sessionRepository.update).toHaveBeenCalledWith(
        'session-dup-layer2',
        expect.objectContaining({
          validRows: 1,
          errorRows: 0,
          summary: expect.objectContaining({ warningRows: 1 }),
        }),
      );
    });

    it('emits no warnings when row does not match any active dossier', async () => {
      const mockSession = {
        id: 'session-clean',
        organizationId: 'org-test',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-clean',
          rowNumber: 4,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-BRAND-NEW',
            'Tên hồ sơ': 'Tour Phú Quốc Mới',
            'Mã khách hàng': 'KH-PQ',
            'Ngày bắt đầu': '2026-12-01',
            'Tuyến đường': 'Hà Nội - Phú Quốc',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue({
        id: 'cust-pq-id',
        code: 'KH-PQ',
      });

      dossierRepository.findOne.mockResolvedValue(null);
      dossierRepository._mockQueryBuilder.getOne.mockResolvedValue(null);

      await (processor as any).handleValidateRows('session-clean');

      expect(rowRepository.save).toHaveBeenCalled();
      const savedRow = rowRepository.save.mock.calls[0][0];

      expect(savedRow.status).toBe('VALID');
      expect(savedRow.normalizedData.hasWarning).toBe(false);
      expect(savedRow.normalizedData.warnings).toEqual([]);

      expect(sessionRepository.update).toHaveBeenCalledWith(
        'session-clean',
        expect.objectContaining({
          validRows: 1,
          errorRows: 0,
          summary: expect.objectContaining({ warningRows: 0 }),
        }),
      );
    });

    it('emits non-blocking MISSING_SCHEDULE_DATE warning when startDate is absent while normalizing DD/MM/YYYY dates accurately', async () => {
      const mockSession = {
        id: 'session-schedule-dates',
        organizationId: 'org-test',
        template: null,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-missing-date',
          rowNumber: 1,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-NO-DATE',
            'Tên hồ sơ': 'Tour Chưa Có Ngày',
            'Mã khách hàng': 'KH-01',
          }),
          status: 'PENDING',
        },
        {
          id: 'row-vn-date',
          rowNumber: 2,
          rawData: validImportFixture({
            'Mã hồ sơ': 'TOUR-VN-DATE',
            'Tên hồ sơ': 'Tour Tháng 12',
            'Mã khách hàng': 'KH-02',
            'Ngày bắt đầu': '02/12/2026',
            'Ngày kết thúc': '05/12/2026',
          }),
          status: 'PENDING',
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      customerRepository.findOne.mockResolvedValue({ id: 'cust-id', code: 'KH-01' });

      await (processor as any).handleValidateRows('session-schedule-dates');

      const missingDateRow = rowRepository.save.mock.calls[0][0];
      expect(missingDateRow.status).toBe('VALID');
      expect(missingDateRow.normalizedData.hasWarning).toBe(true);
      expect(missingDateRow.normalizedData.warnings).toEqual([
        expect.objectContaining({
          type: 'MISSING_SCHEDULE_DATE',
        }),
      ]);

      const vnDateRow = rowRepository.save.mock.calls[1][0];
      expect(vnDateRow.status).toBe('VALID');
      expect(vnDateRow.normalizedData.startDate).toBe('2026-12-02');
      expect(vnDateRow.normalizedData.endDate).toBe('2026-12-05');
      expect(vnDateRow.normalizedData.hasWarning).toBe(false);
    });
  });

  describe('Cleanup Logging & Lookup Failure Preview Warnings (Ticket 03)', () => {
    it('keeps the uploaded original after parsing for later dossier downloads', async () => {
      const xlsx = require('xlsx');
      const fs = require('fs');
      const path = require('path');
      const os = require('os');

      const sheet = xlsx.utils.aoa_to_sheet([
        ['Mã hồ sơ', 'Tên hồ sơ', 'Mã khách hàng'],
        ['D-CLEANUP-1', 'Tour Cleanup Test', 'KH001'],
      ]);
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, sheet, 'Sheet1');
      const tmpPath = path.join(os.tmpdir(), `cleanup-warn-${Date.now()}.xlsx`);
      xlsx.writeFile(workbook, tmpPath);
      const original = fs.readFileSync(tmpPath);

      try {
        sessionRepository.findOne.mockResolvedValue({
          id: 'session-cleanup-warn',
          organizationId: 'org-id',
          template: null,
        });
        rowRepository.find.mockResolvedValue([]);

        await (processor as any).handleParseExcel({
          data: {
            sessionId: 'session-cleanup-warn',
            filePath: tmpPath,
          },
        });

        expect(fs.readFileSync(tmpPath)).toEqual(original);
        expect(errorRepository.save).not.toHaveBeenCalled();
      } finally {
        if (fs.existsSync(tmpPath)) {
          fs.unlinkSync(tmpPath);
        }
      }
    });

    it('emits Logger.warn and SUPPLIER_LOOKUP_UNAVAILABLE row warning when supplier lookup throws during handleValidateRows', async () => {
      const warnSpy = jest
        .spyOn((processor as any).logger, 'warn')
        .mockImplementation(() => {});

      try {
        sessionRepository.findOne.mockResolvedValue({
          id: 'session-sup-err',
          organizationId: 'org-id',
          template: null,
        });
        rowRepository.find.mockResolvedValue([
          {
            id: 'row-sup-err',
            rowNumber: 1,
            rawData: validImportFixture({
              'Mã hồ sơ': 'TOUR-SUP-ERR',
              'Tên hồ sơ': 'Tour Lỗi Tra NCC',
              'Tên khách hàng': 'Khách Hàng A',
              'Số điện thoại': '0901234567',
              Email: 'khacha@example.com',
              'Ngày bắt đầu': '2026-08-10',
              __importFormat: CUSTOMER_BUDGET_FORMAT,
              __reconciliationResolution: 'USE_CALCULATED_LINES',
              __revenueLines: [
                { description: 'Người lớn', quantity: 2, unitPrice: 5_000_000, sortOrder: 0 },
              ],
              __costLines: [
                {
                  description: 'Khách sạn ABC',
                  supplierName: 'Khách sạn ABC',
                  quantity: 1,
                  multiplier: 1,
                  unitPrice: 2_000_000,
                  sourceAmount: 2_000_000,
                  vatRate: 0,
                  sortOrder: 0,
                },
              ],
            }),
            status: 'PENDING',
          },
        ]);
        supplierRepository.find.mockRejectedValue(
          new Error('Supplier DB connection timeout'),
        );

        await (processor as any).handleValidateRows('session-sup-err');

        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('Supplier DB connection timeout'),
        );
        const savedRow = rowRepository.save.mock.calls[0][0];
        expect(savedRow.status).toBe('VALID');
        expect(savedRow.normalizedData.reconciliationResolution).toBe(
          'USE_CALCULATED_LINES',
        );
        expect(savedRow.normalizedData.supplierResolution).toEqual([
          { name: 'Khách sạn ABC', status: 'NEW_TO_BE_CREATED' },
        ]);
        expect(savedRow.normalizedData.hasWarning).toBe(true);
        expect(savedRow.normalizedData.warnings).toEqual([
          expect.objectContaining({
            type: 'SUPPLIER_LOOKUP_UNAVAILABLE',
            message: expect.any(String),
          }),
        ]);
        expect(sessionRepository.update).toHaveBeenCalledWith(
          'session-sup-err',
          expect.objectContaining({
            validRows: 1,
            summary: expect.objectContaining({ warningRows: 1 }),
          }),
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('emits Logger.warn and DUPLICATE_CHECK_UNAVAILABLE row warning when dossier duplicate check throws', async () => {
      const warnSpy = jest
        .spyOn((processor as any).logger, 'warn')
        .mockImplementation(() => {});

      try {
        sessionRepository.findOne.mockResolvedValue({
          id: 'session-dup-err',
          organizationId: 'org-id',
          template: null,
        });
        rowRepository.find.mockResolvedValue([
          {
            id: 'row-dup-err',
            rowNumber: 2,
            rawData: validImportFixture({
              'Mã hồ sơ': 'TOUR-DUP-ERR',
              'Tên hồ sơ': 'Tour Lỗi Kiểm Tra Trùng',
              'Mã khách hàng': 'KH-001',
              'Ngày bắt đầu': '2026-09-01',
            }),
            status: 'PENDING',
          },
        ]);
        customerRepository.findOne.mockResolvedValue({
          id: 'cust-1',
          code: 'KH-001',
        });
        dossierRepository.findOne.mockRejectedValue(
          new Error('Dossier query failed'),
        );

        await (processor as any).handleValidateRows('session-dup-err');

        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('Dossier query failed'),
        );
        const savedRow = rowRepository.save.mock.calls[0][0];
        expect(savedRow.status).toBe('VALID');
        expect(savedRow.normalizedData.hasWarning).toBe(true);
        expect(savedRow.normalizedData.warnings).toEqual([
          expect.objectContaining({
            type: 'DUPLICATE_CHECK_UNAVAILABLE',
            message: expect.any(String),
          }),
        ]);
        expect(sessionRepository.update).toHaveBeenCalledWith(
          'session-dup-err',
          expect.objectContaining({
            validRows: 1,
            summary: expect.objectContaining({ warningRows: 1 }),
          }),
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('counts warningRows on ERROR rows that carry SUPPLIER_LOOKUP_UNAVAILABLE warnings', async () => {
      const warnSpy = jest
        .spyOn((processor as any).logger, 'warn')
        .mockImplementation(() => {});

      try {
        sessionRepository.findOne.mockResolvedValue({
          id: 'session-err-warn',
          organizationId: 'org-id',
          template: null,
        });
        rowRepository.find.mockResolvedValue([
          {
            id: 'row-err-warn',
            rowNumber: 1,
            rawData: validImportFixture({
              'Tên hồ sơ': 'Tour Lỗi Thiếu Khách + Lỗi NCC',
              'Tên khách hàng': '',
              __importFormat: 'SKYLUX_CUSTOMER_BUDGET',
              __costLines: [
                {
                  description: 'Khách sạn',
                  supplierName: 'Resort Test',
                  quantity: 1,
                  multiplier: 1,
                  unitPrice: 1000000,
                },
              ],
            }),
            status: 'PENDING',
          },
        ]);
        supplierRepository.find.mockRejectedValue(
          new Error('Supplier DB down'),
        );

        await (processor as any).handleValidateRows('session-err-warn');

        const savedRow = rowRepository.save.mock.calls[0][0];
        expect(savedRow.status).toBe('ERROR');
        expect(savedRow.normalizedData.hasWarning).toBe(true);
        expect(savedRow.normalizedData.warnings).toEqual(expect.arrayContaining([
          expect.objectContaining({
            type: 'SUPPLIER_LOOKUP_UNAVAILABLE',
          }),
          expect.objectContaining({ type: 'MISSING_REQUIRED_CUSTOMER_FIELDS', missingFields: ['customerName'] }),
        ]));
        expect(sessionRepository.update).toHaveBeenCalledWith(
          'session-err-warn',
          expect.objectContaining({
            errorRows: 1,
            summary: expect.objectContaining({ warningRows: 1 }),
          }),
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('normalizes contact conflicts and rejects missing required contact fields', async () => {
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-contact-warnings',
        organizationId: 'org-id',
        template: null,
      });
      customerRepository.find.mockResolvedValue([
        {
          id: 'cust-codluck',
          code: 'KH-001',
          displayName: 'Công Ty Codluck',
          phone: '0974231560',
          email: 'huyhoangdn2005@gmail.com',
        },
      ]);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-conflict',
          rowNumber: 1,
          rawData: validImportFixture({
            'Tên hồ sơ': 'Tour Conflict',
            'Tên khách hàng': 'Võ Huy Hoàng',
            'Số điện thoại': '+84 974 231 560',
            Email: 'HuyHoangDN2005@Gmail.com',
            'Ngày bắt đầu': '2026-12-10',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          status: 'PENDING',
        },
        {
          id: 'row-missing-contact',
          rowNumber: 2,
          rawData: validImportFixture({
            'Tên hồ sơ': 'Tour No Contact',
            'Tên khách hàng': 'Anh Min',
            'Số điện thoại': '',
            Email: '',
            'Ngày bắt đầu': '2026-12-10',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          status: 'PENDING',
        },
      ]);

      await (processor as any).handleValidateRows('session-contact-warnings');

      const conflictRow = rowRepository.save.mock.calls[0][0];
      expect(conflictRow.status).toBe('VALID');
      expect(conflictRow.normalizedData.phone).toBe('0974231560');
      expect(conflictRow.normalizedData.email).toBe('huyhoangdn2005@gmail.com');
      expect(conflictRow.normalizedData.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'CUSTOMER_IDENTITY_CONFLICT',
            conflictingCustomerNames: ['Công Ty Codluck'],
          }),
        ]),
      );

      const missingContactRow = rowRepository.save.mock.calls[1][0];
      expect(missingContactRow.status).toBe('ERROR');
      expect(missingContactRow.normalizedData.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'MISSING_REQUIRED_CUSTOMER_FIELDS',
            missingFields: ['phone', 'email'],
          }),
        ]),
      );
    });

    it('blocks import when only phone is missing (email present)', async () => {
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-missing-phone-only',
        organizationId: 'org-id',
        template: null,
      });
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-satguru-no-phone',
          rowNumber: 1,
          rawData: validImportFixture({
            'Tên hồ sơ': 'SATGURU',
            'Tên khách hàng': 'Anh Min',
            'Số điện thoại': '',
            Email: 'invoice.vn@satgurutravel.com',
            'Ngày bắt đầu': '2026-12-11',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          status: 'PENDING',
        },
      ]);

      await (processor as any).handleValidateRows('session-missing-phone-only');

      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.status).toBe('ERROR');
      expect(savedRow.normalizedData.hasWarning).toBe(true);
      expect(savedRow.normalizedData.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'MISSING_REQUIRED_CUSTOMER_FIELDS',
            missingFields: ['phone'],
          }),
        ]),
      );
    });

    it('should detect duplicate active dossier via customer.displayName join and prefer displayCode in warning', async () => {
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-dup-customer-name',
        organizationId: 'org-uuid-1',
        createdBy: 'sales-uuid-1',
        template: {
          mappingConfig: {
            routeColumn: 'Tuyến điểm',
          },
        },
      });
      dossierRepository._mockQueryBuilder.getOne.mockResolvedValueOnce({
        id: 'existing-dossier-1',
        code: 'HS-0001',
        displayCode: 'SKY-DUP-2026',
        name: 'Tour Đà Nẵng 4N3Đ',
      });
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-dup-customer',
          rowNumber: 1,
          rawData: validImportFixture({
            'Tên hồ sơ': 'Tour Đà Nẵng 4N3Đ',
            'Tên khách hàng': 'Khách hàng Mới',
            'Tuyến điểm': 'Đà Nẵng - Hội An',
            'Ngày bắt đầu': '2026-12-10',
            'Số điện thoại': '0912345678',
            __importFormat: CUSTOMER_BUDGET_FORMAT,
          }),
          status: 'PENDING',
        },
      ]);

      await (processor as any).handleValidateRows('session-dup-customer-name');

      expect(dossierRepository._mockQueryBuilder.leftJoin).toHaveBeenCalledWith(
        'dossier.customer',
        'customer',
      );
      expect(dossierRepository._mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'customer.displayName ILIKE :custName',
        { custName: '%Khách hàng Mới%' },
      );
      const savedRow = rowRepository.save.mock.calls[0][0];
      expect(savedRow.normalizedData.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'DUPLICATE_ACTIVE_DOSSIER',
            existingDossierId: 'existing-dossier-1',
            existingDossierCode: 'SKY-DUP-2026',
          }),
        ]),
      );
    });
  });
});
