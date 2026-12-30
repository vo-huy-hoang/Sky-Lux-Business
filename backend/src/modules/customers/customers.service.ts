import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, FindOptionsRelations, Repository } from 'typeorm';
import { Customer } from './entities/customer.entity';
import { CustomerContact } from './entities/customer-contact.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { User } from '../users/entities/user.entity';
import { QueryCustomerDto } from './dto/query-customer.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CreateContactDto } from './dto/create-contact.dto';
import { UpdateContactDto } from './dto/update-contact.dto';
import { QueryDossierDto } from '../dossiers/dto/query-dossier.dto';
import { PaginatedResponse } from '../../common/interfaces/api-response.interface';
import { toPublicUser } from '../../common/utils/public-user';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { CustomerAccessPolicyService } from './customer-access-policy.service';
import {
  CORPORATE_CUSTOMER_TYPES,
  resolveCustomerTypesForGroup,
} from './customer-classification';
import { CustomerType } from '../../common/enums';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DisplayCodeService } from '../audit-logs/display-code.service';
import { UpdateDisplayCodeDto } from '../../common/dto/update-display-code.dto';
import {
  assertImmutableSystemCodeUnchanged,
  buildInitialDisplayCode,
  normalizeDisplayCodeReason,
  rethrowIfDisplayCodeUniqueViolation,
  validateDisplayCodeFormat,
} from '../../common/utils/display-code.util';
import {
  isValidCustomerEmail,
  isValidCustomerPhone,
  normalizeCustomerEmail,
  normalizeCustomerPhone,
} from '../imports/customer-contact-policy';
import {
  AuditAction,
  AuditEntityType,
} from '../audit-logs/audit-event.constants';
import {
  createTenantScopedRepository,
  TenantScopedRepositoryType,
} from '../../common/tenant';

export interface CustomerSummaryMetrics {
  total: number;
  active: number;
  business: number;
  individual: number;
}

type CustomerListItem = Customer & {
  dossierCount: number;
  recentlyPurgedDossiers?: {
    count: number;
    latestCode: string;
    latestDeletedAt: string;
  };
};

export type PaginatedCustomersResult = PaginatedResponse<CustomerListItem> & {
  meta: PaginatedResponse['meta'] & {
    summary?: CustomerSummaryMetrics;
  };
};

@Injectable()
export class CustomersService {
  private readonly customerRepository: TenantScopedRepositoryType<Customer>;
  private readonly contactRepository: TenantScopedRepositoryType<CustomerContact>;
  private readonly dossierRepository: TenantScopedRepositoryType<Dossier>;

  constructor(
    @InjectRepository(Customer)
    customerRepository: Repository<Customer>,
    @InjectRepository(CustomerContact)
    contactRepository: Repository<CustomerContact>,
    @InjectRepository(Dossier)
    dossierRepository: Repository<Dossier>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly auditLogsService: AuditLogsService,
    private readonly financialReadModel: FinancialReadModelService,
    @Optional()
    private readonly dossierAccessPolicy?: DossierAccessPolicyService,
    @Optional()
    private readonly customerAccessPolicy?: CustomerAccessPolicyService,
    @Optional()
    private readonly dataSource?: DataSource,
    @Optional()
    private readonly displayCodeService?: DisplayCodeService,
  ) {
    this.customerRepository = createTenantScopedRepository(customerRepository);
    this.contactRepository = createTenantScopedRepository(contactRepository);
    this.dossierRepository = createTenantScopedRepository(dossierRepository);
  }

