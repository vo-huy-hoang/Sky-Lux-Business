import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { hasAuthenticSuperAdmin } from '../../common/constants/system-roles';
import { hasPermission } from '../../common/utils/permission.util';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { Customer } from '../customers/entities/customer.entity';
import { CustomerContact } from '../customers/entities/customer-contact.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Department } from '../departments/entities/department.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { Task } from '../tasks/entities/task.entity';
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

export interface TrashItem {
  id: string;
  name: string;
  details?: string;
  relatedName?: string;
  deletedAt: Date;
  canRestore: boolean;
  restoreBlockedReason?: string;
}

const ENTITY_PERMISSION: Record<TrashEntityType, string> = {
  users: 'users',
  customers: 'customers',
  contacts: 'contacts',
  suppliers: 'suppliers',
  departments: 'departments',
  organizations: 'organizations',
  tasks: 'tasks',
  documents: 'documents',
  attachments: 'attachments',
  reports: 'reports',
  estimates: 'estimates',
};

@Injectable()
export class TrashService {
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
  ) {}

  private assertPermission(
    user: CurrentUserPayload,
    type: TrashEntityType,
    action: 'view' | 'restore',
  ): void {
    if (type === 'organizations' && !hasAuthenticSuperAdmin(user)) {
      throw new ForbiddenException(
        'Chỉ SUPER_ADMIN được quản lý doanh nghiệp đã xóa',
      );
    }

    const isTenantAdmin = user.roles?.includes('CEO_ADMIN');
    const isPlatformAdmin = hasAuthenticSuperAdmin(user);
    const permission = `trash.${ENTITY_PERMISSION[type]}.${action}`;
    if (
      !isTenantAdmin &&
      !isPlatformAdmin &&
      !hasPermission(user.permissions, permission)
    ) {
      throw new ForbiddenException(`Thiếu quyền ${permission}`);
    }
  }

  private assertType(type: string): asserts type is TrashEntityType {
    if (!TRASH_ENTITY_TYPES.includes(type as TrashEntityType)) {
      throw new BadRequestException('Nhóm dữ liệu thùng rác không hợp lệ');
    }
  }

  private queryFor(
    type: TrashEntityType,
    user: CurrentUserPayload,
  ): SelectQueryBuilder<any> {
    const isPlatformAdmin = hasAuthenticSuperAdmin(user);
    const scoped = (repo: Repository<any>, alias: string) => {
      const query = repo
        .createQueryBuilder(alias)
        .withDeleted()
        .where(`${alias}.deletedAt IS NOT NULL`);
      if (!isPlatformAdmin) {
        query.andWhere(`${alias}.organizationId = :organizationId`, {
          organizationId: user.organizationId,
        });
      }
      return query;
    };

    switch (type) {
      case 'users':
        return scoped(this.users, 'item').leftJoinAndSelect(
          'item.department',
          'department',
        );
      case 'customers':
        return scoped(this.customers, 'item');
      case 'contacts':
        return scoped(this.contacts, 'item').leftJoinAndSelect(
          'item.customer',
          'customer',
        );
      case 'suppliers':
        return scoped(this.suppliers, 'item');
      case 'departments':
        return scoped(this.departments, 'item');
      case 'organizations':
        return this.organizations
          .createQueryBuilder('item')
          .withDeleted()
          .where('item.deletedAt IS NOT NULL');
      case 'tasks':
        return scoped(this.tasks, 'item').leftJoinAndSelect(
          'item.assignee',
          'assignee',
        );
      case 'documents':
        return scoped(this.documents, 'item');
      case 'attachments':
        return scoped(this.attachments, 'item');
      case 'reports':
        return scoped(this.reports, 'item');
      case 'estimates':
        return scoped(this.estimates, 'item').leftJoinAndSelect(
          'item.dossier',
          'dossier',
        );
    }
  }

  private applySearch(
    query: SelectQueryBuilder<any>,
    type: TrashEntityType,
    search?: string,
  ): void {
    const value = search?.trim();
    if (!value) return;
    const pattern = `%${value}%`;
    const expressions: Record<TrashEntityType, string> = {
      users:
        'item.fullName ILIKE :search OR item.email ILIKE :search OR item.employeeCode ILIKE :search',
      customers:
        'item.displayName ILIKE :search OR item.code ILIKE :search OR item.email ILIKE :search',
      contacts:
        'item.name ILIKE :search OR item.email ILIKE :search OR customer.displayName ILIKE :search',
      suppliers:
        'item.name ILIKE :search OR item.code ILIKE :search OR item.contactName ILIKE :search',
      departments: 'item.name ILIKE :search OR item.code ILIKE :search',
      organizations:
        'item.name ILIKE :search OR item.code ILIKE :search OR item.slug ILIKE :search',
      tasks: 'item.title ILIKE :search OR item.description ILIKE :search',
      documents: 'item.originalName ILIKE :search',
      attachments:
        'item.originalName ILIKE :search OR item.entityType ILIKE :search',
      reports: 'item.name ILIKE :search OR item.reportType ILIKE :search',
      estimates:
        'item.status ILIKE :search OR dossier.code ILIKE :search OR dossier.displayCode ILIKE :search OR dossier.name ILIKE :search',
    };
    query.andWhere(`(${expressions[type]})`, { search: pattern });
  }

  private toItem(type: TrashEntityType, row: any): TrashItem {
    const base: TrashItem = {
      id: row.id,
      name: '',
      deletedAt: row.deletedAt,
      canRestore: true,
    };
    switch (type) {
      case 'users':
        return {
          ...base,
          name: row.fullName,
          details: `${row.employeeCode} · ${row.email}`,
        };
      case 'customers':
        return {
          ...base,
          name: row.displayName,
          details: `${row.code}${row.email ? ` · ${row.email}` : ''}`,
        };
      case 'contacts':
        return {
          ...base,
          name: row.name,
          details: [row.position, row.phone, row.email]
            .filter(Boolean)
            .join(' · '),
          relatedName: row.customer?.displayName,
        };
      case 'suppliers':
        return {
          ...base,
          name: row.name,
          details: `${row.code}${row.contactName ? ` · ${row.contactName}` : ''}`,
        };
      case 'departments':
        return { ...base, name: row.name, details: row.code };
      case 'organizations':
        return {
          ...base,
          name: row.name,
          details: `${row.code} · ${row.slug}`,
        };
      case 'tasks':
        return {
          ...base,
          name: row.title,
          details: `${row.status}${row.assignee?.fullName ? ` · ${row.assignee.fullName}` : ''}`,
        };
      case 'documents':
        return {
          ...base,
          name: row.originalName,
          details: `${row.mimeType} · ${row.fileSize} bytes`,
        };
      case 'attachments':
        return {
          ...base,
          name: row.originalName,
          details: `Đính kèm: ${row.entityType === 'TASK' ? 'công việc' : row.entityType.toLowerCase()}`,
        };
      case 'reports':
        return { ...base, name: row.name, details: row.reportType };
      case 'estimates': {
        const dossierName =
          row.dossier?.displayCode || row.dossier?.code || row.dossier?.name;
        const dossierDeleted = Boolean(row.dossier?.deletedAt);
        return {
          ...base,
          name: `Dự toán v${row.versionNo}`,
          details: row.status,
          relatedName: dossierName,
          canRestore: !dossierDeleted,
          restoreBlockedReason: dossierDeleted
            ? 'Hồ sơ tour đang ở thùng rác. Hãy khôi phục hồ sơ trước; dự toán sẽ được khôi phục cùng hồ sơ.'
            : undefined,
        };
      }
    }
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
    return {
      data: rows.map((row) => this.toItem(type, row)),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async restore(user: CurrentUserPayload, typeValue: string, id: string) {
    this.assertType(typeValue);
    const type = typeValue;
    this.assertPermission(user, type, 'restore');

    const repoByType: Record<TrashEntityType, Repository<any>> = {
      users: this.users,
      customers: this.customers,
      contacts: this.contacts,
      suppliers: this.suppliers,
      departments: this.departments,
      organizations: this.organizations,
      tasks: this.tasks,
      documents: this.documents,
      attachments: this.attachments,
      reports: this.reports,
      estimates: this.estimates,
    };
    const repository = repoByType[type];

    const qb = repository
      .createQueryBuilder('item')
      .withDeleted()
      .where('item.id = :id', { id });
    const isPlatformAdmin = hasAuthenticSuperAdmin(user);
    if (type !== 'organizations' && !isPlatformAdmin) {
      qb.andWhere('item.organizationId = :organizationId', {
        organizationId: user.organizationId,
      });
    }
    if (type === 'estimates') qb.leftJoinAndSelect('item.dossier', 'dossier');
    const item = await qb.getOne();
    if (!item?.deletedAt)
      throw new NotFoundException('Không tìm thấy dữ liệu đã xóa');
    const itemOrganizationId = item.organizationId as string;

    if (type === 'users') {
      return this.usersService.restoreDeletedUser(itemOrganizationId, id);
    }
    if (type === 'tasks') {
      return this.tasksService.restoreDeletedTask(
        { ...user, organizationId: itemOrganizationId },
        id,
      );
    }

    if (type === 'estimates' && item.dossier?.deletedAt) {
      throw new BadRequestException(
        'Hồ sơ tour đang bị xóa. Hãy khôi phục hồ sơ trước để khôi phục dự toán cùng hồ sơ.',
      );
    }

    await repository.restore(
      type === 'organizations'
        ? { id }
        : { id, organizationId: itemOrganizationId },
    );
    return { restored: true };
  }
}
