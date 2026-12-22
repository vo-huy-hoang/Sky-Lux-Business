import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import {
  hasAuthenticSuperAdmin,
  hasConfiguredTenantAdmin,
} from '../../common/constants/system-roles';
import { hasPermission } from '../../common/utils/permission.util';
import { AuditAction } from '../audit-logs/audit-event.constants';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { CustomerAccessPolicyService } from '../customers/customer-access-policy.service';
import { Customer } from '../customers/entities/customer.entity';
import { CustomerContact } from '../customers/entities/customer-contact.entity';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Department } from '../departments/entities/department.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { Task } from '../tasks/entities/task.entity';
import { TaskAccessPolicyService } from '../tasks/task-access-policy.service';
import { TasksService } from '../tasks/tasks.service';
import { Document } from '../documents/entities/document.entity';
import { Attachment } from '../attachments/entities/attachment.entity';
import { SavedReport } from '../reports/entities/report.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { QueryTrashDto } from './dto/query-trash.dto';

export const TRASH_ENTITY_TYPES = [
  'users',
  'customers',
  'contacts',
  'suppliers',
  'departments',
  'organizations',
  'tasks',
  'documents',
  'attachments',
  'reports',
  'estimates',
] as const;

export type TrashEntityType = (typeof TRASH_ENTITY_TYPES)[number];
export type TrashParentEntityType = 'dossiers' | TrashEntityType;

export interface TrashItem {
  id: string;
  name: string;
  details?: string;
  relatedName?: string;
  deletedAt: Date;
  canRestore: boolean;
  restoreBlockedReason?: string;
  parentArchivedEntity?: TrashParentEntityType;
}

interface ResolvedParentState {
  name?: string;
  blockedReason?: string;
  parentArchivedEntity?: TrashParentEntityType;
}

interface TrashBlockedState {
  reason: string;
  parentArchivedEntity: TrashParentEntityType;
}

interface TrashPresentation {
  name: string;
  details?: string;
  relatedName?: string;
}

type TrashEntityRow = ObjectLiteral;

interface TrashEntityAdapter {
  repository: Repository<ObjectLiteral>;
  permissionKey: string;
  auditEntityType: string;
  searchExpression: string;
  tenantScoped?: boolean;
  joinRelations?: (qb: SelectQueryBuilder<ObjectLiteral>) => void;
  applyScope: (
    qb: SelectQueryBuilder<ObjectLiteral>,
    user: CurrentUserPayload,
    isTenantExec: boolean,
  ) => void;
  getBlockedState?: (
    row: TrashEntityRow,
    parentState?: ResolvedParentState,
  ) => TrashBlockedState | undefined;
  formatItem: (
    row: TrashEntityRow,
    parentState?: ResolvedParentState,
  ) => TrashPresentation;
  restoreCustom?: (
    user: CurrentUserPayload,
    id: string,
    itemOrganizationId: string,
  ) => Promise<{ restored: boolean }>;
}

