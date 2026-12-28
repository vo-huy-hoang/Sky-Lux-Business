jest.mock('./dossier-import-code.util', () => {
  const actual = jest.requireActual<typeof import('./dossier-import-code.util')>('./dossier-import-code.util');
  const { importCodeManagerFixture } = jest.requireActual<typeof import('../../common/testing/import-fixtures')>('../../common/testing/import-fixtures');
  return {
    ...actual,
    createDossierImportCodeAllocator: (_manager: unknown, organizationId: string, userId: string | undefined, now?: Date) =>
      actual.createDossierImportCodeAllocator(importCodeManagerFixture() as unknown as import('typeorm').EntityManager, organizationId, userId, now),
  };
});

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bullmq';
import { DataSource } from 'typeorm';
import * as xlsx from 'xlsx';
import { parseCustomerBudgetWorkbook } from './customer-budget.parser';
import { ImportProcessor } from './queue/import.processor';
import { ImportsService } from './imports.service';
import { ImportSession } from './entities/import-session.entity';
import { ImportRow } from './entities/import-row.entity';
import { ImportError } from './entities/import-error.entity';
import { ImportTemplate } from './entities/import-template.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Comment } from '../dossiers/entities/comment.entity';
import { Payment } from '../dossiers/entities/payment.entity';
import { User } from '../users/entities/user.entity';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DossiersService } from '../dossiers/dossiers.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { ImportSessionStatus } from '../../common/enums';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';

