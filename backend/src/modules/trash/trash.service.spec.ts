import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { Attachment } from '../attachments/entities/attachment.entity';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CustomerAccessPolicyService } from '../customers/customer-access-policy.service';
import { CustomerContact } from '../customers/entities/customer-contact.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Department } from '../departments/entities/department.entity';
import { Document } from '../documents/entities/document.entity';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { SavedReport } from '../reports/entities/report.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Task } from '../tasks/entities/task.entity';
import { TaskAccessPolicyService } from '../tasks/task-access-policy.service';
import { TasksService } from '../tasks/tasks.service';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { TrashService } from './trash.service';

function createMockQueryBuilder(rows: any[] = []) {
  const qb: any = {
    withDeleted: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue(rows),
    getManyAndCount: jest.fn().mockResolvedValue([rows, rows.length]),
    getOne: jest.fn().mockResolvedValue(rows[0] ?? null),
  };
  return qb;
}

describe('TrashService Security & Scope Isolation', () => {
  let service: TrashService;
  let mockRepos: Record<string, any>;
  let usersService: { restoreDeletedUser: jest.Mock };
  let tasksService: { restoreDeletedTask: jest.Mock };
  let auditLogsService: { record: jest.Mock };
  let configService: { get: jest.Mock };

  const ceoUser: CurrentUserPayload = {
    id: 'ceo-1',
    organizationId: 'org-1',
    employeeCode: 'CEO01',
    fullName: 'CEO One',
    email: 'ceo@example.com',
    roles: ['CEO_ADMIN'],
    permissions: ['trash.access', 'trash.users.view', 'trash.users.restore'],
  };

  const superAdminUser: CurrentUserPayload = {
    id: 'super-1',
    organizationId: 'org-1',
    employeeCode: 'SUP01',
    fullName: 'Super Admin',
    email: 'super@example.com',
    roles: ['SUPER_ADMIN'],
    isSystem: true,
    permissions: ['*'],
  };

  const spoofedSuperAdmin: CurrentUserPayload = {
    ...superAdminUser,
    id: 'spoof-1',
    isSystem: false,
    permissions: ['trash.access'],
  };

  const salesUser: CurrentUserPayload = {
    id: 'sales-1',
    organizationId: 'org-1',
    departmentId: 'dept-1',
    employeeCode: 'SAL01',
    fullName: 'Sales One',
    email: 'sales@example.com',
    roles: ['SALES'],
    permissions: [
      'trash.access',
      'trash.customers.view',
      'trash.customers.restore',
      'trash.contacts.view',
      'trash.contacts.restore',
      'trash.suppliers.view',
      'trash.suppliers.restore',
      'trash.tasks.view',
      'trash.tasks.restore',
      'trash.documents.view',
      'trash.documents.restore',
      'trash.attachments.view',
      'trash.attachments.restore',
      'trash.reports.view',
      'trash.reports.restore',
      'trash.estimates.view',
      'trash.estimates.restore',
      'trash.users.view',
      'trash.users.restore',
    ],
  };

  beforeEach(async () => {
    const repoFactory = () => ({
      createQueryBuilder: jest.fn(() => createMockQueryBuilder()),
      restore: jest.fn().mockResolvedValue({ affected: 1 }),
    });

    mockRepos = {
      users: repoFactory(),
      customers: repoFactory(),
      contacts: repoFactory(),
      suppliers: repoFactory(),
      departments: repoFactory(),
      organizations: repoFactory(),
      tasks: repoFactory(),
      documents: repoFactory(),
      attachments: repoFactory(),
      reports: repoFactory(),
      estimates: repoFactory(),
      dossiers: repoFactory(),
    };

    usersService = {
      restoreDeletedUser: jest.fn().mockResolvedValue({ restored: true }),
    };
    tasksService = {
      restoreDeletedTask: jest.fn().mockResolvedValue({ restored: true }),
    };
    auditLogsService = {
      record: jest.fn().mockResolvedValue(undefined),
    };
    configService = {
      get: jest.fn().mockReturnValue(['SUPER_ADMIN', 'CEO_ADMIN']),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrashService,
        { provide: getRepositoryToken(User), useValue: mockRepos.users },
        { provide: UsersService, useValue: usersService },
        {
          provide: getRepositoryToken(Customer),
          useValue: mockRepos.customers,
        },
        {
          provide: getRepositoryToken(CustomerContact),
          useValue: mockRepos.contacts,
        },
        {
          provide: getRepositoryToken(Supplier),
          useValue: mockRepos.suppliers,
        },
        {
          provide: getRepositoryToken(Department),
          useValue: mockRepos.departments,
        },
        {
          provide: getRepositoryToken(Organization),
          useValue: mockRepos.organizations,
        },
        { provide: getRepositoryToken(Task), useValue: mockRepos.tasks },
        { provide: TasksService, useValue: tasksService },
        {
          provide: getRepositoryToken(Document),
          useValue: mockRepos.documents,
        },
        {
          provide: getRepositoryToken(Attachment),
          useValue: mockRepos.attachments,
        },
        {
          provide: getRepositoryToken(SavedReport),
          useValue: mockRepos.reports,
        },
        {
          provide: getRepositoryToken(Estimate),
          useValue: mockRepos.estimates,
        },
        {
          provide: getRepositoryToken(Dossier),
          useValue: mockRepos.dossiers,
        },
        { provide: AuditLogsService, useValue: auditLogsService },
        { provide: ConfigService, useValue: configService },
        {
          provide: CustomerAccessPolicyService,
          useValue: new CustomerAccessPolicyService(),
        },
        {
          provide: DossierAccessPolicyService,
          useValue: new DossierAccessPolicyService(repoFactory() as any),
        },
        {
          provide: TaskAccessPolicyService,
          useValue: new TaskAccessPolicyService(),
        },
      ],
    }).compile();

    service = module.get<TrashService>(TrashService);
  });

  it('excludes elevated CEO_ADMIN/SUPER_ADMIN users when CEO_ADMIN lists deleted users, and forwards actor to restoreDeletedUser', async () => {
    const qb = createMockQueryBuilder([
      {
        id: 'staff-1',
        organizationId: 'org-1',
        employeeCode: 'NV01',
        fullName: 'Staff One',
        email: 'staff@example.com',
        deletedAt: new Date(),
      },
    ]);
    mockRepos.users.createQueryBuilder.mockReturnValue(qb);

    await service.list(ceoUser, 'users', { page: 1, pageSize: 20 });

    const whereSql = qb.andWhere.mock.calls
      .map((c: any[]) => String(c[0]))
      .join('\n');
    expect(whereSql).toContain('NOT EXISTS');
    expect(whereSql).toContain('restrictedRoleCodes');

    await service.restore(ceoUser, 'users', 'staff-1');
    expect(usersService.restoreDeletedUser).toHaveBeenCalledWith(
      'org-1',
      'staff-1',
      ceoUser,
    );
  });

  it('forbids non-executive SALES user from viewing or restoring deleted users even if granted trash.users.*', async () => {
    await expect(
      service.list(salesUser, 'users', { page: 1, pageSize: 20 }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.restore(salesUser, 'users', 'staff-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects spoofed SUPER_ADMIN without isSystem=true when accessing organizations trash', async () => {
    await expect(
      service.list(spoofedSuperAdmin, 'organizations', {
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.restore(spoofedSuperAdmin, 'organizations', 'org-2'),
    ).rejects.toThrow(ForbiddenException);

    const qb = createMockQueryBuilder([]);
    mockRepos.organizations.createQueryBuilder.mockReturnValue(qb);
    await expect(
      service.list(superAdminUser, 'organizations', { page: 1, pageSize: 20 }),
    ).resolves.toMatchObject({ data: [] });
  });

  it('respects app.adminRoles from ConfigService instead of hardcoding CEO_ADMIN bypass', async () => {
    configService.get.mockReturnValue(['SUPER_ADMIN']);
    const ceoWithoutTrashPerms: CurrentUserPayload = {
      ...ceoUser,
      permissions: ['trash.access'],
    };

    await expect(
      service.list(ceoWithoutTrashPerms, 'customers', {
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it.each([
    ['customers', 'assignedSalesId'],
    ['contacts', 'customer'],
    ['suppliers', 'assignedSalesId'],
    ['tasks', 'assignedTo'],
    ['estimates', 'dossier'],
    ['documents', 'uploadedBy'],
    ['attachments', 'uploadedBy'],
    ['reports', 'createdBy'],
  ] as const)(
    'applies ownership/visibility scope in list and restore for non-admin SALES user on %s',
    async (entity, expectedSqlToken) => {
      const listQb = createMockQueryBuilder([]);
      mockRepos[entity].createQueryBuilder.mockReturnValueOnce(listQb);

      await service.list(salesUser, entity, { page: 1, pageSize: 20 });

      const listSql = listQb.andWhere.mock.calls
        .map((c: any[]) => String(c[0]))
        .join('\n');
      expect(listSql).toContain(expectedSqlToken);

      const outOfScopeRestoreQb = createMockQueryBuilder([]);
      mockRepos[entity].createQueryBuilder.mockReturnValueOnce(
        outOfScopeRestoreQb,
      );

      await expect(
        service.restore(salesUser, entity, 'other-sales-record'),
      ).rejects.toThrow(NotFoundException);
    },
  );

  it('casts estimate status enum to TEXT when searching estimates', async () => {
    const qb = createMockQueryBuilder([]);
    mockRepos.estimates.createQueryBuilder.mockReturnValueOnce(qb);

    await service.list(ceoUser, 'estimates', {
      page: 1,
      pageSize: 20,
      search: 'APPROVED',
    });

    const searchSql = qb.andWhere.mock.calls
      .map((c: any[]) => String(c[0]))
      .join('\n');
    expect(searchSql).toContain('CAST(item.status AS TEXT) ILIKE :search');
    expect(searchSql).not.toContain('(item.status ILIKE');
  });

  it('maps Postgres 23505 unique constraint errors to ConflictException on restore', async () => {
    mockRepos.customers.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([
        {
          id: 'cust-deleted-1',
          organizationId: 'org-1',
          code: 'KH-001',
          displayName: 'Khách Trùng',
          deletedAt: new Date(),
        },
      ]),
    );
    mockRepos.customers.restore.mockRejectedValueOnce({
      code: '23505',
      constraint: 'idx_customers_org_code_partial',
    });

    await expect(
      service.restore(ceoUser, 'customers', 'cust-deleted-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks restoring child contacts, documents, and attachments when their parent is soft-deleted and annotates list items', async () => {
    const deletedContact = {
      id: 'contact-1',
      organizationId: 'org-1',
      name: 'Nguyen Van A',
      deletedAt: new Date(),
      customer: {
        id: 'cust-parent-1',
        displayName: 'Satguru',
        deletedAt: new Date(),
      },
    };
    mockRepos.contacts.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([deletedContact]),
    );
    const contactList = await service.list(ceoUser, 'contacts', {
      page: 1,
      pageSize: 20,
    });
    expect(contactList.data[0].canRestore).toBe(false);
    expect(contactList.data[0].restoreBlockedReason).toContain('Khách hàng');
    expect(contactList.data[0].parentArchivedEntity).toBe('customers');

    mockRepos.contacts.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([deletedContact]),
    );
    await expect(
      service.restore(ceoUser, 'contacts', 'contact-1'),
    ).rejects.toThrow(BadRequestException);

    const deletedDoc = {
      id: 'doc-1',
      organizationId: 'org-1',
      originalName: 'hop-dong.pdf',
      mimeType: 'application/pdf',
      fileSize: 1024,
      deletedAt: new Date(),
      dossier: {
        id: 'dos-1',
        code: 'HS-01',
        displayCode: 'SKY-01',
        deletedAt: new Date(),
      },
    };
    mockRepos.documents.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([deletedDoc]),
    );
    const docList = await service.list(ceoUser, 'documents', {
      page: 1,
      pageSize: 20,
    });
    expect(docList.data[0].canRestore).toBe(false);
    expect(docList.data[0].relatedName).toBe('SKY-01');
    expect(docList.data[0].parentArchivedEntity).toBe('dossiers');

    mockRepos.documents.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([deletedDoc]),
    );
    await expect(
      service.restore(ceoUser, 'documents', 'doc-1'),
    ).rejects.toThrow(BadRequestException);

    const deletedAttachment = {
      id: 'att-1',
      organizationId: 'org-1',
      entityType: 'DOSSIER',
      entityId: 'dos-1',
      originalName: 've.pdf',
      deletedAt: new Date(),
    };
    mockRepos.attachments.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([deletedAttachment]),
    );
    mockRepos.dossiers.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([
        {
          id: 'dos-1',
          code: 'HS-01',
          displayCode: 'SKY-01',
          deletedAt: new Date(),
        },
      ]),
    );
    const attList = await service.list(ceoUser, 'attachments', {
      page: 1,
      pageSize: 20,
    });
    expect(attList.data[0].canRestore).toBe(false);
    expect(attList.data[0].relatedName).toBe('SKY-01');
    expect(attList.data[0].parentArchivedEntity).toBe('dossiers');

    mockRepos.attachments.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([deletedAttachment]),
    );
    mockRepos.dossiers.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([
        {
          id: 'dos-1',
          code: 'HS-01',
          displayCode: 'SKY-01',
          deletedAt: new Date(),
        },
      ]),
    );
    await expect(
      service.restore(ceoUser, 'attachments', 'att-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('records audit log after successfully restoring a soft-deleted record', async () => {
    mockRepos.suppliers.createQueryBuilder.mockReturnValueOnce(
      createMockQueryBuilder([
        {
          id: 'sup-1',
          organizationId: 'org-1',
          code: 'NCC-01',
          name: 'Vietravel',
          deletedAt: new Date(),
        },
      ]),
    );

    await expect(
      service.restore(ceoUser, 'suppliers', 'sup-1'),
    ).resolves.toEqual({ restored: true });

    expect(auditLogsService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        actorUserId: ceoUser.id,
        action: 'TRASH_RESTORED',
        entityType: 'supplier',
        entityId: 'sup-1',
      }),
    );
  });
});
