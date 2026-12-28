jest.mock('./dossier-import-code.util', () => {
  const actual = jest.requireActual<typeof import('./dossier-import-code.util')>('./dossier-import-code.util');
  const { importCodeManagerFixture } = jest.requireActual<typeof import('../../common/testing/import-fixtures')>('../../common/testing/import-fixtures');
  return {
    ...actual,
    createDossierImportCodeAllocator: (_manager: unknown, organizationId: string, userId: string | undefined, now?: Date) =>
      actual.createDossierImportCodeAllocator(importCodeManagerFixture() as unknown as import('typeorm').EntityManager, organizationId, userId, now),
  };
});

import { validImportFixture } from '../../common/testing/import-fixtures';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bullmq';
import { DataSource } from 'typeorm';
import {
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ImportsService } from './imports.service';
import { ImportSession } from './entities/import-session.entity';
import { ImportRow } from './entities/import-row.entity';
import { ImportError } from './entities/import-error.entity';
import { ImportTemplate } from './entities/import-template.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { DossierStatus, ImportSessionStatus } from '../../common/enums';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CUSTOMER_BUDGET_FORMAT } from './customer-budget.parser';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { createMockEntityManager } from '../../common/testing/typeorm-test-adapters';

describe('ImportsService', () => {
  let service: ImportsService;
  let sessionRepository: any;
  let rowRepository: any;
  let errorRepository: any;
  let templateRepository: any;
  let dossierRepository: any;
  let queue: any;
  let dataSource: any;

  beforeEach(async () => {
    sessionRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
    };

    rowRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
      findAndCount: jest.fn(),
    };

    errorRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
      findAndCount: jest.fn(),
    };

    templateRepository = {
      findOne: jest.fn(),
    };

    dossierRepository = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(),
    };

    queue = {
      add: jest.fn(),
    };

    const createSessionLockedTxManager = (overrides?: Record<string, any>) => {
      const manager = createMockEntityManager(overrides);
      if (!overrides?.createQueryBuilder) {
        (manager.createQueryBuilder as jest.Mock).mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn(() => sessionRepository.findOne()),
        });
      }
      return manager;
    };

    dataSource = {
      transaction: jest.fn().mockImplementation((cb) => {
        return cb(createSessionLockedTxManager());
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportsService,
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
          provide: getRepositoryToken(ImportTemplate),
          useValue: templateRepository,
        },
        {
          provide: getRepositoryToken(Dossier),
          useValue: dossierRepository,
        },
        {
          provide: getQueueToken('import-queue'),
          useValue: queue,
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<ImportsService>(ImportsService);
  });

  describe('upload', () => {
    it('should throw BadRequestException if no file is provided', async () => {
      await expect(
        service.upload('org-id', 'user-id', null, {
          templateType: 'ESTIMATE',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if templateId is provided but not found', async () => {
      templateRepository.findOne.mockResolvedValue(null);
      await expect(
        service.upload(
          'org-id',
          'user-id',
          {
            originalname: 'file.xlsx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            size: 100,
            buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
          },
          {
            templateType: 'ESTIMATE',
            templateId: 'cb5a125a-45c1-4df2-a9b0-13f56b3e34b9',
          },
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should reject script/SVG/HTML content disguised as .xlsx (Ticket 03)', async () => {
      await expect(
        service.upload(
          'org-id',
          'user-id',
          {
            originalname: 'budget.xlsx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            size: 64,
            buffer: Buffer.from('<html><script>alert(1)</script></html>'),
          },
          { templateType: 'ESTIMATE' },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findOne', () => {
    it('should return session if found', async () => {
      const mockSession = { id: 'session-id', organizationId: 'org-id' };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const result = await service.findOne('org-id', 'session-id');
      expect(result).toEqual(mockSession);
      expect(sessionRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'session-id', organizationId: 'org-id' },
        relations: { template: true, uploader: true },
      });
    });

    it('should throw NotFoundException if session is not found', async () => {
      sessionRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne('org-id', 'session-id')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should enforce uploader ownership when called with CurrentUserPayload even without ImportAccessPolicyService registered', async () => {
      const salesA: CurrentUserPayload = {
        id: 'sales-a',
        organizationId: 'org-id',
        employeeCode: 'SA',
        fullName: 'Sales A',
        email: 'sa@skylux.vn',
        roles: ['SALES'],
        permissions: ['import.manage'],
      };
      const salesB: CurrentUserPayload = {
        ...salesA,
        id: 'sales-b',
        employeeCode: 'SB',
        email: 'sb@skylux.vn',
      };
      const operator: CurrentUserPayload = {
        ...salesA,
        id: 'op-1',
        roles: ['OPERATOR'],
      };

      const ownedSession = {
        id: 'session-id',
        organizationId: 'org-id',
        uploadedBy: 'sales-a',
      };
      sessionRepository.findOne.mockResolvedValue(ownedSession);

      await expect(service.findOne(salesA, 'session-id')).resolves.toEqual(
        ownedSession,
      );
      await expect(service.findOne(salesB, 'session-id')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.findOne(operator, 'session-id')).resolves.toEqual(
        ownedSession,
      );
    });

    it('hydrates live createdDossiers status, displayCode, customerName, and duplicate flags for CONFIRMED sessions', async () => {
      sessionRepository.findOne.mockResolvedValue({
        id: 'sess-confirmed',
        organizationId: 'org-id',
        status: ImportSessionStatus.CONFIRMED,
        uploadedBy: 'sales-a',
      });
      const qb = {
        withDeleted: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: 'est-1',
            versionNo: 1,
            dossier: {
              id: 'dos-1',
              code: 'IMP-ORIG',
              displayCode: '229827-B-PRODUCTIONS',
              status: DossierStatus.APPROVED,
              customer: {
                displayName: 'Nguyễn Quốc Vũ',
              },
            },
            revenueLines: [{ grossAmount: 4266000 }],
            costLines: [{ grossAmount: 4158000 }],
          },
        ]),
      };
      dataSource.getRepository = jest.fn((entity) =>
        entity === Estimate
          ? { createQueryBuilder: jest.fn().mockReturnValue(qb) }
          : null,
      );
      rowRepository.find.mockResolvedValueOnce([
        {
          status: 'IMPORTED',
          normalizedData: {
            code: 'IMP-ORIG',
            warnings: [{ type: 'DUPLICATE_ACTIVE_DOSSIER' }],
          },
        },
      ]);

      const result: any = await service.findOne('org-id', 'sess-confirmed');
      expect(result.createdDossiers).toEqual([
        {
          dossierId: 'dos-1',
          code: 'IMP-ORIG',
          displayCode: '229827-B-PRODUCTIONS',
          status: DossierStatus.APPROVED,
          customerName: 'Nguyễn Quốc Vũ',
          totalRevenue: 4266000,
          totalCost: 4158000,
          hasDuplicateWarning: true,
        },
      ]);
    });

    it('falls back to querying dossiers by summary.createdDossierIds (including deleted) when no estimates exist', async () => {
      sessionRepository.findOne.mockResolvedValue({
        id: 'sess-legacy-confirmed',
        organizationId: 'org-id',
        status: ImportSessionStatus.CONFIRMED,
        uploadedBy: 'sales-a',
        summary: { createdDossierIds: ['dos-deleted-1'] },
      });
      const estimateQb = {
        withDeleted: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
      };
      dataSource.getRepository = jest.fn((entity) =>
        entity === Estimate
          ? { createQueryBuilder: jest.fn().mockReturnValue(estimateQb) }
          : null,
      );
      dossierRepository.createQueryBuilder = jest.fn().mockReturnValue({
        withDeleted: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: 'dos-deleted-1',
            code: 'TOUR-LEGACY',
            displayCode: 'TOUR-LEGACY-NEW',
            status: DossierStatus.APPROVED,
            deletedAt: new Date('2026-12-19T00:00:00Z'),
            totalRevenue: 1500000,
            totalCost: 900000,
            customer: { displayName: 'Khách Legacy' },
          },
        ]),
      });
      rowRepository.find.mockResolvedValueOnce([]);

      const result: any = await service.findOne(
        'org-id',
        'sess-legacy-confirmed',
      );
      expect(result.createdDossiers).toEqual([
        {
          dossierId: 'dos-deleted-1',
          code: 'TOUR-LEGACY',
          displayCode: 'TOUR-LEGACY-NEW',
          status: 'DELETED',
          customerName: 'Khách Legacy',
          totalRevenue: 1500000,
          totalCost: 900000,
          hasDuplicateWarning: false,
        },
      ]);
    });
  });

  describe('preview', () => {
    it('should return paginated preview rows', async () => {
      const mockSession = { id: 'session-id', organizationId: 'org-id' };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [{ id: 'row-1', sessionId: 'session-id' }];
      rowRepository.findAndCount.mockResolvedValue([mockRows, 1]);

      const result = await service.preview('org-id', 'session-id', {
        page: 1,
        limit: 10,
        status: 'VALID',
      });

      expect(result).toEqual({
        data: [
          {
            ...mockRows[0],
            warnings: [],
            hasWarning: false,
          },
        ],
        meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
      });
      expect(rowRepository.findAndCount).toHaveBeenCalledWith({
        where: { sessionId: 'session-id', status: 'VALID' },
        order: { rowNumber: 'ASC' },
        skip: 0,
        take: 10,
      });
    });
  });

  describe('errors', () => {
    it('should return paginated errors', async () => {
      const mockSession = { id: 'session-id', organizationId: 'org-id' };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockErrors = [{ id: 'err-1', sessionId: 'session-id' }];
      errorRepository.findAndCount.mockResolvedValue([mockErrors, 1]);

      const result = await service.errors('org-id', 'session-id', {
        page: 1,
        limit: 10,
      });

      expect(result).toEqual({
        data: mockErrors,
        meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
      });
    });
  });

  describe('updateRowStaging', () => {
    it('should update row raw data and trigger re-validation', async () => {
      const mockSession = { id: 'session-id', organizationId: 'org-id' };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRow = {
        id: 'row-id',
        sessionId: 'session-id',
        rawData: validImportFixture({}),
        status: 'ERROR',
      };
      rowRepository.findOne.mockResolvedValue(mockRow);
      rowRepository.save.mockResolvedValue(mockRow);

      const result = await service.updateRowStaging(
        'org-id',
        'session-id',
        'row-id',
        {
          rawData: { name: 'Fixed Name' },
        },
      );

      expect(result.rawData).toEqual({ name: 'Fixed Name' });
      expect(result.status).toBe('PENDING');
      expect(queue.add).toHaveBeenCalledWith('validate-rows', {
        sessionId: 'session-id',
      });
    });

    it('normalizes DD/MM/YYYY schedule dates synchronously, clears MISSING_SCHEDULE_DATE warning, and propagates through confirm', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRow: any = {
        id: 'row-id',
        sessionId: 'session-id',
        rawData: validImportFixture({
          'Tên hồ sơ': 'Tour Đà Nẵng 3N2Đ',
          'Ngày bắt đầu': '',
          'Ngày kết thúc': '',
        }),
        normalizedData: {
          name: 'Tour Đà Nẵng 3N2Đ',
          warnings: [
            {
              type: 'MISSING_SCHEDULE_DATE',
              message: 'Chưa trích xuất được ngày khởi hành',
            },
          ],
          hasWarning: true,
        },
        status: 'VALID',
      };
      rowRepository.findOne.mockResolvedValue(mockRow);
      rowRepository.save.mockImplementation(async (entity) => entity);

      const savedRow = await service.updateRowStaging(
        'org-id',
        'session-id',
        'row-id',
        {
          rawData: validImportFixture({
            'Tên hồ sơ': 'Tour Đà Nẵng 3N2Đ',
            'Ngày bắt đầu': '02/12/2026',
            'Ngày kết thúc': '15/12/2026',
          }),
        },
      );

      expect(savedRow.rawData['Ngày bắt đầu']).toBe('2026-12-02');
      expect(savedRow.rawData['Ngày kết thúc']).toBe('2026-12-15');
      expect(savedRow.status).toBe('VALID');
      expect(savedRow.normalizedData?.startDate).toBe('2026-12-02');
      expect(savedRow.normalizedData?.endDate).toBe('2026-12-15');
      expect(savedRow.normalizedData?.warnings).toEqual([]);
      expect(savedRow.normalizedData?.hasWarning).toBe(false);

      // Confirm persists edited dates and revenueRecognitionDate onto created dossier
      mockSession.status = ImportSessionStatus.READY_FOR_REVIEW;
      rowRepository.find.mockResolvedValue([{ ...savedRow, status: 'VALID' }]);
      dossierRepository.create.mockImplementation((data) => data);
      await service.confirm('org-id', 'session-id');

      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          startDate: '2026-12-02',
          endDate: '2026-12-15',
          revenueRecognitionDate: '2026-12-15',
        }),
      );
    });

    it('keeps MISSING_SCHEDULE_DATE warning when endDate is provided without startDate and respects template mappingConfig', async () => {
      const mockSession: any = {
        id: 'session-mapped',
        organizationId: 'org-id',
        errorRows: 1,
        validRows: 0,
        template: {
          mappingConfig: {
            nameColumn: 'Tour Title',
            startDateColumn: 'Departure',
            endDateColumn: 'Return',
          },
        },
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRow: any = {
        id: 'row-mapped',
        sessionId: 'session-mapped',
        rawData: validImportFixture({}),
        normalizedData: {
          name: 'Mapped Tour',
          warnings: [],
          hasWarning: false,
        },
        status: 'ERROR',
      };
      rowRepository.findOne.mockResolvedValue(mockRow);
      rowRepository.save.mockImplementation(async (entity) => entity);

      const savedRow = await service.updateRowStaging(
        'org-id',
        'session-mapped',
        'row-mapped',
        {
          rawData: validImportFixture({
            'Tour Title': 'Tour Phú Quốc',
            Departure: '',
            Return: '15/12/2026',
          }),
        },
      );

      expect(savedRow.rawData.Return).toBe('2026-12-15');
      expect(savedRow.status).toBe('VALID');
      expect(savedRow.normalizedData?.endDate).toBe('2026-12-15');
      expect(savedRow.normalizedData?.hasWarning).toBe(true);
      expect(savedRow.normalizedData?.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ type: 'MISSING_SCHEDULE_DATE' }),
        ]),
      );
      // Session delta counters updated synchronously
      expect(mockSession.errorRows).toBe(0);
      expect(mockSession.validRows).toBe(1);
    });

    it('rejects staging update when endDate is earlier than startDate', async () => {
      const mockSession = { id: 'session-id', organizationId: 'org-id' };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.findOne.mockResolvedValue({
        id: 'row-id',
        sessionId: 'session-id',
        rawData: validImportFixture({}),
        status: 'VALID',
      });

      await expect(
        service.updateRowStaging('org-id', 'session-id', 'row-id', {
          rawData: {
            'Ngày bắt đầu': '15/12/2026',
            'Ngày kết thúc': '02/12/2026',
          },
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('confirm', () => {
    it('should throw BadRequestException if session has error rows', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        errorRows: 5,
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      await expect(service.confirm('org-id', 'session-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should migrate valid rows to Dossier table inside transaction', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);

      const mockRows = [
        {
          id: 'row-1',
          sessionId: 'session-id',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: { code: 'D-001', name: 'Dossier 1' },
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows);
      dossierRepository.create.mockImplementation((data) => data);

      const result = await service.confirm('org-id', 'session-id');

      expect(result).toEqual({
        message: 'Nhập dữ liệu thành công',
        importedRowsCount: 1,
        createdDossiers: expect.any(Array),
      });
      expect(dataSource.transaction).toHaveBeenCalled();
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          code: expect.stringMatching(/^THUHA\d{4}1$/),
          createdBy: 'user-id',
          salesUserId: 'user-id',
        }),
      );
    });

    it('should store imported classification names when master data is unavailable', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-1',
          sessionId: 'session-id',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'D-001',
            name: 'Dossier 1',
            businessLineCode: 'MISSING_LINE',
            businessLineName: 'VÉ LẺ',
            marketTypeCode: 'MISSING_TYPE',
            marketTypeName: 'INBOUND',
          },
        },
      ]);

      const transactionManager = createMockEntityManager({
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn(() => sessionRepository.findOne()),
        }),
      });
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      await expect(service.confirm('org-id', 'session-id')).resolves.toEqual({
        message: 'Nhập dữ liệu thành công',
        importedRowsCount: 1,
        createdDossiers: expect.any(Array),
      });
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          businessLineName: 'VÉ LẺ',
          marketTypeName: 'INBOUND',
        }),
      );
      expect(dossierRepository.create.mock.calls[0][0]).not.toHaveProperty(
        'businessLineId',
      );
      expect(dossierRepository.create.mock.calls[0][0]).not.toHaveProperty(
        'marketTypeId',
      );
      expect(transactionManager.save).toHaveBeenCalled();
    });

    it('should link the dossier to the shared customer without duplicating or renaming its name', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-1',
          sessionId: 'session-id',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'D-001',
            name: 'Dossier 1',
            customerId: 'customer-1',
            customerName: 'Nguyễn Văn D',
            phone: '0900000000',
          },
        },
      ]);
      dossierRepository.create.mockImplementation((data) => data);

      const transactionManager = createMockEntityManager({
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn(() => sessionRepository.findOne()),
        }),
        findOne: jest.fn().mockResolvedValue({
          id: 'customer-1',
          organizationId: 'org-id',
          displayName: 'Shared Customer',
          phone: null,
        }),
      });
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      await expect(service.confirm('org-id', 'session-id')).resolves.toEqual({
        message: 'Nhập dữ liệu thành công',
        importedRowsCount: 1,
        createdDossiers: expect.any(Array),
      });
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: 'customer-1' }),
      );
      expect(dossierRepository.create.mock.calls[0][0]).not.toHaveProperty(
        'customerName',
      );
      expect(transactionManager.update).not.toHaveBeenCalled();
    });

    it('should create a new customer for each valid customer-budget dossier', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-1',
          sessionId: 'session-id',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'D-001',
            name: 'Dossier 1',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Nguyễn Văn D',
            phone: '0900000000',
            email: 'nguyenvand@example.com',
          },
        },
      ]);
      dossierRepository.create.mockImplementation((data) => data);

      const transactionManager = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((_entity, data) => ({ id: 'new-customer', ...data })),
        save: jest.fn().mockImplementation((_entity, data) => data),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      await expect(service.confirm('org-id', 'session-id')).resolves.toEqual({
        message: 'Nhập dữ liệu thành công',
        importedRowsCount: 1,
        createdDossiers: expect.any(Array),
      });
      expect(transactionManager.create).toHaveBeenCalledWith(
        Customer,
        expect.objectContaining({
          displayName: 'Nguyễn Văn D',
          phone: '0900000000',
          email: 'nguyenvand@example.com',
        }),
      );
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: 'new-customer' }),
      );
      expect(dossierRepository.create.mock.calls[0][0]).not.toHaveProperty(
        'customerName',
      );
    });

    it('should reuse a customer when normalized name AND phone/email match without backfilling fields', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-1',
          sessionId: 'session-id',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'D-002',
            name: 'Dossier 2',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'nguyen van hung',
            phone: '097 423 1563',
            email: 'CUSTOMER@EXAMPLE.COM',
            dateOfBirth: '1992-03-04',
          },
        },
      ]);
      dossierRepository.create.mockImplementation((data) => data);

      const transactionManager = createMockEntityManager({
        createQueryBuilder: jest.fn().mockReturnValue({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn(() => sessionRepository.findOne()),
        }),
        find: jest.fn().mockResolvedValue([
          {
            id: 'existing-customer',
            organizationId: 'org-id',
            displayName: 'Nguyễn Văn Hùng',
            phone: '0974231563',
            email: null,
            dateOfBirth: null,
          },
        ]),
      });
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      await expect(service.confirm('org-id', 'session-id')).resolves.toEqual({
        message: 'Nhập dữ liệu thành công',
        importedRowsCount: 1,
        createdDossiers: expect.any(Array),
      });

      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: 'existing-customer' }),
      );
      expect(transactionManager.update).not.toHaveBeenCalled();
    });

    it('should create a brand-new customer when imported phone/email matches an existing customer with a different name (Method A)', async () => {
      const mockSession = {
        id: 'session-new-name-shared-contact',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'sales-user-1',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-1',
          sessionId: 'session-new-name-shared-contact',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'D-003',
            name: 'Dossier 3',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Trần Thị Mới',
            phone: '0974231563',
            email: 'shared@example.com',
            dateOfBirth: '1995-05-05',
          },
        },
      ]);
      dossierRepository.create.mockImplementation((data) => data);

      const transactionManager = {
        find: jest.fn().mockResolvedValue([
          {
            id: 'existing-customer',
            organizationId: 'org-id',
            displayName: 'Nguyễn Văn Cũ',
            phone: '0974231563',
            email: 'shared@example.com',
            dateOfBirth: '1990-01-01',
          },
        ]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((_entity, data) => ({ id: 'brand-new-cust', ...data })),
        save: jest.fn().mockImplementation((_entity, data) => data),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      await expect(
        service.confirm('org-id', 'session-new-name-shared-contact'),
      ).resolves.toEqual({
        message: 'Nhập dữ liệu thành công',
        importedRowsCount: 1,
        createdDossiers: expect.any(Array),
      });

      expect(transactionManager.create).toHaveBeenCalledWith(
        Customer,
        expect.objectContaining({
          displayName: 'Trần Thị Mới',
          phone: '0974231563',
          email: 'shared@example.com',
          dateOfBirth: '1995-05-05',
          assignedSalesId: 'sales-user-1',
        }),
      );
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: 'brand-new-cust' }),
      );
      expect(dossierRepository.create.mock.calls[0][0]).not.toHaveProperty(
        'customerName',
      );
      expect(transactionManager.update).not.toHaveBeenCalled();
    });

    it('should create new customer on shared agency email with differing name and perform zero backfill on reused returning customer', async () => {
      const mockSession = {
        id: 'session-non-destructive-reuse',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-1',
          sessionId: 'session-non-destructive-reuse',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'D-SATGURU-1',
            name: 'SATGURU Tour 1',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Ms. Priya (SATGURU)',
            phone: '0901234567',
            email: 'booking@satguru.com',
            dateOfBirth: '1995-05-05',
          },
        },
        {
          id: 'row-2',
          sessionId: 'session-non-destructive-reuse',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'D-PARTNER-2',
            name: 'Partner Tour 2',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Partner Agency',
            phone: '0911222333',
            email: 'ops@partner.com',
            dateOfBirth: '1992-03-04',
          },
        },
      ]);
      dossierRepository.create.mockImplementation((data) => data);

      const createdCustomers: any[] = [];
      const transactionManager = {
        find: jest
          .fn()
          .mockResolvedValueOnce([
            {
              id: 'existing-satguru',
              organizationId: 'org-id',
              displayName: 'SATGURU Travel',
              phone: '02439998888',
              email: 'booking@satguru.com',
              dateOfBirth: '1990-01-01',
            },
          ])
          .mockResolvedValueOnce([
            {
              id: 'existing-partner-empty-phone',
              organizationId: 'org-id',
              displayName: 'Partner Agency',
              phone: null,
              email: 'ops@partner.com',
              dateOfBirth: null,
            },
          ]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((entityClass, data) => {
          if (entityClass === Customer) {
            const c = {
              id: `new-cust-${createdCustomers.length + 1}`,
              ...data,
            };
            createdCustomers.push(c);
            return c;
          }
          return data;
        }),
        save: jest.fn().mockImplementation((_entityClass, data) => data),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      await service.confirm('org-id', 'session-non-destructive-reuse');

      // Row 1: New name sharing agency email -> creates separate Customer instead of merging into existing-satguru
      expect(createdCustomers).toHaveLength(1);
      expect(createdCustomers[0].displayName).toBe('Ms. Priya (SATGURU)');
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: 'new-cust-1' }),
      );

      // Row 2: Matching Name + Email -> reuses existing-partner-empty-phone with ZERO backfill to phone/dateOfBirth
      expect(transactionManager.update).not.toHaveBeenCalled();
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: 'existing-partner-empty-phone',
        }),
      );
      dossierRepository.create.mock.calls.forEach(([createdDossier]) => {
        expect(createdDossier).not.toHaveProperty('customerName');
      });
    });

    it('should create suppliers and supplier types from imported cost lines', async () => {
      const mockSession = {
        id: 'session-id',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
        fileName: 'budget.xlsx',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-1',
          sessionId: 'session-id',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'D-001',
            name: 'Dossier 1',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Nguyễn Văn D',
            costLines: [
              {
                description: 'Vé Hội An',
                categoryName: 'VÉ THAM QUAN',
                supplierName: 'Công ty Vé Hội An',
                serviceCategoryCode: 'ENTRANCE_FEE',
                quantity: 2,
                multiplier: 1,
                unitPrice: 100000,
                vatRate: 10,
                sourceAmount: 200000,
                sortOrder: 0,
              },
            ],
          },
        },
      ]);
      dossierRepository.create.mockImplementation((data) => data);

      const transactionManager = {
        findOne: jest.fn().mockResolvedValue(null),
        find: jest.fn().mockResolvedValue([]),
        create: jest.fn((_entity, data) => data),
        save: jest.fn().mockImplementation((entity, data) => {
          const idByEntity = new Map([
            ['Customer', 'customer-id'],
            ['Dossier', 'dossier-id'],
            ['SupplierType', 'supplier-type-id'],
            ['Supplier', 'supplier-id'],
            ['Estimate', 'estimate-id'],
          ]);
          const entityName = entity?.name || 'Entity';
          return Promise.resolve({
            id: idByEntity.get(entityName) || `${entityName.toLowerCase()}-id`,
            ...data,
          });
        }),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      await expect(service.confirm('org-id', 'session-id')).resolves.toEqual({
        message: 'Nhập dữ liệu thành công',
        importedRowsCount: 1,
        createdDossiers: expect.any(Array),
      });

      expect(transactionManager.save).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ name: 'VÉ THAM QUAN' }),
      );
      expect(transactionManager.save).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          name: 'Công ty Vé Hội An',
          supplierTypeId: 'supplier-type-id',
        }),
      );
      expect(transactionManager.save).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          supplierId: 'supplier-id',
          categoryTitle: 'VÉ THAM QUAN',
        }),
      );
    });

    it('should create new customer atomically inside transaction on confirm when customer was staged as NEW_TO_BE_CREATED in regular import', async () => {
      const mockSession = {
        id: 'session-regular-new-cust',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
        fileName: 'dossiers.xlsx',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-new-regular',
          sessionId: 'session-regular-new-cust',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'TOUR-REG-01',
            name: 'Tour Da Nang 3N2D',
            customerCode: 'KH-NEW-REGULAR',
            customerName: 'Cong ty Du Lich Song Han',
            customerStatus: 'NEW_TO_BE_CREATED',
            phone: '0912345678',
            email: 'songhan@travel.com',
            dateOfBirth: '1990-01-01',
          },
        },
      ]);
      dossierRepository.create.mockImplementation((data) => data);

      const savedCustomerEntity = {
        id: 'created-cust-uuid',
        code: 'KH-NEW-REGULAR',
      };
      const transactionManager = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null), // Customer does not exist yet
        create: jest.fn((entityClass, data) => ({
          id: 'created-cust-uuid',
          ...data,
        })),
        save: jest.fn().mockImplementation((entityClass, data) => {
          if (entityClass === Customer)
            return Promise.resolve(savedCustomerEntity);
          return Promise.resolve(data);
        }),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      const result = await service.confirm(
        'org-id',
        'session-regular-new-cust',
      );

      expect(result).toEqual({
        message: 'Nhập dữ liệu thành công',
        importedRowsCount: 1,
        createdDossiers: expect.any(Array),
      });

      // Assert Customer was created & saved within the atomic transaction
      expect(transactionManager.create).toHaveBeenCalledWith(
        Customer,
        expect.objectContaining({
          organizationId: 'org-id',
          code: 'KH-NEW-REGULAR',
          displayName: 'Cong ty Du Lich Song Han',
          phone: '0912345678',
          email: 'songhan@travel.com',
        }),
      );
      expect(transactionManager.save).toHaveBeenCalledWith(
        Customer,
        expect.objectContaining({
          code: 'KH-NEW-REGULAR',
        }),
      );

      // Assert Dossier received the newly resolved customerId
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: 'created-cust-uuid',
        }),
      );
    });

    it('should rollback transaction cleanly and leave master tables untouched when confirm fails', async () => {
      const mockSession = {
        id: 'session-fail',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-fail',
          sessionId: 'session-fail',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'TOUR-FAIL',
            name: 'Failing Tour',
            customerCode: 'KH-FAIL',
          },
        },
      ]);

      const transactionManager = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((_e, d) => d),
        save: jest.fn().mockRejectedValue(new Error('Database disk error')),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      await expect(service.confirm('org-id', 'session-fail')).rejects.toThrow(
        'Database disk error',
      );
    });

    it('should preserve revenue line multiplier > 1 instead of hardcoding 1 during customer budget confirm', async () => {
      const mockSession = {
        id: 'session-rev-mult',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValue(mockSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-rev-mult',
          sessionId: 'session-rev-mult',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            importFormat: CUSTOMER_BUDGET_FORMAT,
            code: 'TOUR-MULT-01',
            name: 'Tour Multiplier Test',
            startDate: '2026-11-10',
            endDate: '2026-11-12',
            customerName: 'Khach Hang A',
            customerCode: 'KH-MULT-01',
            revenueLines: [
              {
                description: 'Gói tour người lớn',
                quantity: 10,
                multiplier: 3,
                unitPrice: 1_800_000,
                vatRate: 8,
                sortOrder: 1,
              },
            ],
            costLines: [],
          },
        },
      ]);

      dossierRepository.create.mockImplementation((d: any) => ({
        id: 'dossier-mult-uuid',
        ...d,
      }));
      const savedRevenueLines: any[] = [];
      const transactionManager = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((_e, d) => ({ id: 'entity-id', ...d })),
        save: jest.fn().mockImplementation((entityClass, data) => {
          if (entityClass === EstimateRevenueLine) {
            savedRevenueLines.push(data);
          }
          if (entityClass === Dossier) {
            return Promise.resolve({ id: 'dossier-mult-uuid', ...data });
          }
          return Promise.resolve({ id: 'saved-uuid', ...data });
        }),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      dataSource.transaction.mockImplementationOnce((callback: any) =>
        callback(transactionManager),
      );

      await service.confirm('org-id', 'session-rev-mult');

      expect(savedRevenueLines).toHaveLength(1);
      expect(savedRevenueLines[0].multiplier).toBe(3);
      expect(savedRevenueLines[0].vatRate).toBe(8);
      expect(savedRevenueLines[0].netAmount).toBe(54_000_000);
      expect(savedRevenueLines[0].grossAmount).toBeCloseTo(58_320_000, 2);
    });

    it('should assign the uploader to new customers and reject imports without an identifiable actor', async () => {
      const salesUser: CurrentUserPayload = {
        id: 'sales-a-uuid',
        organizationId: 'org-id',
        employeeCode: 'SALES-A',
        fullName: 'Sales A',
        email: 'salesa@skylux.vn',
        roles: ['SALES'],
        permissions: ['import.manage', 'customer.manage'],
      };

      sessionRepository.findOne.mockResolvedValue({
        id: 'session-assign-new',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'sales-a-uuid',
      });
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-reg',
          sessionId: 'session-assign-new',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'TOUR-REG-NEW',
            name: 'Regular New Customer Tour',
            customerCode: 'KH-REG-NEW',
            customerName: 'Khach Hang Regular',
          },
        },
        {
          id: 'row-budget',
          sessionId: 'session-assign-new',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'TOUR-BUDGET-NEW',
            name: 'Budget New Customer Tour',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Khach Hang Budget',
            phone: '0909111222',
            email: 'budget@example.com',
          },
        },
      ]);
      dossierRepository.create.mockImplementation((d: any) => d);

      const createdCustomers: any[] = [];
      const transactionManager = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((entityClass, data) => {
          if (entityClass === Customer) {
            const c = { id: `cust-${createdCustomers.length + 1}`, ...data };
            createdCustomers.push(c);
            return c;
          }
          return data;
        }),
        save: jest.fn().mockImplementation((_entityClass, data) => data),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((cb: any) =>
        cb(transactionManager),
      );

      await service.confirm(
        'org-id',
        'session-assign-new',
        salesUser.id,
        salesUser,
      );

      expect(createdCustomers).toHaveLength(2);
      expect(createdCustomers[0].assignedSalesId).toBe('sales-a-uuid');
      expect(createdCustomers[1].assignedSalesId).toBe('sales-a-uuid');

      // When no valid actor/uploadedBy exists, do not persist 'system-import' into assignedSalesId
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-system',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
      });
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-sys',
          sessionId: 'session-system',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'TOUR-SYS',
            name: 'System Tour',
            customerCode: 'KH-SYS',
            customerName: 'Khach Sys',
          },
        },
      ]);
      const sysCreatedCustomers: any[] = [];
      const sysManager = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((entityClass, data) => {
          if (entityClass === Customer) {
            const c = { id: 'cust-sys', ...data };
            sysCreatedCustomers.push(c);
            return c;
          }
          return data;
        }),
        save: jest.fn().mockImplementation((_e, data) => data),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((cb: any) =>
        cb(sysManager),
      );

      await expect(service.confirm('org-id', 'session-system')).rejects.toThrow(
        'Không xác định được tài khoản đã import hồ sơ',
      );
      expect(sysCreatedCustomers).toHaveLength(0);
    });

    it('repairs a customer name previously saved as its code when confirming a budget import', async () => {
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-placeholder',
        organizationId: 'org-id',
        uploadedBy: 'sales-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
      });
      rowRepository.find.mockResolvedValue([{
        id: 'row-placeholder',
        sessionId: 'session-placeholder',
        status: 'VALID',
        rawData: validImportFixture({
          'Tên khách hàng': 'Võ Huy Hoàng',
          'Số điện thoại': '0974231560',
          Email: 'huyhoangdn2005@gmail.com',
          'Loại hình': 'INBOUND',
        }),
        normalizedData: {
          name: 'Tour Codluck',
          importFormat: CUSTOMER_BUDGET_FORMAT,
          customerCode: 'HANDE2701',
          customerName: 'Võ Huy Hoàng',
          revenueLines: [],
          costLines: [],
        },
      }]);
      dossierRepository.create.mockImplementation((d: any) => d);
      const customer = {
        id: 'customer-placeholder', organizationId: 'org-id',
        code: 'HANDE2701', displayName: 'HANDE2701',
      };
      const manager = {
        findOne: jest.fn().mockImplementation((entity) => entity === Customer ? customer : { fullName: 'Sales User' }),
        find: jest.fn().mockResolvedValue([]),
        query: jest.fn().mockResolvedValue([]),
        create: jest.fn((_entity, data) => data),
        save: jest.fn().mockImplementation((_entity, data) => ({ id: 'saved-id', ...data })),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      dataSource.transaction.mockImplementationOnce((cb: any) => cb(manager));
      await service.confirm('org-id', 'session-placeholder');
      expect(manager.update).toHaveBeenCalledWith(
        Customer,
        { id: customer.id, organizationId: 'org-id', displayName: 'HANDE2701' },
        { displayName: 'Võ Huy Hoàng' },
      );
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: customer.id }),
      );
    });

    it('should preserve original assignedSalesId and contact info when SALES_B reuses SALES_A customer while linking new dossier to SALES_B', async () => {
      const salesB: CurrentUserPayload = {
        id: 'sales-b-uuid',
        organizationId: 'org-id',
        employeeCode: 'SALES-B',
        fullName: 'Sales B',
        email: 'salesb@skylux.vn',
        roles: ['SALES'],
        permissions: ['import.manage', 'customer.manage'],
      };

      const existingSalesACustomer = {
        id: 'cust-sales-a',
        organizationId: 'org-id',
        code: 'IMP-1234',
        displayName: 'Cong Ty A',
        phone: '0901234567',
        email: 'clienta@example.com',
        dateOfBirth: '1988-08-08',
        assignedSalesId: 'sales-a-uuid',
      };

      sessionRepository.findOne.mockResolvedValue({
        id: 'session-sales-b',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: salesB.id,
      });
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-shared',
          sessionId: 'session-sales-b',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'TOUR-SHARED-B',
            name: 'Tour Cua Sales B',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Cong Ty A',
            phone: '0999888777',
            email: 'CLIENTA@EXAMPLE.COM',
            dateOfBirth: '1999-01-01',
          },
        },
      ]);
      dossierRepository.create.mockImplementation((d: any) => d);

      const txManager = {
        find: jest.fn().mockResolvedValue([existingSalesACustomer]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        save: jest.fn().mockImplementation((_e, data) => data),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((cb: any) => cb(txManager));

      await service.confirm('org-id', 'session-sales-b', salesB.id, salesB);

      expect(txManager.create).not.toHaveBeenCalledWith(
        Customer,
        expect.anything(),
      );
      expect(txManager.update).not.toHaveBeenCalled();
      expect(dossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: 'cust-sales-a',
          salesUserId: 'sales-b-uuid',
          createdBy: 'sales-b-uuid',
        }),
      );
    });

    it('should attribute assignedSalesId to uploading Sales (session.uploadedBy) when an OPERATOR/CEO confirms the session', async () => {
      const operatorConfirmer: CurrentUserPayload = {
        id: 'operator-confirmer-uuid',
        organizationId: 'org-id',
        employeeCode: 'OP-01',
        fullName: 'Operator Confirmer',
        email: 'op@skylux.vn',
        roles: ['OPERATOR'],
        permissions: ['import.manage', 'dossier.view.all'],
      };

      sessionRepository.findOne.mockResolvedValue({
        id: 'session-op-confirm',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'sales-uploader-uuid',
        uploader: {
          id: 'sales-uploader-uuid',
          organizationId: 'org-id',
        },
      });
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-op-confirm',
          sessionId: 'session-op-confirm',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'TOUR-OP-CONF',
            name: 'Tour Uploaded By Sales Confirmed By Op',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Khach Hang Sales Upload',
            phone: '0912345678',
          },
        },
      ]);
      dossierRepository.create.mockImplementation((d: any) => d);

      const createdCustomers: any[] = [];
      const txManager = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((entityClass, data) => {
          if (entityClass === Customer) {
            const c = { id: 'cust-sales-uploader', ...data };
            createdCustomers.push(c);
            return c;
          }
          return data;
        }),
        save: jest.fn().mockImplementation((_e, data) => data),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((cb: any) => cb(txManager));

      await service.confirm(
        'org-id',
        'session-op-confirm',
        operatorConfirmer.id,
        operatorConfirmer,
      );

      expect(createdCustomers).toHaveLength(1);
      expect(createdCustomers[0].assignedSalesId).toBe('sales-uploader-uuid');
    });

    it('should resolve suppliers onto EstimateCostLine without mutating staged costLines in place and respect reconciliationResolution fallback from rawData', async () => {
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-immutable-cost',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
        uploadedBy: 'user-id',
        fileName: 'immutable-budget.xlsx',
      });

      const stagedCostLine = Object.freeze({
        description: 'Khách sạn 5 sao',
        categoryName: 'KHÁCH SẠN',
        supplierName: 'Vinpearl Resort',
        serviceCategoryCode: 'HOTEL',
        quantity: 2,
        multiplier: 2,
        unitPrice: 1_500_000,
        vatRate: 10,
        sourceAmount: 6_000_000,
        sortOrder: 0,
      });

      rowRepository.find.mockResolvedValue([
        {
          id: 'row-immutable',
          sessionId: 'session-immutable-cost',
          status: 'VALID',
          rawData: validImportFixture({
            __importFormat: CUSTOMER_BUDGET_FORMAT,
            __reconciliationResolution: 'PRESERVE_EXCEL_SUMMARY',
          }),
          normalizedData: {
            code: 'TOUR-IMMUTABLE',
            name: 'Tour Immutable CostLines',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Khách Immutable',
            revenueLines: [
              {
                description: 'Người lớn',
                quantity: 4,
                multiplier: 1,
                unitPrice: 3_000_000,
                vatRate: 0,
                sortOrder: 0,
              },
            ],
            costLines: [stagedCostLine],
            sourceSummary: {
              totalRevenue: 12_000_000,
              totalCost: 6_600_000,
              totalProfit: 5_400_000,
            },
          },
        },
      ]);
      dossierRepository.create.mockImplementation((d: any) => d);

      const savedCostLines: any[] = [];
      const savedEstimates: any[] = [];
      const txManager = {
        findOne: jest.fn().mockResolvedValue(null),
        find: jest.fn().mockResolvedValue([]),
        create: jest.fn((_entity, data) => data),
        save: jest.fn().mockImplementation((entity, data) => {
          const entityName = entity?.name || 'Entity';
          const saved = {
            id: `${entityName.toLowerCase()}-uuid`,
            ...data,
          };
          if (entityName === 'EstimateCostLine') savedCostLines.push(saved);
          if (entityName === 'Estimate') savedEstimates.push(saved);
          return Promise.resolve(saved);
        }),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((cb: any) => cb(txManager));

      const result = await service.confirm('org-id', 'session-immutable-cost');

      expect((stagedCostLine as any).supplierId).toBeUndefined();
      expect(savedCostLines).toHaveLength(1);
      expect(savedCostLines[0].supplierId).toBe('supplier-uuid');
      expect(savedEstimates).toHaveLength(1);
      expect(savedEstimates[0].note).toContain(
        'Lựa chọn đối soát: Giữ nguyên số tổng Excel',
      );
      expect(result.createdDossiers[0]).toEqual(
        expect.objectContaining({
          totalRevenue: 12_000_000,
          totalCost: 6_600_000,
        }),
      );
    });

    it('matches existing customer across +84/formatted phone variants during confirm without creating duplicate IMP customer', async () => {
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-norm-confirm',
        organizationId: 'org-id',
        uploadedBy: 'sales-a-uuid',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        errorRows: 0,
      });
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-norm-confirm',
          sessionId: 'session-norm-confirm',
          rowNumber: 1,
          status: 'VALID',
          rawData: validImportFixture({ __importFormat: CUSTOMER_BUDGET_FORMAT }),
          normalizedData: {
            importFormat: CUSTOMER_BUDGET_FORMAT,
            name: 'Tour Codluck Normalized',
            customerName: 'Công Ty Codluck',
            phone: '+84 974 231 560',
            email: 'HUYHOANGDN2005@GMAIL.COM',
            revenueLines: [],
            costLines: [],
          },
        },
      ]);
      dossierRepository.create.mockImplementation((d: any) => d);

      const createdCustomers: any[] = [];
      const txManager = {
        findOne: jest.fn().mockResolvedValue(null),
        find: jest.fn().mockImplementation((entity) => {
          if (entity === Customer) {
            return Promise.resolve([
              {
                id: 'existing-codluck-id',
                code: 'KH-CODLUCK',
                displayName: 'Công Ty Codluck',
                phone: '0974231560',
                email: 'huyhoangdn2005@gmail.com',
              },
            ]);
          }
          return Promise.resolve([]);
        }),
        create: jest.fn((_entity, data) => data),
        save: jest.fn().mockImplementation((entity, data) => {
          if (entity === Customer) createdCustomers.push(data);
          return Promise.resolve({ id: 'saved-id', ...data });
        }),
        update: jest.fn(),
      };
      dataSource.transaction.mockImplementationOnce((cb: any) => cb(txManager));

      const res = await service.confirm('org-id', 'session-norm-confirm');
      expect(createdCustomers).toHaveLength(0);
      expect(res.importedRowsCount).toBe(1);
    });

    it('enforces READY_FOR_REVIEW status + pessimistic_write lock on confirm and blocks concurrent double-confirm and post-confirm staging edits', async () => {
      // 1. Reject confirm on non-READY_FOR_REVIEW statuses
      for (const badStatus of [
        ImportSessionStatus.UPLOADED,
        ImportSessionStatus.PROCESSING,
        ImportSessionStatus.FAILED,
        ImportSessionStatus.CONFIRMED,
      ]) {
        sessionRepository.findOne.mockResolvedValueOnce({
          id: 'session-bad-status',
          organizationId: 'org-id',
          errorRows: 0,
          status: badStatus,
        });
        await expect(
          service.confirm('org-id', 'session-bad-status'),
        ).rejects.toThrow();
      }

      // 2. Reject updateRowStaging and validateSession after session is CONFIRMED
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-confirmed',
        organizationId: 'org-id',
        errorRows: 0,
        status: ImportSessionStatus.CONFIRMED,
      });
      await expect(
        service.updateRowStaging('org-id', 'session-confirmed', 'row-1', {
          rawData: { name: 'Tamper after confirm' },
        }),
      ).rejects.toThrow();
      await expect(
        service.validateSession('org-id', 'session-confirmed'),
      ).rejects.toThrow();

      // 3. Concurrency: initial read sees READY_FOR_REVIEW, but locked row inside tx already moved to CONFIRMED
      const staleSession = {
        id: 'session-race',
        organizationId: 'org-id',
        errorRows: 0,
        status: ImportSessionStatus.READY_FOR_REVIEW,
        uploadedBy: 'user-id',
      };
      sessionRepository.findOne.mockResolvedValueOnce(staleSession);
      rowRepository.find.mockResolvedValueOnce([
        {
          id: 'row-r1',
          sessionId: 'session-race',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: { code: 'D-RACE', name: 'Race Tour' },
        },
      ]);

      const lockMock = jest.fn().mockReturnThis();
      const raceTxManager = createMockEntityManager();
      (raceTxManager.createQueryBuilder as jest.Mock).mockReturnValue({
        setLock: lockMock,
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          ...staleSession,
          status: ImportSessionStatus.CONFIRMED,
        }),
      });
      dataSource.transaction.mockImplementationOnce((cb: any) =>
        cb(raceTxManager),
      );

      await expect(service.confirm('org-id', 'session-race')).rejects.toThrow(
        ConflictException,
      );
      expect(lockMock).toHaveBeenCalledWith('pessimistic_write');
      expect(raceTxManager.save).not.toHaveBeenCalled();
    });

    it('sanitizes uploader relation in findOne using toPublicUser allowlist', async () => {
      sessionRepository.findOne.mockResolvedValueOnce({
        id: 'session-uploader-1',
        organizationId: 'org-id',
        status: ImportSessionStatus.READY_FOR_REVIEW,
        uploadedBy: 'u-uploader',
        uploader: {
          id: 'u-uploader',
          fullName: 'Uploader User',
          email: 'uploader@skylux.vn',
          phone: '0909888777',
          passwordHash: '$2b$10$secret',
          refreshTokenHash: 'rt-secret',
          authVersion: 4,
          mustChangePassword: true,
          twoFactorEnabled: false,
          notificationPreferences: { dossierUpdates: true },
          lastLoginAt: new Date('2026-01-01T00:00:00Z'),
          department: {
            id: 'dept-1',
            name: 'Sales',
            code: 'SALES',
            manager: { id: 'mgr-1', passwordHash: 'nested-secret' },
          },
        },
      });

      const session = await service.findOne('org-id', 'session-uploader-1');
      const uploader = session.uploader as any;

      expect(uploader.fullName).toBe('Uploader User');
      expect(uploader.passwordHash).toBeUndefined();
      expect(uploader.refreshTokenHash).toBeUndefined();
      expect(uploader.authVersion).toBeUndefined();
      expect(uploader.mustChangePassword).toBeUndefined();
      expect(uploader.twoFactorEnabled).toBeUndefined();
      expect(uploader.notificationPreferences).toBeUndefined();
      expect(uploader.lastLoginAt).toBeUndefined();
      expect(uploader.phone).toBeUndefined();
      expect(uploader.department).toEqual({
        id: 'dept-1',
        code: 'SALES',
        name: 'Sales',
      });
    });
  });
});
