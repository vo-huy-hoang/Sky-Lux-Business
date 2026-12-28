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
import { Repository, DataSource } from 'typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ImportSession } from './entities/import-session.entity';
import { ImportRow } from './entities/import-row.entity';
import { ImportError } from './entities/import-error.entity';
import { ImportTemplate } from './entities/import-template.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Customer } from '../customers/entities/customer.entity';
import { getQueueToken } from '@nestjs/bullmq';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CustomerAccessPolicyService } from '../customers/customer-access-policy.service';
import { CUSTOMER_BUDGET_FORMAT } from './customer-budget.parser';
import { ImportAccessPolicyService } from './import-access-policy.service';

describe('Imports Module (Integration)', () => {
  let controller: ImportsController;
  let sessionRepository: jest.Mocked<Repository<ImportSession>>;
  let rowRepository: jest.Mocked<Repository<ImportRow>>;
  let errorRepository: jest.Mocked<Repository<ImportError>>;

  const orgA = 'org-A-uuid';
  const orgB = 'org-B-uuid';
  const importActor = {
    id: 'user-uuid',
    organizationId: orgA,
    employeeCode: 'EMP-001',
    fullName: 'Import Operator',
    email: 'operator@example.com',
    roles: [],
    permissions: [],
  } satisfies CurrentUserPayload;

  const mockSessionOfOrgB = {
    id: 'session-B-uuid',
    organizationId: orgB,
    errorRows: 0,
    validRows: 1,
    status: 'READY_FOR_REVIEW',
  } as unknown as ImportSession;

  const mockSessionRepository = {
    findOne: jest.fn(),
    create: jest.fn((dto) => dto),
    save: jest.fn(),
  };

  const mockRowRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    findAndCount: jest.fn(),
    save: jest.fn(),
  };

  const mockErrorRepository = {
    findAndCount: jest.fn(),
  };

  const mockTemplateRepository = {
    findOne: jest.fn(),
  };

  const mockDossierRepository = {
    create: jest.fn((dto) => dto),
  };

  const mockQueue = {
    add: jest.fn(),
  };

  const mockDataSource = {
    transaction: jest.fn().mockImplementation((cb) => {
      const mockManager = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((entityClass, data) => data || {}),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
        save: jest
          .fn()
          .mockImplementation((entityClass, data) => Promise.resolve(data)),
      };
      return cb(mockManager);
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ImportsController],
      providers: [
        ImportsService,
        ImportAccessPolicyService,
        {
          provide: getRepositoryToken(ImportSession),
          useValue: mockSessionRepository,
        },
        {
          provide: getRepositoryToken(ImportRow),
          useValue: mockRowRepository,
        },
        {
          provide: getRepositoryToken(ImportError),
          useValue: mockErrorRepository,
        },
        {
          provide: getRepositoryToken(ImportTemplate),
          useValue: mockTemplateRepository,
        },
        {
          provide: getRepositoryToken(Dossier),
          useValue: mockDossierRepository,
        },
        {
          provide: getQueueToken('import-queue'),
          useValue: mockQueue,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    controller = module.get<ImportsController>(ImportsController);
    sessionRepository = module.get<Repository<ImportSession>>(
      getRepositoryToken(ImportSession),
    ) as jest.Mocked<Repository<ImportSession>>;
    rowRepository = module.get<Repository<ImportRow>>(
      getRepositoryToken(ImportRow),
    ) as jest.Mocked<Repository<ImportRow>>;
    errorRepository = module.get<Repository<ImportError>>(
      getRepositoryToken(ImportError),
    ) as jest.Mocked<Repository<ImportError>>;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Cô lập đa doanh nghiệp (Multi-tenancy isolation)', () => {
    it('Doanh nghiệp A KHÔNG THỂ xem trạng thái phiên nhập của Doanh nghiệp B (Trả về 404)', async () => {
      sessionRepository.findOne.mockImplementation(({ where }: any) => {
        if (where.id === 'session-B-uuid' && where.organizationId === orgA) {
          return Promise.resolve(null);
        }
        return Promise.resolve(mockSessionOfOrgB);
      });

      await expect(
        controller.findOne(importActor, 'session-B-uuid'),
      ).rejects.toThrow(NotFoundException);
    });

    it('Doanh nghiệp A KHÔNG THỂ sửa dòng staging của Doanh nghiệp B (Trả về 404)', async () => {
      sessionRepository.findOne.mockImplementation(({ where }: any) => {
        if (where.id === 'session-B-uuid' && where.organizationId === orgA) {
          return Promise.resolve(null);
        }
        return Promise.resolve(mockSessionOfOrgB);
      });

      await expect(
        controller.updateRowStaging(importActor, 'session-B-uuid', 'row-uuid', {
          rawData: { name: 'Hack Name' },
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('2. Kiểm soát điều kiện Đồng bộ dữ liệu (Confirm validation)', () => {
    it('KHÔNG THỂ confirm phiên nhập nếu phiên có chứa dòng bị lỗi (errorRows > 0)', async () => {
      const mockSessionWithError = {
        id: 'session-error-uuid',
        organizationId: orgA,
        errorRows: 2,
        validRows: 3,
        status: 'READY_FOR_REVIEW',
        uploadedBy: importActor.id,
      } as unknown as ImportSession;

      sessionRepository.findOne.mockResolvedValue(mockSessionWithError);

      await expect(
        controller.confirm(importActor, 'session-error-uuid'),
      ).rejects.toThrow(BadRequestException);
    });

    it('Đồng bộ thành công và di chuyển dữ liệu sang bảng Dossier nếu hợp lệ', async () => {
      const mockSessionValid = {
        id: 'session-valid-uuid',
        organizationId: orgA,
        errorRows: 0,
        validRows: 1,
        status: 'READY_FOR_REVIEW',
        uploadedBy: 'user-uuid',
      } as unknown as ImportSession;

      sessionRepository.findOne.mockResolvedValue(mockSessionValid);

      const mockRows = [
        {
          id: 'row-1',
          sessionId: 'session-valid-uuid',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: { code: 'D-001', name: 'Valid Dossier' },
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows as any);

      const result = await controller.confirm(
        importActor,
        'session-valid-uuid',
      );

      expect(result).toEqual({
        message: 'Nhập dữ liệu thành công',
        importedRowsCount: 1,
        createdDossiers: expect.any(Array),
      });
    });
  });

  describe('3. Tách Import Validate (Read-Only) khỏi Confirm Commit (Ticket 07)', () => {
    it('Staged new customer is created atomically within transaction only upon confirm', async () => {
      const mockSessionValid = {
        id: 'session-ticket07-uuid',
        organizationId: orgA,
        errorRows: 0,
        validRows: 1,
        status: 'READY_FOR_REVIEW',
        uploadedBy: 'user-uuid',
      } as unknown as ImportSession;

      sessionRepository.findOne.mockResolvedValue(mockSessionValid);

      const mockRows = [
        {
          id: 'row-t07',
          sessionId: 'session-ticket07-uuid',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            code: 'TOUR-T07-001',
            name: 'Tour Ha Long Bay',
            customerCode: 'KH-STAGED-NEW',
            customerName: 'Khach Hang Moi T07',
            customerStatus: 'NEW_TO_BE_CREATED',
            phone: '0988776655',
            email: 'newt07@example.com',
          },
        },
      ];
      rowRepository.find.mockResolvedValue(mockRows as any);

      const createdCustomer = { id: 'cust-t07-id', code: 'KH-STAGED-NEW' };
      const txManager = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((entityClass, data) => ({ id: 'cust-t07-id', ...data })),
        save: jest.fn().mockImplementation((entityClass, data) => {
          if (entityClass === Customer) return Promise.resolve(createdCustomer);
          return Promise.resolve(data);
        }),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      mockDataSource.transaction.mockImplementationOnce((cb) => cb(txManager));

      const result = await controller.confirm(
        importActor,
        'session-ticket07-uuid',
      );

      expect(result.importedRowsCount).toBe(1);
      // Verify atomic customer creation in transaction
      expect(txManager.create).toHaveBeenCalledWith(
        Customer,
        expect.objectContaining({
          organizationId: orgA,
          code: 'KH-STAGED-NEW',
          displayName: 'Khach Hang Moi T07',
        }),
      );
      expect(txManager.save).toHaveBeenCalledWith(
        Customer,
        expect.objectContaining({ code: 'KH-STAGED-NEW' }),
      );
      // Verify dossier created with resolved customerId
      expect(mockDossierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: 'cust-t07-id',
        }),
      );
    });

    it('Zero pre-confirm master mutations: Staging row updates and validation do not write to master tables', async () => {
      const mockSession = {
        id: 'session-zero-mutations',
        organizationId: orgA,
        status: 'READY_FOR_REVIEW',
        uploadedBy: importActor.id,
      } as unknown as ImportSession;

      sessionRepository.findOne.mockResolvedValue(mockSession);
      const mockRow = {
        id: 'row-zero',
        sessionId: 'session-zero-mutations',
        rawData: validImportFixture({ 'Mã khách hàng': 'KH-BRAND-NEW', 'Tên khách hàng': 'Khách Mới' }),
        status: 'READY_FOR_REVIEW',
      } as unknown as ImportRow;
      rowRepository.findOne.mockResolvedValue(mockRow);
      rowRepository.save.mockResolvedValue({ ...mockRow, status: 'PENDING' } as any);

      await controller.updateRowStaging(importActor, 'session-zero-mutations', 'row-zero', {
        rawData: { 'Mã khách hàng': 'KH-EDITED', 'Tên khách hàng': 'Khách Mới Sửa' },
      });

      // Verify that master database transaction was NEVER called during staging edit
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
      // Verify row status set to PENDING and validation queued asynchronously without master mutations
      expect(mockQueue.add).toHaveBeenCalledWith('validate-rows', {
        sessionId: 'session-zero-mutations',
      });
    });
  });

  describe('4. Cross-module Import Attribution & CustomerAccessPolicy Visibility (Ticket 02)', () => {
    it('attributes newly imported customer to SALES_A (hidden from SALES_B), and lets SALES_B reuse shared customer without mutating SALES_A ownership while surfacing to both', async () => {
      const salesA: CurrentUserPayload = {
        id: 'sales-a-uuid',
        organizationId: orgA,
        employeeCode: 'SALES-A',
        fullName: 'Sales A',
        email: 'salesa@example.com',
        roles: ['SALES'],
        permissions: ['import.manage', 'customer.manage', 'dossier.view.own'],
      };
      const salesB: CurrentUserPayload = {
        id: 'sales-b-uuid',
        organizationId: orgA,
        employeeCode: 'SALES-B',
        fullName: 'Sales B',
        email: 'salesb@example.com',
        roles: ['SALES'],
        permissions: ['import.manage', 'customer.manage', 'dossier.view.own'],
      };
      const salesC: CurrentUserPayload = {
        id: 'sales-c-uuid',
        organizationId: orgA,
        employeeCode: 'SALES-C',
        fullName: 'Sales C',
        email: 'salesc@example.com',
        roles: ['SALES'],
        permissions: ['import.manage', 'customer.manage', 'dossier.view.own'],
      };
      const operatorUser: CurrentUserPayload = {
        id: 'operator-uuid',
        organizationId: orgA,
        employeeCode: 'OP-1',
        fullName: 'Operator',
        email: 'op@example.com',
        roles: ['OPERATOR'],
        permissions: ['customer.manage'],
      };

      const customerStore: Array<Record<string, any>> = [];
      const dossierStore: Array<Record<string, any>> = [];

      const createStatefulTxManager = () => ({
        find: jest.fn().mockImplementation(async (entityClass: any, opts?: any) => {
          if (entityClass === Customer) {
            const targetOrg = opts?.where?.organizationId;
            return customerStore.filter(
              (c) => (!targetOrg || c.organizationId === targetOrg) && !c.deletedAt,
            );
          }
          return [];
        }),
        findOne: jest.fn().mockImplementation(async (entityClass: any, opts?: any) => {
          if (entityClass === Customer) {
            const where = opts?.where || {};
            return (
              customerStore.find(
                (c) =>
                  !c.deletedAt &&
                  (!where.id || c.id === where.id) &&
                  (!where.organizationId || c.organizationId === where.organizationId) &&
                  (!where.code || c.code === where.code),
              ) || null
            );
          }
          return null;
        }),
        create: jest.fn((_entityClass: any, data: any) => ({ ...data })),
        save: jest.fn().mockImplementation(async (entityClass: any, data: any) => {
          if (entityClass === Customer) {
            const saved = {
              id: data.id || `cust-${customerStore.length + 1}`,
              createdAt: new Date(),
              ...data,
            };
            customerStore.push(saved);
            return saved;
          }
          if (entityClass === Dossier) {
            const saved = {
              id: data.id || `dossier-${dossierStore.length + 1}`,
              createdAt: new Date(),
              deletedAt: null,
              ...data,
            };
            dossierStore.push(saved);
            return saved;
          }
          return { id: 'entity-id', ...data };
        }),
        update: jest.fn().mockImplementation(async (entityClass: any, where: any, patch: any) => {
          if (entityClass === Customer) {
            const target = customerStore.find(
              (c) => c.id === where.id && c.organizationId === where.organizationId,
            );
            if (target) {
              Object.assign(target, patch);
            }
          }
          return { affected: 1 };
        }),
      });

      const policyModule = await Test.createTestingModule({
        providers: [
          CustomerAccessPolicyService,
          {
            provide: getRepositoryToken(Customer),
            useValue: { findOne: jest.fn() },
          },
        ],
      }).compile();
      const customerAccessPolicy = policyModule.get(CustomerAccessPolicyService);

      const queryVisibleCustomers = (viewer: CurrentUserPayload) => {
        const filters: Array<{ scopedSalesUserId?: string; scopedOrgId?: string; denyAll?: boolean }> = [];
        const qb = {
          andWhere: jest.fn((sql: string, params?: Record<string, any>) => {
            if (sql.trim() === '1 = 0') {
              filters.push({ denyAll: true });
            } else if (params?.scopedSalesUserId) {
              filters.push({
                scopedSalesUserId: params.scopedSalesUserId,
                scopedOrgId: params.scopedOrgId,
              });
            }
            return qb;
          }),
        } as any;

        customerAccessPolicy.applyVisibilityScope(qb, 'customer', viewer);

        return customerStore.filter((customer) => {
          if (customer.organizationId !== viewer.organizationId || customer.deletedAt) {
            return false;
          }
          for (const f of filters) {
            if (f.denyAll) return false;
            if (f.scopedSalesUserId) {
              const isAssignedOwner = customer.assignedSalesId === f.scopedSalesUserId;
              const hasLinkedDossier = dossierStore.some(
                (d) =>
                  d.customerId === customer.id &&
                  d.organizationId === f.scopedOrgId &&
                  !d.deletedAt &&
                  (d.salesUserId === f.scopedSalesUserId ||
                    d.createdBy === f.scopedSalesUserId),
              );
              if (!isAssignedOwner && !hasLinkedDossier) {
                return false;
              }
            }
          }
          return true;
        });
      };

      // Step 1: SALES_A confirms a customer-budget import creating a brand-new customer
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-sales-a',
        organizationId: orgA,
        errorRows: 0,
        validRows: 1,
        uploadedBy: salesA.id,
        status: 'READY_FOR_REVIEW',
      } as unknown as ImportSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-a-1',
          sessionId: 'session-sales-a',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            name: 'Tour Phu Quoc - Sales A',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Cong Ty Alpha',
            phone: '0912000111',
            email: 'alpha@corp.vn',
            dateOfBirth: '1991-05-10',
          },
        },
      ] as any);
      mockDataSource.transaction.mockImplementationOnce((cb) => cb(createStatefulTxManager()));

      await controller.confirm(salesA, 'session-sales-a');

      expect(customerStore).toHaveLength(1);
      expect(customerStore[0].assignedSalesId).toBe(salesA.id);
      expect(dossierStore).toHaveLength(1);
      expect(dossierStore[0].salesUserId).toBe(salesA.id);
      expect(dossierStore[0].createdBy).toBe(salesA.id);

      // Immediately visible to SALES_A, hidden from SALES_B
      expect(queryVisibleCustomers(salesA)).toHaveLength(1);
      expect(queryVisibleCustomers(salesB)).toHaveLength(0);

      // Step 2: SALES_B confirms an import matching the existing customer by normalized Name + Email (Method A)
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-sales-b',
        organizationId: orgA,
        errorRows: 0,
        validRows: 1,
        uploadedBy: salesB.id,
        status: 'READY_FOR_REVIEW',
      } as unknown as ImportSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-b-1',
          sessionId: 'session-sales-b',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            name: 'Tour Da Nang - Sales B',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'CONG TY ALPHA',
            phone: '0988777666',
            email: 'ALPHA@CORP.VN',
            dateOfBirth: '2000-01-01',
          },
        },
      ] as any);
      mockDataSource.transaction.mockImplementationOnce((cb) => cb(createStatefulTxManager()));

      await controller.confirm(salesB, 'session-sales-b');

      // No duplicate customer created, original profile and ownership untouched (zero backfill)
      expect(customerStore).toHaveLength(1);
      expect(customerStore[0].assignedSalesId).toBe(salesA.id);
      expect(customerStore[0].displayName).toBe('Cong Ty Alpha');
      expect(customerStore[0].phone).toBe('0912000111');
      expect(customerStore[0].email).toBe('alpha@corp.vn');
      expect(customerStore[0].dateOfBirth).toBe('1991-05-10');

      // New dossier links shared customer to SALES_B
      expect(dossierStore).toHaveLength(2);
      expect(dossierStore[1].customerId).toBe(customerStore[0].id);
      expect(dossierStore[1].salesUserId).toBe(salesB.id);
      expect(dossierStore[1].createdBy).toBe(salesB.id);

      // Both SALES_A and SALES_B see the shared customer; SALES_C still cannot; OPERATOR sees all
      expect(queryVisibleCustomers(salesA)).toHaveLength(1);
      expect(queryVisibleCustomers(salesB)).toHaveLength(1);
      expect(queryVisibleCustomers(salesC)).toHaveLength(0);
      expect(queryVisibleCustomers(operatorUser)).toHaveLength(1);

      // Step 3: SALES_B confirms an import with a NEW customerName sharing the same email/phone -> creates a second Customer owned by SALES_B
      sessionRepository.findOne.mockResolvedValue({
        id: 'session-sales-b-new-name',
        organizationId: orgA,
        errorRows: 0,
        validRows: 1,
        uploadedBy: salesB.id,
        status: 'READY_FOR_REVIEW',
      } as unknown as ImportSession);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-b-2',
          sessionId: 'session-sales-b-new-name',
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: {
            name: 'Tour Nha Trang - Sales B New Client',
            importFormat: CUSTOMER_BUDGET_FORMAT,
            customerName: 'Chi Nhanh Alpha HCM',
            phone: '0912000111',
            email: 'ALPHA@CORP.VN',
            dateOfBirth: '1998-09-09',
          },
        },
      ] as any);
      mockDataSource.transaction.mockImplementationOnce((cb) => cb(createStatefulTxManager()));

      await controller.confirm(salesB, 'session-sales-b-new-name');

      expect(customerStore).toHaveLength(2);
      expect(customerStore[1].displayName).toBe('Chi Nhanh Alpha HCM');
      expect(customerStore[1].assignedSalesId).toBe(salesB.id);
      expect(dossierStore).toHaveLength(3);
      expect(dossierStore[2].customerId).toBe(customerStore[1].id);
      expect(dossierStore[2].salesUserId).toBe(salesB.id);

      // SALES_A only sees Customer 1; SALES_B sees both Customer 1 and Customer 2; SALES_C sees 0; OPERATOR sees both
      expect(queryVisibleCustomers(salesA)).toHaveLength(1);
      expect(queryVisibleCustomers(salesB)).toHaveLength(2);
      expect(queryVisibleCustomers(salesC)).toHaveLength(0);
      expect(queryVisibleCustomers(operatorUser)).toHaveLength(2);
    });
  });

  describe('5. Account-Scoped Import Session Isolation (Ticket 01)', () => {
    const salesA: CurrentUserPayload = {
      id: 'sales-a-iso-uuid',
      organizationId: orgA,
      employeeCode: 'SALES-A',
      fullName: 'Sales A',
      email: 'salesa@skylux.vn',
      roles: ['SALES'],
      permissions: ['import.manage', 'dossier.view.own'],
    };

    const salesB: CurrentUserPayload = {
      id: 'sales-b-iso-uuid',
      organizationId: orgA,
      employeeCode: 'SALES-B',
      fullName: 'Sales B',
      email: 'salesb@skylux.vn',
      roles: ['SALES'],
      permissions: ['import.manage', 'dossier.view.own'],
    };

    const operatorUser: CurrentUserPayload = {
      id: 'operator-iso-uuid',
      organizationId: orgA,
      employeeCode: 'OP-01',
      fullName: 'Operator',
      email: 'op@skylux.vn',
      roles: ['OPERATOR'],
      permissions: ['import.manage', 'dossier.view.all'],
    };

    const ceoAdminUser: CurrentUserPayload = {
      id: 'ceo-iso-uuid',
      organizationId: orgA,
      employeeCode: 'CEO-01',
      fullName: 'CEO Admin',
      email: 'ceo@skylux.vn',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };

    const ceoAdminOrgB: CurrentUserPayload = {
      id: 'ceo-orgb-uuid',
      organizationId: orgB,
      employeeCode: 'CEO-B',
      fullName: 'CEO Org B',
      email: 'ceob@other.vn',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };

    const sessionOwnedBySalesA = () =>
      ({
        id: 'session-owned-by-sales-a',
        organizationId: orgA,
        uploadedBy: salesA.id,
        fileName: 'sales-a-budget.xlsx',
        errorRows: 0,
        validRows: 1,
        status: 'READY_FOR_REVIEW',
      }) as unknown as ImportSession;

    beforeEach(() => {
      sessionRepository.findOne.mockImplementation(({ where }: any) => {
        if (
          where?.id === 'session-owned-by-sales-a' &&
          where?.organizationId === orgA
        ) {
          return Promise.resolve(sessionOwnedBySalesA());
        }
        return Promise.resolve(null);
      });

      rowRepository.findOne.mockResolvedValue({
        id: 'row-iso-1',
        sessionId: 'session-owned-by-sales-a',
        rawData: validImportFixture({ 'Tên hồ sơ': 'Tour Sapa' }),
        status: 'VALID',
      } as unknown as ImportRow);
      rowRepository.save.mockImplementation((row: any) => Promise.resolve(row));
      rowRepository.findAndCount.mockResolvedValue([
        [
          {
            id: 'row-iso-1',
            sessionId: 'session-owned-by-sales-a',
            rowNumber: 1,
            status: 'VALID',
            rawData: validImportFixture({}),
          normalizedData: { name: 'Tour Sapa' },
          },
        ] as any,
        1,
      ]);
      rowRepository.find.mockResolvedValue([
        {
          id: 'row-iso-1',
          sessionId: 'session-owned-by-sales-a',
          rowNumber: 1,
          status: 'VALID',
          rawData: validImportFixture({}),
          normalizedData: { code: 'D-ISO-1', name: 'Tour Sapa' },
        },
      ] as any);
      errorRepository.findAndCount.mockResolvedValue([[], 0]);
    });

    it('rejects SALES_B with 404 NotFoundException on findOne, preview, errors, updateRowStaging, validateSession, and confirm of SALES_A session', async () => {
      await expect(
        controller.findOne(salesB, 'session-owned-by-sales-a'),
      ).rejects.toThrow(NotFoundException);

      await expect(
        controller.preview(salesB, 'session-owned-by-sales-a', {
          page: 1,
          limit: 10,
        }),
      ).rejects.toThrow(NotFoundException);

      await expect(
        controller.errors(salesB, 'session-owned-by-sales-a', {
          page: 1,
          limit: 10,
        }),
      ).rejects.toThrow(NotFoundException);

      await expect(
        controller.updateRowStaging(
          salesB,
          'session-owned-by-sales-a',
          'row-iso-1',
          { rawData: { 'Tên hồ sơ': 'Tampered' } },
        ),
      ).rejects.toThrow(NotFoundException);

      await expect(
        controller.validateSession(salesB, 'session-owned-by-sales-a'),
      ).rejects.toThrow(NotFoundException);

      await expect(
        controller.confirm(salesB, 'session-owned-by-sales-a'),
      ).rejects.toThrow(NotFoundException);

      expect(mockQueue.add).not.toHaveBeenCalled();
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('rejects CEO_ADMIN from another organization with 404 NotFoundException', async () => {
      await expect(
        controller.findOne(ceoAdminOrgB, 'session-owned-by-sales-a'),
      ).rejects.toThrow(NotFoundException);
    });

    it.each([
      ['SALES_A (owner)', salesA],
      ['OPERATOR (org-wide)', operatorUser],
      ['CEO_ADMIN (org-wide)', ceoAdminUser],
    ])(
      'allows %s across findOne, preview, errors, updateRowStaging, validateSession, and confirm',
      async (_label, actor) => {
        const found = await controller.findOne(
          actor,
          'session-owned-by-sales-a',
        );
        expect(found.id).toBe('session-owned-by-sales-a');

        const preview = await controller.preview(
          actor,
          'session-owned-by-sales-a',
          { page: 1, limit: 10 },
        );
        expect(preview.data).toHaveLength(1);

        const errors = await controller.errors(
          actor,
          'session-owned-by-sales-a',
          { page: 1, limit: 10 },
        );
        expect(errors.data).toEqual([]);

        const updatedRow = await controller.updateRowStaging(
          actor,
          'session-owned-by-sales-a',
          'row-iso-1',
          { rawData: { 'Tên hồ sơ': 'Tour Sapa Updated' } },
        );
        expect(updatedRow.id).toBe('row-iso-1');

        const validated = await controller.validateSession(
          actor,
          'session-owned-by-sales-a',
        );
        expect(validated.message).toContain('kiểm duyệt');

        const confirmed = await controller.confirm(
          actor,
          'session-owned-by-sales-a',
        );
        expect(confirmed.importedRowsCount).toBe(1);
      },
    );
  });
});