describe('Ticket 03: Customer Contact E2E Pipeline Regression (Excel Parse -> Validate -> Confirm -> Dossier Detail)', () => {
  const organizationId = 'org-e2e-contact';
  const actorUser: CurrentUserPayload = {
    id: 'user-sales-1',
    organizationId,
    employeeCode: 'EMP001',
    fullName: 'Sales User',
    email: 'sales@skylux.vn',
    roles: ['SALES'],
    permissions: ['dossier.view.all', 'import.create'],
  };

  let customersStore: Customer[];
  let dossiersStore: Dossier[];
  let rowsStore: ImportRow[];
  let sessionsStore: ImportSession[];
  let idSeq: number;

  let processor: ImportProcessor;
  let importsService: ImportsService;
  let dossiersService: DossiersService;

  beforeEach(async () => {
    customersStore = [];
    dossiersStore = [];
    rowsStore = [];
    sessionsStore = [];
    idSeq = 1;

    const nextId = (prefix: string) => `${prefix}-${idSeq++}`;

    const sessionRepository = {
      findOne: jest.fn(async ({ where }: any) =>
        sessionsStore.find(
          (s) =>
            s.id === where.id &&
            (!where.organizationId || s.organizationId === where.organizationId),
        ) ?? null,
      ),
      update: jest.fn(async (id: string, patch: any) => {
        const s = sessionsStore.find((item) => item.id === id);
        if (s) Object.assign(s, patch);
      }),
      save: jest.fn(async (entity: any) => {
        const idx = sessionsStore.findIndex((s) => s.id === entity.id);
        if (idx >= 0) sessionsStore[idx] = entity;
        else sessionsStore.push(entity);
        return entity;
      }),
    };

    const rowRepository = {
      find: jest.fn(async ({ where }: any) =>
        rowsStore.filter(
          (r) =>
            r.sessionId === where.sessionId &&
            (!where.status || r.status === where.status),
        ),
      ),
      findOne: jest.fn(async ({ where }: any) =>
        rowsStore.find(
          (r) => r.id === where.id && r.sessionId === where.sessionId,
        ) ?? null,
      ),
      save: jest.fn(async (entity: any) => {
        const idx = rowsStore.findIndex((r) => r.id === entity.id);
        if (idx >= 0) rowsStore[idx] = entity;
        else rowsStore.push(entity);
        return entity;
      }),
    };

    const errorRepository = {
      create: jest.fn((data: any) => data),
      save: jest.fn(async (data: any) => data),
      delete: jest.fn(async () => undefined),
    };

    const customerRepository = {
      find: jest.fn(async ({ where }: any) =>
        customersStore.filter((c) => c.organizationId === where.organizationId),
      ),
      findOne: jest.fn(async ({ where }: any) =>
        customersStore.find(
          (c) =>
            c.organizationId === where.organizationId &&
            (!where.code || c.code === where.code) &&
            (!where.id || c.id === where.id),
        ) ?? null,
      ),
    };

    const dossierRepository = {
      create: jest.fn((data: any) => ({ ...data })),
      findOne: jest.fn(async ({ where, relations }: any) => {
        const found = dossiersStore.find(
          (d) =>
            d.organizationId === where.organizationId &&
            (!where.id || d.id === where.id) &&
            (!where.code || d.code === where.code),
        );
        if (!found) return null;
        if (relations?.customer) {
          return {
            ...found,
            customer: customersStore.find((c) => c.id === found.customerId),
          };
        }
        return found;
      }),
      createQueryBuilder: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      })),
    };

    const txManager = {
      findOne: jest.fn(async (entity: any, { where }: any) => {
        if (entity === Customer) {
          return (
            customersStore.find(
              (c) =>
                c.organizationId === where.organizationId &&
                (!where.code || c.code === where.code),
            ) ?? null
          );
        }
        return null;
      }),
      find: jest.fn(async (entity: any, { where }: any) => {
        if (entity === Customer) {
          return customersStore.filter(
            (c) => c.organizationId === where.organizationId,
          );
        }
        return [];
      }),
      create: jest.fn((_entity: any, data: any) => ({ ...data })),
      save: jest.fn(async (entity: any, data: any) => {
        if (entity === Customer) {
          const saved = { id: nextId('cust'), ...data };
          customersStore.push(saved);
          return saved;
        }
        if (entity === Dossier) {
          const saved = { id: nextId('dos'), ...data };
          dossiersStore.push(saved);
          return saved;
        }
        return { id: nextId('ent'), ...data };
      }),
      update: jest.fn(),
    };

    const dataSource = {
      transaction: jest.fn(async (cb: any) => cb(txManager)),
      getRepository: jest.fn((entity: any) => {
        if (entity === Customer) return customerRepository;
        return dossierRepository;
      }),
    };

    const auditLogsService = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportProcessor,
        ImportsService,
        DossiersService,
        DossierAccessPolicyService,
        { provide: getRepositoryToken(ImportSession), useValue: sessionRepository },
        { provide: getRepositoryToken(ImportRow), useValue: rowRepository },
        { provide: getRepositoryToken(ImportError), useValue: errorRepository },
        { provide: getRepositoryToken(ImportTemplate), useValue: { findOne: jest.fn() } },
        { provide: getRepositoryToken(Customer), useValue: customerRepository },
        { provide: getRepositoryToken(Supplier), useValue: { find: jest.fn().mockResolvedValue([]) } },
        { provide: getRepositoryToken(Dossier), useValue: dossierRepository },
        { provide: getRepositoryToken(Comment), useValue: { findOne: jest.fn(), create: jest.fn(), save: jest.fn() } },
        { provide: getRepositoryToken(Payment), useValue: { find: jest.fn().mockResolvedValue([]) } },
        { provide: getRepositoryToken(User), useValue: { find: jest.fn().mockResolvedValue([actorUser]) } },
        { provide: getQueueToken('import-queue'), useValue: { add: jest.fn() } },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    processor = module.get(ImportProcessor);
    importsService = module.get(ImportsService);
    dossiersService = module.get(DossiersService);
  });

  it('persists recovered 9-digit numeric Excel phone and normalized email through confirmation into DossierDetail', async () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    const cells: Record<string, unknown> = {
      D9: 'TOUR CÔNG TY CODLUCK',
      B10: 'Họ tên người liên hệ',
      C10: 'Võ Huy Hoàng',
      D10: 'SĐT',
      E10: 974231560,
      F10: 'Email',
      G10: 'HuyHoangDN2005@Gmail.com',
      G15: 'LOẠI HÌNH',
      H15: 'INBOUND',
      B16: 'TỔNG DOANH THU',
      C16: 145800000,
      A18: 'STT',
      B18: 'NỘI DUNG',
    };
    for (const [addr, val] of Object.entries(cells)) {
      sheet[addr] = { v: val, t: typeof val === 'number' ? 'n' : 's' };
    }
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(wb);
    const sessionId = '11111111-1111-1111-1111-111111111111';
    sessionsStore.push({
      id: sessionId,
      organizationId,
      status: ImportSessionStatus.PROCESSING,
      uploadedBy: actorUser.id,
      errorRows: 0,
      validRows: 0,
      totalRows: 1,
      processedRows: 0,
    } as ImportSession);
    rowsStore.push({
      id: 'row-codluck-1',
      sessionId,
      sheetName: 'DỰ TOÁN',
      rowNumber: 1,
      status: 'PENDING',
      rawData: parsed,
    } as unknown as ImportRow);

    await (processor as any).handleValidateRows(sessionId);
    const confirmRes = await importsService.confirm(actorUser, sessionId);
    expect(confirmRes.importedRowsCount).toBe(1);

    const detail = await dossiersService.findOne(
      actorUser,
      confirmRes.createdDossiers[0].dossierId,
      false,
    );
    expect(detail.customer).toEqual(
      expect.objectContaining({
        displayName: 'Võ Huy Hoàng',
        phone: '0974231560',
        email: 'huyhoangdn2005@gmail.com',
      }),
    );
  });

  it('prevents revenue leakage into blank phone and requires correction before confirmation', async () => {
    customersStore.push({
      id: 'existing-satguru',
      organizationId,
      code: 'KH-SATGURU',
      displayName: 'SATGURU TRAVEL',
      phone: '02439998888',
      email: 'invoice.vn@satgurutravel.com',
    } as Customer);

    const sheet = xlsx.utils.aoa_to_sheet([]);
    const cells: Record<string, unknown> = {
      D9: 'SATGURU',
      B10: 'Họ tên người liên hệ',
      C10: 'Anh Min',
      D10: 'SĐT',
      E10: '',
      F10: 'Email',
      G10: 'invoice.vn@satgurutravel.com',
      G15: 'LOẠI HÌNH',
      H15: 'INBOUND',
      B16: 'TỔNG DOANH THU',
      C16: 350000000, // 9-digit total starting with 3 - must NOT become phone
      A18: 'STT',
      B18: 'NỘI DUNG',
    };
    for (const [addr, val] of Object.entries(cells)) {
      sheet[addr] = { v: val, t: typeof val === 'number' ? 'n' : 's' };
    }
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(wb);
    expect(parsed['Số điện thoại']).toBe('');

    const sessionId = '22222222-2222-2222-2222-222222222222';
    sessionsStore.push({
      id: sessionId,
      organizationId,
      status: ImportSessionStatus.PROCESSING,
      uploadedBy: actorUser.id,
      errorRows: 0,
      validRows: 0,
      totalRows: 1,
      processedRows: 0,
    } as ImportSession);
    rowsStore.push({
      id: 'row-satguru-1',
      sessionId,
      sheetName: 'DỰ TOÁN',
      rowNumber: 1,
      status: 'PENDING',
      rawData: parsed,
    } as unknown as ImportRow);

    await (processor as any).handleValidateRows(sessionId);
    expect(rowsStore[0].status).toBe('ERROR');
    await expect(importsService.confirm(actorUser, sessionId)).rejects.toThrow();

    rowsStore[0].rawData['Số điện thoại'] = '0912345678';
    await (processor as any).handleValidateRows(sessionId);
    expect(rowsStore[0].normalizedData?.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'CUSTOMER_IDENTITY_CONFLICT' }),
      ]),
    );

    const confirmRes = await importsService.confirm(actorUser, sessionId);
    const detail = await dossiersService.findOne(
      actorUser,
      confirmRes.createdDossiers[0].dossierId,
      false,
    );

    expect(detail.customer).toEqual(
      expect.objectContaining({
        displayName: 'Anh Min',
        phone: '0912345678',
        email: 'invoice.vn@satgurutravel.com',
      }),
    );
  });
});