  async findAll(
    organizationId: string,
    queryDto: QueryCustomerDto,
    user?: CurrentUserPayload,
  ): Promise<PaginatedCustomersResult> {
    const { page, limit, search, customerType, customerTypeGroup, status } =
      queryDto;

    if (
      customerType &&
      customerTypeGroup &&
      !resolveCustomerTypesForGroup(customerTypeGroup).includes(customerType)
    ) {
      throw new BadRequestException(
        'Tham số customerType và customerTypeGroup xung đột với nhau',
      );
    }

    const queryBuilder = this.customerRepository
      .createQueryBuilder('customer')
      .leftJoinAndSelect('customer.assignedSales', 'assignedSales')
      .where('customer.organizationId = :organizationId', { organizationId });

    if (user && this.customerAccessPolicy) {
      this.customerAccessPolicy.applyVisibilityScope(
        queryBuilder,
        'customer',
        user,
      );
    }

    if (customerType) {
      queryBuilder.andWhere('customer.customerType = :customerType', {
        customerType,
      });
    }

    if (customerTypeGroup) {
      queryBuilder.andWhere('customer.customerType IN (:...groupTypes)', {
        groupTypes: resolveCustomerTypesForGroup(customerTypeGroup),
      });
    }

    if (status) {
      queryBuilder.andWhere('customer.status = :status', { status });
    }

    if (search) {
      queryBuilder.andWhere(
        '(customer.code ILIKE :search OR customer.displayCode ILIKE :search OR customer.displayName ILIKE :search OR customer.phone ILIKE :search OR customer.email ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    // Direct database-level pagination to prevent RAM exhaustion (OOM)
    queryBuilder
      .orderBy('customer.createdAt', 'DESC')
      .addOrderBy('customer.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [customers, total] = await queryBuilder.getManyAndCount();
    const pageCustomerIds = customers.map((c) => c.id);
    const canViewPurgedDossiers = Boolean(
      user && this.dossierAccessPolicy?.isAdmin?.(user),
    );
    const [dossierCounts, summary, recentlyPurgedDossiers] = await Promise.all([
      this.getDossierCounts(organizationId, pageCustomerIds, user),
      this.getScopedSummary(organizationId, user),
      canViewPurgedDossiers
        ? this.getRecentlyPurgedDossiers(organizationId, pageCustomerIds)
        : Promise.resolve(new Map()),
    ]);
    const totalPages = Math.ceil(total / limit) || (total === 0 ? 0 : 1);

    return {
      data: customers.map((customer) => {
        if (customer.assignedSales?.organizationId !== organizationId) {
          customer.assignedSales = undefined;
        }
        customer.assignedSales = toPublicUser(
          customer.assignedSales,
        ) as typeof customer.assignedSales;
        return Object.assign(customer, {
          dossierCount: dossierCounts.get(customer.id) || 0,
          recentlyPurgedDossiers: recentlyPurgedDossiers.get(customer.id),
        });
      }),
      meta: {
        page,
        pageSize: limit,
        total,
        totalPages,
        ...(summary ? { summary } : {}),
      },
    };
  }

  private async getScopedSummary(
    organizationId: string,
    user?: CurrentUserPayload,
  ): Promise<
    | {
        total: number;
        active: number;
        business: number;
        individual: number;
      }
    | undefined
  > {
    const summaryQb = this.customerRepository.createQueryBuilder('customer');

    summaryQb
      .select('COUNT(customer.id)', 'total')
      .addSelect(
        `COALESCE(SUM(CASE WHEN customer.status = :activeStatus THEN 1 ELSE 0 END), 0)`,
        'active',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN customer.customerType IN (:...corporateTypes) THEN 1 ELSE 0 END), 0)`,
        'business',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN customer.customerType = :individualType THEN 1 ELSE 0 END), 0)`,
        'individual',
      )
      .where('customer.organizationId = :organizationId', { organizationId })
      .setParameters({
        activeStatus: 'ACTIVE',
        corporateTypes: [...CORPORATE_CUSTOMER_TYPES],
        individualType: CustomerType.INDIVIDUAL,
      });

    if (user && this.customerAccessPolicy) {
      this.customerAccessPolicy.applyVisibilityScope(
        summaryQb,
        'customer',
        user,
      );
    }

    const raw = await summaryQb.getRawOne<{
      total?: string | number;
      active?: string | number;
      business?: string | number;
      individual?: string | number;
    }>();

    if (!raw) return undefined;
    return {
      total: Number(raw.total) || 0,
      active: Number(raw.active) || 0,
      business: Number(raw.business) || 0,
      individual: Number(raw.individual) || 0,
    };
  }

  private async getDossierCounts(
    organizationId: string,
    customerIds: string[],
    user?: CurrentUserPayload,
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (customerIds.length === 0) return counts;

    const queryBuilder = this.dossierRepository
      .createQueryBuilder('dossier')
      .select('dossier.customerId', 'customerId')
      .addSelect('COUNT(DISTINCT dossier.id)', 'count')
      .where('dossier.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.customerId IN (:...customerIds)', { customerIds })
      .andWhere('dossier.deletedAt IS NULL');

    if (user && this.dossierAccessPolicy) {
      this.dossierAccessPolicy.applyVisibilityScope(
        queryBuilder,
        'dossier',
        user,
      );
    }

    const rows = await queryBuilder.groupBy('dossier.customerId').getRawMany();

    rows.forEach((row: { customerId: string; count: string | number }) => {
      counts.set(row.customerId, Number(row.count) || 0);
    });
    return counts;
  }

  private async getRecentlyPurgedDossiers(
    organizationId: string,
    customerIds: string[],
  ): Promise<
    Map<
      string,
      { count: number; latestCode: string; latestDeletedAt: string }
    >
  > {
    const results = new Map<
      string,
      { count: number; latestCode: string; latestDeletedAt: string }
    >();
    if (!this.dataSource || customerIds.length === 0) return results;

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const rows = await this.dataSource.query<
      Array<{
        customerId: string;
        count: string | number;
        latestCode: string | null;
        latestDeletedAt: Date | string;
      }>
    >(
      `SELECT
         before_data->>'customerId' AS "customerId",
         COUNT(*) AS "count",
         (ARRAY_AGG(
           COALESCE(before_data->>'displayCode', before_data->>'code')
           ORDER BY created_at DESC
         ))[1] AS "latestCode",
         MAX(created_at) AS "latestDeletedAt"
       FROM audit_logs
       WHERE organization_id = $1
         AND entity_type = $2
         AND action = $3
         AND created_at >= $4
         AND before_data->>'customerId' = ANY($5::text[])
       GROUP BY before_data->>'customerId'`,
      [
        organizationId,
        AuditEntityType.DOSSIER,
        AuditAction.DOSSIER_PURGED,
        since,
        customerIds,
      ],
    );

    for (const row of rows) {
      if (!row.latestCode || !row.latestDeletedAt) continue;
      results.set(row.customerId, {
        count: Number(row.count) || 0,
        latestCode: row.latestCode,
        latestDeletedAt: new Date(row.latestDeletedAt).toISOString(),
      });
    }
    return results;
  }

  private resolveActorContext(userOrActorId?: string | CurrentUserPayload): {
    user?: CurrentUserPayload;
    actorUserId?: string;
  } {
    if (typeof userOrActorId === 'object' && userOrActorId !== null) {
      return { user: userOrActorId, actorUserId: userOrActorId.id };
    }
    return { user: undefined, actorUserId: userOrActorId };
  }

  private async loadAuthorizedCustomer(
    organizationId: string,
    id: string,
    user?: CurrentUserPayload,
    relations?: FindOptionsRelations<Customer>,
  ): Promise<Customer> {
    if (user && this.customerAccessPolicy) {
      return this.customerAccessPolicy.assertCanAccessCustomer(user, id, {
        relations,
      });
    }

    const customer = await this.customerRepository.findOne({
      where: { id, organizationId },
      ...(relations ? { relations } : {}),
    });

    if (!customer) {
      throw new NotFoundException(
        `Không tìm thấy khách hàng với ID "${id}" trong doanh nghiệp của bạn`,
      );
    }

    return customer;
  }

  private sanitizeAssignedSales(
    customer: Customer,
    organizationId: string,
  ): void {
    if (customer.assignedSales?.organizationId !== organizationId) {
      customer.assignedSales = undefined;
    }

    customer.assignedSales = toPublicUser(
      customer.assignedSales,
    ) as typeof customer.assignedSales;
  }

  async findOne(
    organizationId: string,
    id: string,
    userOrActorId?: string | CurrentUserPayload,
  ): Promise<Customer> {
    const { user, actorUserId } = this.resolveActorContext(userOrActorId);
    const customer = await this.loadAuthorizedCustomer(
      organizationId,
      id,
      user,
      {
        contacts: true,
        assignedSales: true,
      },
    );

    this.sanitizeAssignedSales(customer, organizationId);

    if (actorUserId) {
      await this.auditLogsService.record({
        organizationId,
        actorUserId,
        action: AuditAction.CUSTOMER_VIEWED,
        entityType: AuditEntityType.CUSTOMER,
        entityId: id,
        afterData: {
          fields: ['phone', 'email', 'address', 'dateOfBirth', 'contacts'],
        },
      });
    }
    return customer;
  }

  async create(
    organizationId: string,
    createCustomerDto: CreateCustomerDto,
    actorUserId?: string,
  ): Promise<Customer> {
    const { code, displayCode, contacts, ...rawCustomerData } =
      createCustomerDto;
    const customerData =
      this.normalizeAndValidateContactFields(rawCustomerData);

    await this.assertAssignedSalesInOrganization(
      organizationId,
      customerData.assignedSalesId,
    );

    // Check if customer code already exists within the organization
    const existingCustomer = await this.customerRepository.findOne({
      where: { code, organizationId },
    });
    if (existingCustomer) {
      throw new ConflictException(
        `Mã khách hàng "${code}" đã tồn tại trong doanh nghiệp của bạn`,
      );
    }

    const resolvedDisplayCode = buildInitialDisplayCode(code, displayCode);
    await this.displayCodeService?.assertUniqueDisplayCode(
      this.customerRepository,
      'customer',
      organizationId,
      resolvedDisplayCode,
      undefined,
      'Khách hàng',
    );

    // Map nested contacts
    let contactEntities: CustomerContact[] = [];
    if (contacts && contacts.length > 0) {
      contactEntities = contacts.map((c) => {
        const contact = this.contactRepository.create(c);
        contact.organizationId = organizationId;
        return contact;
      });
    }

    const customer = this.customerRepository.create({
      ...customerData,
      code,
      displayCode: resolvedDisplayCode,
      organizationId,
      contacts: contactEntities,
    });

    let savedCustomer: Customer;
    try {
      savedCustomer = await this.customerRepository.save(customer);
    } catch (err) {
      rethrowIfDisplayCodeUniqueViolation(
        err,
        resolvedDisplayCode,
        'Khách hàng',
      );
      throw err;
    }
    if (actorUserId) {
      await this.auditLogsService.record({
        organizationId,
        actorUserId,
        action: AuditAction.CUSTOMER_CREATED,
        entityType: AuditEntityType.CUSTOMER,
        entityId: savedCustomer.id,
        afterData: this.auditSnapshot(savedCustomer),
      });
    }
    return savedCustomer;
  }

  async update(
    organizationId: string,
    id: string,
    updateCustomerDto: UpdateCustomerDto,
    userOrActorId?: string | CurrentUserPayload,
  ): Promise<Customer> {
    const { user, actorUserId } = this.resolveActorContext(userOrActorId);
    const customer = await this.loadAuthorizedCustomer(
      organizationId,
      id,
      user,
      {
        contacts: true,
        assignedSales: true,
      },
    );
    this.sanitizeAssignedSales(customer, organizationId);
    const beforeData = this.auditSnapshot(customer);
    const previousStatus = customer.status;
    const previousAssignee = customer.assignedSalesId;

    const { code, displayCode, contacts, ...rawCustomerData } =
      updateCustomerDto;
    const customerData =
      this.normalizeAndValidateContactFields(rawCustomerData);

    assertImmutableSystemCodeUnchanged(code, customer.code);

    if (
      displayCode !== undefined &&
      String(displayCode).trim().toUpperCase() !==
        String(customer.displayCode ?? customer.code ?? '')
          .trim()
          .toUpperCase()
    ) {
      throw new BadRequestException(
        'Vui lòng sử dụng chức năng cập nhật mã hiển thị khách hàng kèm lý do thay đổi.',
      );
    }

    await this.assertAssignedSalesInOrganization(
      organizationId,
      customerData.assignedSalesId,
    );

    // Pre-validate nested contact IDs BEFORE removing or modifying any rows
    let contactsToDelete: CustomerContact[] = [];
    let updatedContacts: CustomerContact[] | undefined;
    if (contacts !== undefined) {
      const existingContacts = customer.contacts || [];
      const existingContactMap = new Map(
        existingContacts.map((c) => [c.id, c]),
      );

      for (const incoming of contacts) {
        if (incoming.id && !existingContactMap.has(incoming.id)) {
          throw new BadRequestException(
            `Liên hệ với ID "${incoming.id}" không tồn tại hoặc không thuộc khách hàng này`,
          );
        }
      }

      const incomingIds = contacts.map((c) => c.id).filter(Boolean);
      contactsToDelete = existingContacts.filter(
        (c) => !incomingIds.includes(c.id),
      );
      updatedContacts = contacts.map((incoming) => {
        if (incoming.id) {
          const existing = existingContactMap.get(incoming.id)!;
          return Object.assign(existing, incoming);
        }
        const { id: _ignoredContactId, ...incomingData } = incoming;
        return this.contactRepository.create({
          ...incomingData,
          organizationId,
          customerId: id,
        });
      });
    }

    const executeUpdate = async (
      customerRepo: Repository<Customer>,
      contactRepo: Repository<CustomerContact>,
    ): Promise<Customer> => {
      assertImmutableSystemCodeUnchanged(code, customer.code);

      if (contactsToDelete.length > 0) {
        await contactRepo.remove(contactsToDelete);
      }

      if (updatedContacts !== undefined) {
        customer.contacts = updatedContacts;
      }

      Object.assign(customer, customerData);
      try {
        return await customerRepo.save(customer);
      } catch (err) {
        rethrowIfDisplayCodeUniqueViolation(
          err,
          customer.displayCode ?? customer.code,
          'Khách hàng',
        );
        throw err;
      }
    };

    const updatedCustomer =
      typeof this.dataSource?.transaction === 'function'
        ? await this.dataSource.transaction((manager) =>
            executeUpdate(
              createTenantScopedRepository(manager.getRepository(Customer)),
              createTenantScopedRepository(
                manager.getRepository(CustomerContact),
              ),
            ),
          )
        : await executeUpdate(this.customerRepository, this.contactRepository);
    if (actorUserId) {
      const afterData = this.auditSnapshot(updatedCustomer);
      await this.auditLogsService.record({
        organizationId,
        actorUserId,
        action: AuditAction.CUSTOMER_UPDATED,
        entityType: AuditEntityType.CUSTOMER,
        entityId: id,
        beforeData,
        afterData,
      });
      if (previousStatus !== updatedCustomer.status) {
        await this.auditLogsService.record({
          organizationId,
          actorUserId,
          action: AuditAction.CUSTOMER_STATUS_CHANGED,
          entityType: AuditEntityType.CUSTOMER,
          entityId: id,
          beforeData: { status: previousStatus },
          afterData: { status: updatedCustomer.status },
        });
      }
      if (previousAssignee !== updatedCustomer.assignedSalesId) {
        await this.auditLogsService.record({
          organizationId,
          actorUserId,
          action: AuditAction.CUSTOMER_ASSIGNEE_CHANGED,
          entityType: AuditEntityType.CUSTOMER,
          entityId: id,
          beforeData: { assignedSalesId: previousAssignee ?? null },
          afterData: {
            assignedSalesId: updatedCustomer.assignedSalesId ?? null,
          },
        });
      }
    }
    return updatedCustomer;
  }

  async updateDisplayCode(
    organizationId: string,
    id: string,
    dto: UpdateDisplayCodeDto,
    userOrActorId?: string | CurrentUserPayload,
  ): Promise<Customer> {
    const { user, actorUserId } = this.resolveActorContext(userOrActorId);
    const initialCustomer = await this.loadAuthorizedCustomer(
      organizationId,
      id,
      user,
      { contacts: true, assignedSales: true },
    );
    this.sanitizeAssignedSales(initialCustomer, organizationId);

    const normalizedDisplayCode = validateDisplayCodeFormat(dto.displayCode);
    const reason = normalizeDisplayCodeReason(dto.reason);

    const executeCodeUpdate = async (
      repo: Repository<Customer>,
      manager?: any,
      useRowLock = false,
    ) => {
      let targetCustomer = initialCustomer;
      if (useRowLock && typeof repo.createQueryBuilder === 'function') {
        const lockedCustomer = await repo
          .createQueryBuilder('customer')
          .setLock('pessimistic_write')
          .where('customer.id = :id', { id })
          .andWhere('customer.organizationId = :organizationId', {
            organizationId,
          })
          .getOne();
        if (!lockedCustomer) {
          throw new NotFoundException(
            `Không tìm thấy khách hàng với ID "${id}" trong doanh nghiệp của bạn`,
          );
        }
        if (user && this.customerAccessPolicy) {
          await this.customerAccessPolicy.assertCanAccessCustomerEntity(
            user,
            lockedCustomer,
            id,
            manager?.getRepository?.(Dossier),
          );
        }
        if (
          initialCustomer.updatedAt &&
          lockedCustomer.updatedAt &&
          new Date(initialCustomer.updatedAt).getTime() !==
            new Date(lockedCustomer.updatedAt).getTime()
        ) {
          throw new ConflictException(
            'Thông tin khách hàng đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
          );
        }
        targetCustomer = lockedCustomer;
      }

      const customerVersion = (targetCustomer as { version?: number }).version;
      if (
        dto.version !== undefined &&
        typeof customerVersion === 'number' &&
        customerVersion !== dto.version
      ) {
        throw new ConflictException(
          'Thông tin khách hàng đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
        );
      }

      const previousDisplayCode =
        targetCustomer.displayCode ?? targetCustomer.code;
      if (
        String(previousDisplayCode ?? '')
          .trim()
          .toUpperCase() === normalizedDisplayCode
      ) {
        throw new BadRequestException(
          'Mã hiển thị mới phải khác mã hiển thị hiện tại',
        );
      }

      await this.displayCodeService?.assertUniqueDisplayCode(
        repo,
        'customer',
        organizationId,
        normalizedDisplayCode,
        id,
        'Khách hàng',
      );
      targetCustomer.displayCode = normalizedDisplayCode;

      let saved: Customer;
      try {
        saved = await repo.save(targetCustomer);
      } catch (err) {
        rethrowIfDisplayCodeUniqueViolation(
          err,
          normalizedDisplayCode,
          'Khách hàng',
        );
        throw err;
      }

      const auditPayload = {
        organizationId,
        entityType: 'CUSTOMER' as const,
        entityId: id,
        oldDisplayCode: previousDisplayCode,
        newDisplayCode: normalizedDisplayCode,
        reason,
        changedBy: actorUserId ?? null,
        entityStatusAtChange: targetCustomer.status,
      };
      await this.displayCodeService?.recordChange(manager, auditPayload, {
        skipAudit: true,
      });

      return { saved, auditPayload };
    };

    const result =
      typeof this.dataSource?.transaction === 'function'
        ? await this.dataSource.transaction((manager) =>
            executeCodeUpdate(
              createTenantScopedRepository(manager.getRepository(Customer)),
              manager,
              true,
            ),
          )
        : await executeCodeUpdate(this.customerRepository);

    await this.displayCodeService?.recordAuditLog(result.auditPayload);

    if (user) {
      return this.loadAuthorizedCustomer(organizationId, id, user, {
        contacts: true,
        assignedSales: true,
      });
    }
    return result.saved;
  }

  async getDisplayCodeHistory(
    organizationId: string,
    id: string,
    user?: CurrentUserPayload,
  ) {
    await this.loadAuthorizedCustomer(organizationId, id, user);
    if (!this.displayCodeService) {
      return { data: [] };
    }
    return this.displayCodeService.getHistory(organizationId, 'CUSTOMER', id);
  }

  private async assertAssignedSalesInOrganization(
    organizationId: string,
    assignedSalesId?: string | null,
  ): Promise<void> {
    if (!assignedSalesId) return;

    const user = await this.userRepository.findOne({
      where: { id: assignedSalesId, organizationId },
      select: { id: true },
    });
    if (!user) {
      throw new BadRequestException(
        'Nhân viên kinh doanh không tồn tại hoặc không thuộc tổ chức của bạn',
      );
    }
  }

  async remove(
    organizationId: string,
    id: string,
    actorUserId?: string,
  ): Promise<void> {
    const customer = await this.findOne(organizationId, id);
    await this.customerRepository.softRemove(customer);
    if (actorUserId) {
      await this.auditLogsService.record({
        organizationId,
        actorUserId,
        action: AuditAction.CUSTOMER_DELETED,
        entityType: AuditEntityType.CUSTOMER,
        entityId: id,
        beforeData: this.auditSnapshot(customer),
      });
    }
  }

  private normalizeAndValidateContactFields<
    T extends {
      phone?: string | null;
      email?: string | null;
      address?: string | null;
      taxCode?: string | null;
      dateOfBirth?: string | null;
    },
  >(data: T): T {
    const result: T = { ...data };
    if (result.phone !== undefined) {
      const trimmedPhone = String(result.phone ?? '').trim();
      if (!trimmedPhone) {
        result.phone = null;
      } else {
        if (!isValidCustomerPhone(trimmedPhone)) {
          throw new BadRequestException(
            'Số điện thoại khách hàng không đúng định dạng hợp lệ',
          );
        }
        result.phone = normalizeCustomerPhone(trimmedPhone) || trimmedPhone;
      }
    }
    if (result.email !== undefined) {
      const trimmedEmail = String(result.email ?? '').trim();
      if (!trimmedEmail) {
        result.email = null;
      } else {
        if (!isValidCustomerEmail(trimmedEmail)) {
          throw new BadRequestException(
            'Email khách hàng không đúng định dạng',
          );
        }
        result.email = normalizeCustomerEmail(trimmedEmail);
      }
    }
    if (result.address !== undefined) {
      const trimmedAddress = String(result.address ?? '').trim();
      result.address = trimmedAddress || null;
    }
    if (result.taxCode !== undefined) {
      const trimmedTaxCode = String(result.taxCode ?? '').trim();
      result.taxCode = trimmedTaxCode || null;
    }
    if (result.dateOfBirth !== undefined) {
      const trimmedDob = String(result.dateOfBirth ?? '').trim();
      result.dateOfBirth = trimmedDob || null;
    }
    return result;
  }

  private auditSnapshot(customer: Customer): Record<string, unknown> {
    return {
      code: customer.code,
      displayCode: customer.displayCode ?? customer.code,
      customerType: customer.customerType,
      displayName: customer.displayName,
      phone: customer.phone ?? null,
      email: customer.email ?? null,
      taxCode: customer.taxCode,
      assignedSalesId: customer.assignedSalesId ?? null,
      status: customer.status,
      contactCount: customer.contacts?.length ?? undefined,
    };
  }

  private auditContactSnapshot(
    contact: CustomerContact,
  ): Record<string, unknown> {
    return {
      name: contact.name,
      email: contact.email ?? null,
      phone: contact.phone ?? null,
      position: contact.position ?? null,
      isPrimary: contact.isPrimary,
    };
  }

  /**
   * API-CONTACT-002: Tạo liên hệ mới cho khách hàng
   */
  async createContact(
    organizationId: string,
    customerId: string,
    createContactDto: CreateContactDto,
    userOrActorId?: string | CurrentUserPayload,
  ) {
    const { user, actorUserId } = this.resolveActorContext(userOrActorId);
    // 1. Kiểm tra khách hàng tồn tại trong tổ chức & quyền truy cập
    await this.loadAuthorizedCustomer(organizationId, customerId, user);

    // 2. Nếu contact này là primary, bỏ primary của các contact cũ
    if (createContactDto.isPrimary) {
      await this.contactRepository.update(
        { customerId, organizationId, isPrimary: true },
        { isPrimary: false },
      );
    }

    // 3. Tạo và lưu contact
    const contact = this.contactRepository.create({
      ...createContactDto,
      organizationId,
      customerId,
    });

    const savedContact = await this.contactRepository.save(contact);

    if (actorUserId) {
      await this.auditLogsService.record({
        organizationId,
        actorUserId,
        action: AuditAction.CUSTOMER_UPDATED,
        entityType: AuditEntityType.CUSTOMER,
        entityId: customerId,
        afterData: {
          contactId: savedContact.id,
          contact: this.auditContactSnapshot(savedContact),
        },
      });
    }

    return {
      data: savedContact,
    };
  }

  /**
   * API-CONTACT-003: Cập nhật thông tin người liên hệ
   */
  async updateContact(
    organizationId: string,
    customerId: string,
    contactId: string,
    updateContactDto: UpdateContactDto,
    userOrActorId?: string | CurrentUserPayload,
  ) {
    const { user, actorUserId } = this.resolveActorContext(userOrActorId);
    if (user) {
      await this.loadAuthorizedCustomer(organizationId, customerId, user);
    }

    const contact = await this.contactRepository.findOne({
      where: { id: contactId, customerId, organizationId },
    });

    if (!contact) {
      throw new NotFoundException(
        `Không tìm thấy người liên hệ với ID "${contactId}" thuộc khách hàng`,
      );
    }

    // Nếu contact cập nhật thành primary, bỏ primary của các contact khác
    if (updateContactDto.isPrimary) {
      await this.contactRepository.update(
        { customerId, organizationId, isPrimary: true },
        { isPrimary: false },
      );
    }

    const beforeData = this.auditContactSnapshot(contact);
    Object.assign(contact, updateContactDto);
    const updatedContact = await this.contactRepository.save(contact);

    if (actorUserId) {
      await this.auditLogsService.record({
        organizationId,
        actorUserId,
        action: AuditAction.CUSTOMER_UPDATED,
        entityType: AuditEntityType.CUSTOMER,
        entityId: customerId,
        beforeData: { contactId, contact: beforeData },
        afterData: {
          contactId,
          contact: this.auditContactSnapshot(updatedContact),
        },
      });
    }

    return {
      data: updatedContact,
    };
  }

  /**
   * API-CONTACT-004: Xóa người liên hệ
   */
  async removeContact(
    organizationId: string,
    customerId: string,
    contactId: string,
    userOrActorId?: string | CurrentUserPayload,
  ) {
    const { user, actorUserId } = this.resolveActorContext(userOrActorId);
    if (user) {
      await this.loadAuthorizedCustomer(organizationId, customerId, user);
    }

    const contact = await this.contactRepository.findOne({
      where: { id: contactId, customerId, organizationId },
    });

    if (!contact) {
      throw new NotFoundException(
        `Không tìm thấy người liên hệ với ID "${contactId}" thuộc khách hàng`,
      );
    }

    const beforeData = this.auditContactSnapshot(contact);
    await this.contactRepository.softRemove(contact);

    if (actorUserId) {
      await this.auditLogsService.record({
        organizationId,
        actorUserId,
        action: AuditAction.CUSTOMER_UPDATED,
        entityType: AuditEntityType.CUSTOMER,
        entityId: customerId,
        beforeData: { contactId, contact: beforeData },
        afterData: { contactId, deleted: true },
      });
    }

    return {
      message: 'Đã xóa người liên hệ thành công',
      data: { deleted: true },
    };
  }

  /**
   * API-CONTACT-005: Lấy danh sách hồ sơ tour (Dossiers) liên quan đến khách hàng
   */
  async findCustomerDossiers(
    organizationId: string,
    customerId: string,
    queryDto: QueryDossierDto,
    user?: CurrentUserPayload,
  ) {
    // 1. Kiểm tra khách hàng tồn tại trong tổ chức & quyền truy cập
    const customer = await this.loadAuthorizedCustomer(
      organizationId,
      customerId,
      user,
    );

    const { page = 1, limit = 20, search, status, priority } = queryDto;
    const skip = (page - 1) * limit;

    const queryBuilder = this.dossierRepository
      .createQueryBuilder('dossier')
      .leftJoinAndSelect(
        'dossier.customer',
        'customer',
        'customer.organizationId = dossier.organizationId',
      )
      .leftJoinAndSelect(
        'dossier.salesUser',
        'salesUser',
        'salesUser.organizationId = dossier.organizationId',
      )
      .leftJoinAndSelect(
        'dossier.operatorUser',
        'operatorUser',
        'operatorUser.organizationId = dossier.organizationId',
      )
      .leftJoinAndSelect('dossier.businessLine', 'businessLine')
      .leftJoinAndSelect('dossier.marketType', 'marketType')
      .leftJoinAndSelect('dossier.estimates', 'estimates')
      .leftJoinAndSelect('estimates.revenueLines', 'revenueLines')
      .where('dossier.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.customerId = :customerId', {
        customerId: customer.id,
      });

    if (user && this.dossierAccessPolicy) {
      this.dossierAccessPolicy.applyVisibilityScope(
        queryBuilder,
        'dossier',
        user,
        {
          salesUserAlias: 'salesUser',
          operatorUserAlias: 'operatorUser',
        },
      );
    }

    if (status) {
      queryBuilder.andWhere('dossier.status = :status', { status });
    }

    if (priority) {
      queryBuilder.andWhere('dossier.priority = :priority', { priority });
    }

    if (search && search.trim()) {
      const keyword = `%${search.trim()}%`;
      queryBuilder.andWhere(
        '(dossier.code ILIKE :keyword OR dossier.displayCode ILIKE :keyword OR dossier.name ILIKE :keyword OR dossier.route ILIKE :keyword)',
        { keyword },
      );
    }

    queryBuilder.orderBy('dossier.createdAt', 'DESC').skip(skip).take(limit);

    const [items, total] = await queryBuilder.getManyAndCount();
    const totalPages = Math.ceil(total / limit);

    items.forEach((dossier) => {
      dossier.salesUser = toPublicUser(
        dossier.salesUser,
      ) as typeof dossier.salesUser;
      dossier.operatorUser = toPublicUser(
        dossier.operatorUser,
      ) as typeof dossier.operatorUser;
    });

    const taxRates = await this.financialReadModel.getFinancialTaxRates(organizationId);
    // Compute canonical valued totalRevenue via FinancialReadModel (strictly latest non-deleted APPROVED)
    const enrichedItems = items.map((item) => {
      if (item.estimates && item.estimates.length > 0) {
        const enrichedEstimates = item.estimates.map((est) => {
          const valuation = this.financialReadModel.valuateLoadedEstimate(
            est.revenueLines || [],
            [],
            taxRates,
          );
          return {
            ...est,
            totalRevenue: valuation.revenueNet,
            revenueGross: valuation.revenueGross,
          };
        });

        const latestApproved =
          this.financialReadModel.selectLatestApprovedEstimate(
            enrichedEstimates,
          );

        // Place latest approved (or highest versionNo) first so UI reading estimates[0] stays accurate
        const sortedEstimates = [...enrichedEstimates].sort((a, b) => {
          if (latestApproved && a.id === latestApproved.id) return -1;
          if (latestApproved && b.id === latestApproved.id) return 1;
          return (b.versionNo ?? 0) - (a.versionNo ?? 0);
        });

        return {
          ...item,
          estimates: sortedEstimates,
          totalRevenue: latestApproved?.totalRevenue ?? 0,
        };
      }
      return {
        ...item,
        totalRevenue: 0,
      };
    });

    return {
      data: enrichedItems,
      meta: {
        page,
        pageSize: limit,
        total,
        totalPages,
      },
    };
  }
}