@Injectable()
export class TrashService {
  private readonly registry: Record<TrashEntityType, TrashEntityAdapter>;

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly usersService: UsersService,
    @InjectRepository(Customer)
    private readonly customers: Repository<Customer>,
    @InjectRepository(CustomerContact)
    private readonly contacts: Repository<CustomerContact>,
    @InjectRepository(Supplier)
    private readonly suppliers: Repository<Supplier>,
    @InjectRepository(Department)
    private readonly departments: Repository<Department>,
    @InjectRepository(Organization)
    private readonly organizations: Repository<Organization>,
    @InjectRepository(Task)
    private readonly tasks: Repository<Task>,
    private readonly tasksService: TasksService,
    @InjectRepository(Document)
    private readonly documents: Repository<Document>,
    @InjectRepository(Attachment)
    private readonly attachments: Repository<Attachment>,
    @InjectRepository(SavedReport)
    private readonly reports: Repository<SavedReport>,
    @InjectRepository(Estimate)
    private readonly estimates: Repository<Estimate>,
    @Optional()
    @InjectRepository(Dossier)
    private readonly dossiers?: Repository<Dossier>,
    @Optional()
    private readonly auditLogsService?: AuditLogsService,
    @Optional()
    private readonly configService?: ConfigService,
    @Optional()
    private readonly customerAccessPolicy?: CustomerAccessPolicyService,
    @Optional()
    private readonly dossierAccessPolicy?: DossierAccessPolicyService,
    @Optional()
    private readonly taskAccessPolicy?: TaskAccessPolicyService,
  ) {
    this.registry = this.buildRegistry();
  }

  private isPlatformAdmin(user: CurrentUserPayload): boolean {
    return hasAuthenticSuperAdmin(user);
  }

  private getAdminRoles(): string[] {
    return (
      this.configService?.get<string[]>('app.adminRoles') || [
        'SUPER_ADMIN',
        'CEO_ADMIN',
      ]
    );
  }

  private isTenantAdmin(user: CurrentUserPayload): boolean {
    return hasConfiguredTenantAdmin(user, this.getAdminRoles());
  }

  private hasCustomerViewAll(user: CurrentUserPayload): boolean {
    if (this.customerAccessPolicy) {
      return this.customerAccessPolicy.hasViewAllCustomers(user);
    }
    const roles = user.roles || [];
    const permissions = user.permissions || [];
    return (
      roles.some((r) =>
        ['SUPER_ADMIN', 'CEO_ADMIN', 'DIRECTOR', 'ADMIN', 'OPERATOR'].includes(
          r,
        ),
      ) ||
      permissions.includes('*') ||
      permissions.includes('customer.manage.all') ||
      permissions.includes('customer.view.all')
    );
  }

  private isSupplierManager(user: CurrentUserPayload): boolean {
    const permissions = user.permissions || [];
    const roles = user.roles || [];
    return Boolean(
      roles.some((r) =>
        ['SUPER_ADMIN', 'CEO_ADMIN', 'DIRECTOR', 'ADMIN', 'OPERATOR'].includes(
          r,
        ),
      ) ||
      hasPermission(permissions, '*') ||
      hasPermission(permissions, 'supplier.manage.all') ||
      hasPermission(permissions, 'dossier.manage.all') ||
      (hasPermission(permissions, 'kpi.manage') &&
        (hasPermission(permissions, 'kpi.view.all') ||
          hasPermission(permissions, 'kpi.view.team'))),
    );
  }

  private hasDossierViewAll(user: CurrentUserPayload): boolean {
    if (this.dossierAccessPolicy) {
      return this.dossierAccessPolicy.hasViewAllAccess(user);
    }
    const roles = user.roles || [];
    const permissions = user.permissions || [];
    return (
      roles.some((r) =>
        ['SUPER_ADMIN', 'CEO_ADMIN', 'DIRECTOR', 'ADMIN'].includes(r),
      ) ||
      permissions.includes('*') ||
      permissions.includes('dossier.manage.all') ||
      permissions.includes('dossier.view.all')
    );
  }

  private applyCustomerAssignmentScope(
    qb: SelectQueryBuilder<ObjectLiteral>,
    customerAlias: string,
    user: CurrentUserPayload,
    isTenantExec: boolean,
  ): void {
    if (isTenantExec || this.hasCustomerViewAll(user)) return;
    qb.andWhere(
      `(${customerAlias}.assignedSalesId = :trashUserId OR EXISTS (
        SELECT 1
        FROM dossiers d
        WHERE d.customer_id = ${customerAlias}.id
          AND d.organization_id = :trashOrgId
          AND d.deleted_at IS NULL
          AND (d.sales_user_id = :trashUserId OR d.created_by = :trashUserId)
      ))`,
      { trashUserId: user.id, trashOrgId: user.organizationId },
    );
  }

  private applyDossierOwnershipScope(
    qb: SelectQueryBuilder<ObjectLiteral>,
    dossierAlias: string,
    user: CurrentUserPayload,
    isTenantExec: boolean,
    teamJoinPrefix: string,
    extraOwnerClauses: string[] = [],
    extraBypassPermissions: string[] = [],
  ): void {
    const permissions = user.permissions || [];
    const bypass =
      isTenantExec ||
      this.hasDossierViewAll(user) ||
      extraBypassPermissions.some((perm) => hasPermission(permissions, perm));
    if (bypass) return;

    const clauses = [
      ...extraOwnerClauses,
      `${dossierAlias}.salesUserId = :trashUserId`,
      `${dossierAlias}.operatorUserId = :trashUserId`,
      `${dossierAlias}.createdBy = :trashUserId`,
    ];
    const params: Record<string, string> = { trashUserId: user.id };
    if (hasPermission(permissions, 'dossier.view.team') && user.departmentId) {
      const salesAlias = `${teamJoinPrefix}Sales`;
      const opAlias = `${teamJoinPrefix}Op`;
      qb.leftJoin(
        `${dossierAlias}.salesUser`,
        salesAlias,
        `${salesAlias}.organizationId = ${dossierAlias}.organizationId`,
      ).leftJoin(
        `${dossierAlias}.operatorUser`,
        opAlias,
        `${opAlias}.organizationId = ${dossierAlias}.organizationId`,
      );
      clauses.push(
        `${salesAlias}.departmentId = :trashDepartmentId`,
        `${opAlias}.departmentId = :trashDepartmentId`,
      );
      params.trashDepartmentId = user.departmentId;
    }
    qb.andWhere(`(${clauses.join(' OR ')})`, params);
  }

  private buildRegistry(): Record<TrashEntityType, TrashEntityAdapter> {
    return {
      users: {
        repository: this.users,
        permissionKey: 'users',
        auditEntityType: 'user',
        searchExpression:
          'item.fullName ILIKE :search OR item.email ILIKE :search OR item.employeeCode ILIKE :search',
        applyScope: (qb, _user, isTenantExec) => {
          if (!isTenantExec) {
            qb.andWhere('1 = 0');
            return;
          }
          qb.andWhere(
            `NOT EXISTS (
              SELECT 1
              FROM user_roles elevated_user_role
              INNER JOIN roles elevated_role ON elevated_role.id = elevated_user_role.role_id
              WHERE elevated_user_role.user_id = "item"."id"
                AND elevated_role.code IN (:...restrictedRoleCodes)
            )`,
            { restrictedRoleCodes: ['CEO_ADMIN', 'SUPER_ADMIN'] },
          );
        },
        formatItem: (row) => ({
          name: row.fullName,
          details: `${row.employeeCode} · ${row.email}`,
        }),
        restoreCustom: (user, id, itemOrganizationId) =>
          this.usersService.restoreDeletedUser(itemOrganizationId, id, user),
      },
      customers: {
        repository: this.customers,
        permissionKey: 'customers',
        auditEntityType: 'customer',
        searchExpression:
          'item.displayName ILIKE :search OR item.code ILIKE :search OR item.email ILIKE :search',
        applyScope: (qb, user, isTenantExec) =>
          this.applyCustomerAssignmentScope(qb, 'item', user, isTenantExec),
        formatItem: (row) => ({
          name: row.displayName,
          details: `${row.code}${row.email ? ` · ${row.email}` : ''}`,
        }),
      },
      contacts: {
        repository: this.contacts,
        permissionKey: 'contacts',
        auditEntityType: 'customer_contact',
        searchExpression:
          'item.name ILIKE :search OR item.email ILIKE :search OR customer.displayName ILIKE :search',
        joinRelations: (qb) => {
          qb.leftJoinAndSelect('item.customer', 'customer');
        },
        applyScope: (qb, user, isTenantExec) =>
          this.applyCustomerAssignmentScope(qb, 'customer', user, isTenantExec),
        getBlockedState: (row) =>
          row.customer?.deletedAt
            ? {
                reason:
                  'Khách hàng sở hữu liên hệ này đang ở thùng rác. Hãy khôi phục khách hàng trước.',
                parentArchivedEntity: 'customers',
              }
            : undefined,
        formatItem: (row) => ({
          name: row.name,
          details: [row.position, row.phone, row.email]
            .filter(Boolean)
            .join(' · '),
          relatedName: row.customer?.displayName,
        }),
      },
      suppliers: {
        repository: this.suppliers,
        permissionKey: 'suppliers',
        auditEntityType: 'supplier',
        searchExpression:
          'item.name ILIKE :search OR item.code ILIKE :search OR item.contactName ILIKE :search',
        applyScope: (qb, user, isTenantExec) => {
          if (!isTenantExec && !this.isSupplierManager(user)) {
            qb.andWhere('item.assignedSalesId = :trashUserId', {
              trashUserId: user.id,
            });
          }
        },
        formatItem: (row) => ({
          name: row.name,
          details: `${row.code}${row.contactName ? ` · ${row.contactName}` : ''}`,
        }),
      },
      departments: {
        repository: this.departments,
        permissionKey: 'departments',
        auditEntityType: 'department',
        searchExpression: 'item.name ILIKE :search OR item.code ILIKE :search',
        applyScope: (qb, user, isTenantExec) => {
          if (
            !isTenantExec &&
            !hasPermission(user.permissions || [], 'department.manage')
          ) {
            qb.andWhere('1 = 0');
          }
        },
        formatItem: (row) => ({
          name: row.name,
          details: row.code,
        }),
      },
      organizations: {
        repository: this.organizations,
        permissionKey: 'organizations',
        auditEntityType: 'organization',
        tenantScoped: false,
        searchExpression:
          'item.name ILIKE :search OR item.code ILIKE :search OR item.slug ILIKE :search',
        applyScope: (qb) => {
          qb.andWhere('1 = 0');
        },
        formatItem: (row) => ({
          name: row.name,
          details: `${row.code} · ${row.slug}`,
        }),
      },
      tasks: {
        repository: this.tasks,
        permissionKey: 'tasks',
        auditEntityType: 'task',
        searchExpression:
          'item.title ILIKE :search OR item.description ILIKE :search',
        joinRelations: (qb) => {
          qb.leftJoinAndSelect('item.assignee', 'assignee');
        },
        applyScope: (qb, user, isTenantExec) => {
          const permissions = user.permissions || [];
          const isTaskAdmin =
            isTenantExec ||
            this.taskAccessPolicy?.isAdmin(user) ||
            hasPermission(permissions, 'task.view.all') ||
            hasPermission(permissions, 'task.manage.all');
          if (isTaskAdmin) return;

          const clauses = [
            'item.assignedTo = :trashUserId',
            'item.createdBy = :trashUserId',
          ];
          const params: Record<string, string> = { trashUserId: user.id };
          const canViewTeam =
            hasPermission(permissions, 'task.view.team') ||
            hasPermission(permissions, 'dossier.view.team');
          if (canViewTeam && user.departmentId) {
            qb.leftJoin(
              'item.creator',
              'trashTaskCreator',
              'trashTaskCreator.organizationId = item.organizationId',
            );
            clauses.push(
              'assignee.departmentId = :trashDepartmentId',
              'trashTaskCreator.departmentId = :trashDepartmentId',
            );
            params.trashDepartmentId = user.departmentId;
          }
          qb.andWhere(`(${clauses.join(' OR ')})`, params);
        },
        formatItem: (row) => ({
          name: row.title,
          details: `${row.status}${row.assignee?.fullName ? ` · ${row.assignee.fullName}` : ''}`,
        }),
        restoreCustom: (user, id, itemOrganizationId) =>
          this.tasksService.restoreDeletedTask(
            { ...user, organizationId: itemOrganizationId },
            id,
          ),
      },
      documents: {
        repository: this.documents,
        permissionKey: 'documents',
        auditEntityType: 'document',
        searchExpression: 'item.originalName ILIKE :search',
        joinRelations: (qb) => {
          qb.leftJoinAndSelect(
            'item.dossier',
            'docDossier',
            'docDossier.organizationId = item.organizationId',
          ).leftJoinAndSelect(
            'item.estimate',
            'docEstimate',
            'docEstimate.organizationId = item.organizationId',
          );
        },
        applyScope: (qb, user, isTenantExec) =>
          this.applyDossierOwnershipScope(
            qb,
            'docDossier',
            user,
            isTenantExec,
            'trashDoc',
            ['item.uploadedBy = :trashUserId'],
            ['document.manage.all'],
          ),
        getBlockedState: (row) => {
          if (row.dossier?.deletedAt) {
            return {
              reason:
                'Hồ sơ tour chứa tài liệu này đang ở thùng rác. Hãy khôi phục hồ sơ trước.',
              parentArchivedEntity: 'dossiers',
            };
          }
          if (row.estimate?.deletedAt) {
            return {
              reason:
                'Dự toán chứa tài liệu này đang ở thùng rác. Hãy khôi phục dự toán trước.',
              parentArchivedEntity: 'estimates',
            };
          }
          return undefined;
        },
        formatItem: (row) => ({
          name: row.originalName,
          details: `${row.mimeType} · ${row.fileSize} bytes`,
          relatedName:
            row.dossier?.displayCode ||
            row.dossier?.code ||
            row.dossier?.name ||
            (row.estimate ? `Dự toán v${row.estimate.versionNo}` : undefined),
        }),
      },
      attachments: {
        repository: this.attachments,
        permissionKey: 'attachments',
        auditEntityType: 'attachment',
        searchExpression:
          'item.originalName ILIKE :search OR item.entityType ILIKE :search',
        applyScope: (qb, user, isTenantExec) => {
          const permissions = user.permissions || [];
          if (
            isTenantExec ||
            this.hasDossierViewAll(user) ||
            hasPermission(permissions, 'task.view.all') ||
            hasPermission(permissions, 'task.manage.all')
          ) {
            return;
          }
          qb.andWhere(
            `(item.uploadedBy = :trashUserId OR (
              item.entityType = 'DOSSIER' AND EXISTS (
                SELECT 1 FROM dossiers ad
                WHERE ad.id::text = item.entity_id
                  AND ad.organization_id = :trashOrgId
                  AND (ad.sales_user_id = :trashUserId OR ad.operator_user_id = :trashUserId OR ad.created_by = :trashUserId)
              )
            ) OR (
              item.entityType = 'TASK' AND EXISTS (
                SELECT 1 FROM tasks atask
                WHERE atask.id::text = item.entity_id
                  AND atask.organization_id = :trashOrgId
                  AND (atask.assigned_to = :trashUserId OR atask.created_by = :trashUserId)
              )
            ))`,
            { trashUserId: user.id, trashOrgId: user.organizationId },
          );
        },
        getBlockedState: (_row, parentState) =>
          parentState?.blockedReason
            ? {
                reason: parentState.blockedReason,
                parentArchivedEntity:
                  parentState.parentArchivedEntity || 'dossiers',
              }
            : undefined,
        formatItem: (row, parentState) => ({
          name: row.originalName,
          details: `Đính kèm: ${row.entityType === 'TASK' ? 'công việc' : row.entityType.toLowerCase()}`,
          relatedName: parentState?.name,
        }),
      },
      reports: {
        repository: this.reports,
        permissionKey: 'reports',
        auditEntityType: 'report',
        searchExpression:
          'item.name ILIKE :search OR item.reportType ILIKE :search',
        applyScope: (qb, user, isTenantExec) => {
          const permissions = user.permissions || [];
          if (isTenantExec || hasPermission(permissions, 'report.view.all')) {
            return;
          }
          if (
            hasPermission(permissions, 'report.view.team') &&
            user.departmentId
          ) {
            qb.andWhere(
              `(item.createdBy = :trashUserId OR EXISTS (
                SELECT 1 FROM users ru
                WHERE ru.id = item.created_by
                  AND ru.organization_id = :trashOrgId
                  AND ru.department_id = :trashDepartmentId
              ))`,
              {
                trashUserId: user.id,
                trashOrgId: user.organizationId,
                trashDepartmentId: user.departmentId,
              },
            );
            return;
          }
          qb.andWhere('item.createdBy = :trashUserId', {
            trashUserId: user.id,
          });
        },
        formatItem: (row) => ({
          name: row.name,
          details: row.reportType,
        }),
      },
      estimates: {
        repository: this.estimates,
        permissionKey: 'estimates',
        auditEntityType: 'estimate',
        searchExpression:
          'CAST(item.status AS TEXT) ILIKE :search OR dossier.code ILIKE :search OR dossier.displayCode ILIKE :search OR dossier.name ILIKE :search',
        joinRelations: (qb) => {
          qb.leftJoinAndSelect('item.dossier', 'dossier');
        },
        applyScope: (qb, user, isTenantExec) =>
          this.applyDossierOwnershipScope(
            qb,
            'dossier',
            user,
            isTenantExec,
            'trashEst',
          ),
        getBlockedState: (row) =>
          row.dossier?.deletedAt
            ? {
                reason:
                  'Hồ sơ tour đang ở thùng rác. Hãy khôi phục hồ sơ trước; dự toán sẽ được khôi phục cùng hồ sơ.',
                parentArchivedEntity: 'dossiers',
              }
            : undefined,
        formatItem: (row) => ({
          name: `Dự toán v${row.versionNo}`,
          details: row.status,
          relatedName:
            row.dossier?.displayCode || row.dossier?.code || row.dossier?.name,
        }),
      },
    };
  }

  private assertType(type: string): asserts type is TrashEntityType {
    if (!TRASH_ENTITY_TYPES.includes(type as TrashEntityType)) {
      throw new BadRequestException('Nhóm dữ liệu thùng rác không hợp lệ');
    }
  }

  private assertPermission(
    user: CurrentUserPayload,
    type: TrashEntityType,
    action: 'view' | 'restore',
  ): void {
    const isPlatform = this.isPlatformAdmin(user);
    if (type === 'organizations' && !isPlatform) {
      throw new ForbiddenException(
        'Chỉ SUPER_ADMIN được quản lý doanh nghiệp đã xóa',
      );
    }

    const isTenantExec = this.isTenantAdmin(user);
    if (type === 'users' && !isPlatform && !isTenantExec) {
      throw new ForbiddenException(
        'Chỉ Ban Giám đốc được xem hoặc khôi phục tài khoản người dùng',
      );
    }

    const permission = `trash.${this.registry[type].permissionKey}.${action}`;
    if (
      !isTenantExec &&
      !isPlatform &&
      !hasPermission(user.permissions, permission)
    ) {
      throw new ForbiddenException(`Thiếu quyền ${permission}`);
    }
  }

  private queryFor(
    type: TrashEntityType,
    user: CurrentUserPayload,
  ): SelectQueryBuilder<ObjectLiteral> {
    const adapter = this.registry[type];
    const isPlatformAdmin = this.isPlatformAdmin(user);
    const qb = adapter.repository
      .createQueryBuilder('item')
      .withDeleted()
      .where('item.deletedAt IS NOT NULL');

    if (adapter.tenantScoped !== false && !isPlatformAdmin) {
      qb.andWhere('item.organizationId = :organizationId', {
        organizationId: user.organizationId,
      });
    }

    adapter.joinRelations?.(qb);
    if (!isPlatformAdmin) {
      adapter.applyScope(qb, user, this.isTenantAdmin(user));
    }
    return qb;
  }

  private applySearch(
    query: SelectQueryBuilder<ObjectLiteral>,
    type: TrashEntityType,
    search?: string,
  ): void {
    const value = search?.trim();
    if (!value) return;
    query.andWhere(`(${this.registry[type].searchExpression})`, {
      search: `%${value}%`,
    });
  }

  private async resolveAttachmentParents(
    rows: Attachment[],
    organizationId?: string,
  ): Promise<Map<string, ResolvedParentState>> {
    const result = new Map<string, ResolvedParentState>();
    if (!rows.length) return result;

    const collectIds = (entityType: string) =>
      Array.from(
        new Set(
          rows
            .filter((r) => r.entityType === entityType && r.entityId)
            .map((r) => r.entityId),
        ),
      );

    const dossierIds = collectIds('DOSSIER');
    const taskIds = collectIds('TASK');

    if (
      dossierIds.length > 0 &&
      this.dossiers &&
      typeof this.dossiers.createQueryBuilder === 'function'
    ) {
      const dossierQb = this.dossiers
        .createQueryBuilder('d')
        .withDeleted()
        .where('d.id IN (:...ids)', { ids: dossierIds });
      if (organizationId) {
        dossierQb.andWhere('d.organizationId = :organizationId', {
          organizationId,
        });
      }
      const parentDossiers = await dossierQb.getMany();
      for (const d of parentDossiers || []) {
        result.set(`DOSSIER:${d.id}`, {
          name: d.displayCode || d.code || d.name,
          parentArchivedEntity: 'dossiers',
          blockedReason: d.deletedAt
            ? 'Hồ sơ tour đang ở thùng rác. Hãy khôi phục hồ sơ trước khi khôi phục tệp đính kèm.'
            : undefined,
        });
      }
    }

    if (
      taskIds.length > 0 &&
      typeof this.tasks.createQueryBuilder === 'function'
    ) {
      const taskQb = this.tasks
        .createQueryBuilder('t')
        .withDeleted()
        .where('t.id IN (:...ids)', { ids: taskIds });
      if (organizationId) {
        taskQb.andWhere('t.organizationId = :organizationId', {
          organizationId,
        });
      }
      const parentTasks = await taskQb.getMany();
      for (const t of parentTasks || []) {
        result.set(`TASK:${t.id}`, {
          name: t.title,
          parentArchivedEntity: 'tasks',
          blockedReason: t.deletedAt
            ? 'Công việc đang ở thùng rác. Hãy khôi phục công việc trước khi khôi phục tệp đính kèm.'
            : undefined,
        });
      }
    }

    return result;
  }

  private handleRestoreUniqueError(
    error: unknown,
    type: TrashEntityType,
    item: TrashEntityRow,
  ): never {
    const pgError = error as {
      code?: string;
      detail?: string;
      constraint?: string;
      message?: string;
    };
    if (pgError?.code === '23505') {
      const detail =
        `${pgError?.detail || ''} ${pgError?.constraint || ''} ${pgError?.message || ''}`.toLowerCase();
      if (detail.includes('slug')) {
        throw new ConflictException(
          `Đường dẫn (slug) "${String(item?.slug || '')}" đang được sử dụng bởi bản ghi khác`,
        );
      }
      if (detail.includes('code')) {
        throw new ConflictException(
          `Mã "${String(item?.code || '')}" đang được sử dụng bởi một bản ghi đang hoạt động khác`,
        );
      }
      throw new ConflictException(
        `Không thể khôi phục mục ${type} do dữ liệu định danh đang trùng với bản ghi hoạt động`,
      );
    }
    throw error;
  }

  private toItem(
    type: TrashEntityType,
    row: TrashEntityRow,
    attachmentParent?: ResolvedParentState,
  ): TrashItem {
    const adapter = this.registry[type];
    const blocked = adapter.getBlockedState?.(row, attachmentParent);
    const presented = adapter.formatItem(row, attachmentParent);
    return {
      id: String(row.id),
      name: presented.name,
      ...(presented.details ? { details: presented.details } : {}),
      ...(presented.relatedName ? { relatedName: presented.relatedName } : {}),
      deletedAt: row.deletedAt as Date,
      canRestore: !blocked,
      ...(blocked
        ? {
            restoreBlockedReason: blocked.reason,
            parentArchivedEntity: blocked.parentArchivedEntity,
          }
        : {}),
    };
  }

  async list(
    user: CurrentUserPayload,
    typeValue: string,
    query: QueryTrashDto,
  ) {
    this.assertType(typeValue);
    const type = typeValue;
    this.assertPermission(user, type, 'view');

    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
    const qb = this.queryFor(type, user);
    this.applySearch(qb, type, query.search);
    qb.orderBy('item.deletedAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [rows, total] = await qb.getManyAndCount();
    const attachmentParents =
      type === 'attachments'
        ? await this.resolveAttachmentParents(
            rows as Attachment[],
            this.isPlatformAdmin(user) ? undefined : user.organizationId,
          )
        : undefined;

    return {
      data: rows.map((row) =>
        this.toItem(
          type,
          row,
          attachmentParents?.get(
            `${String(row.entityType)}:${String(row.entityId)}`,
          ),
        ),
      ),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async restore(user: CurrentUserPayload, typeValue: string, id: string) {
    this.assertType(typeValue);
    const type = typeValue;
    this.assertPermission(user, type, 'restore');

    const adapter = this.registry[type];
    const qb = this.queryFor(type, user).andWhere('item.id = :id', { id });
    const item = await qb.getOne();
    if (!item?.deletedAt) {
      throw new NotFoundException('Không tìm thấy dữ liệu đã xóa');
    }
    const itemOrganizationId =
      (item.organizationId as string) || user.organizationId || id;

    let result: { restored: boolean };
    if (adapter.restoreCustom) {
      result = await adapter.restoreCustom(user, id, itemOrganizationId);
    } else {
      const attachmentParents =
        type === 'attachments'
          ? await this.resolveAttachmentParents(
              [item as Attachment],
              itemOrganizationId,
            )
          : undefined;
      const blocked = adapter.getBlockedState?.(
        item,
        attachmentParents?.get(
          `${String(item.entityType)}:${String(item.entityId)}`,
        ),
      );
      if (blocked) {
        throw new BadRequestException(blocked.reason);
      }

      try {
        await adapter.repository.restore(
          type === 'organizations'
            ? { id }
            : { id, organizationId: itemOrganizationId },
        );
      } catch (error: unknown) {
        this.handleRestoreUniqueError(error, type, item);
      }
      result = { restored: true };
    }

    await this.auditLogsService?.record({
      organizationId: itemOrganizationId,
      actorUserId: user.id,
      action: AuditAction.TRASH_RESTORED,
      entityType: adapter.auditEntityType,
      entityId: id,
      afterData: {
        restored: true,
        trashType: type,
      },
    });

    return result;
  }

  async restoreAll(
    user: CurrentUserPayload,
    typeValue: string,
    search?: string,
  ) {
    this.assertType(typeValue);
    const type = typeValue;
    this.assertPermission(user, type, 'restore');

    const query = this.queryFor(type, user).select('item.id', 'id');
    this.applySearch(query, type, search);
    const rows = await query.getRawMany<{ id: string }>();
    const ids = Array.from(new Set(rows.map((row) => row.id)));
    const failures: Array<{ id: string; message: string }> = [];
    let restored = 0;

    for (const id of ids) {
      try {
        await this.restore(user, type, id);
        restored += 1;
      } catch (error: unknown) {
        if (failures.length < 10) {
          failures.push({
            id,
            message:
              error instanceof Error
                ? error.message
                : 'Không thể khôi phục dữ liệu này',
          });
        }
      }
    }

    return {
      total: ids.length,
      restored,
      failed: ids.length - restored,
      failures,
      omittedFailureDetails: Math.max(
        0,
        ids.length - restored - failures.length,
      ),
    };
  }
}
