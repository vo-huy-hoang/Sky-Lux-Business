import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Optional,
  Logger,
} from '@nestjs/common';
import {
  dispatchNotifications,
  NotificationsService,
} from '../notifications/notifications.service';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  In,
  ObjectLiteral,
  OptimisticLockVersionMismatchError,
  Raw,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { Dossier } from './entities/dossier.entity';
import { Comment } from './entities/comment.entity';
import { Payment } from './entities/payment.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { Customer } from '../customers/entities/customer.entity';
import { CustomerAccessPolicyService } from '../customers/customer-access-policy.service';
import { User } from '../users/entities/user.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { BusinessLine } from '../master-data/entities/business-line.entity';
import { MarketType } from '../master-data/entities/market-type.entity';
import { AuditLog } from '../audit-logs/entities/audit-log.entity';
import { toIsoDateOnly } from '../../common/utils/formatters.util';
import { QueryDossierDto } from './dto/query-dossier.dto';
import { QueryArchivedDossierDto } from './dto/query-archived-dossier.dto';
import { CreateDossierDto } from './dto/create-dossier.dto';
import { UpdateDossierDto } from './dto/update-dossier.dto';
import { CreateCommentDto } from './dto/create-comment.dto';
import { QueryCommentDto } from './dto/query-comment.dto';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { PaginatedResponse } from '../../common/interfaces/api-response.interface';
import {
  DossierStatus,
  EstimateStatus,
  PaymentDirection,
  PaymentStatus,
  UserStatus,
} from '../../common/enums';
import { resolvePeriodRange } from '../../common/utils/period-range.util';
import {
  latestApprovedEstimateJoinCondition,
  VALUED_COST_NET_SQL,
  VALUED_REVENUE_NET_SQL,
  WORKBOOK_GROSS_SQL,
} from '../financials/financial-read-model.sql';
import { hasAuthenticSuperAdmin } from '../../common/constants/system-roles';
import { toPublicUser } from '../../common/utils/public-user';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DisplayCodeService } from '../audit-logs/display-code.service';
import { DossierAccessPolicyService } from './dossier-access-policy.service';
import { UpdateDisplayCodeDto } from '../../common/dto/update-display-code.dto';
import {
  assertImmutableSystemCodeUnchanged,
  buildInitialDisplayCode,
  normalizeDisplayCodeReason,
  resolveUniqueDisplayCodeInManager,
  rethrowIfDisplayCodeUniqueViolation,
  validateDisplayCodeFormat,
} from '../../common/utils/display-code.util';
import {
  AuditAction,
  AuditEntityType,
} from '../audit-logs/audit-event.constants';
import {
  createTenantScopedRepository,
  TenantScopedRepositoryType,
} from '../../common/tenant';
import {
  applySyncedCatalogSnapshotNames,
  validateDossierCatalogReferences,
  validateDossierCustomerReference,
  validateDossierUserReferences,
} from './dossier-reference-validator.util';

export interface DossierSummaryMetrics {
  total: number;
  waiting: number;
  approved: number;
  needsChanges: number;
}

export type PaginatedDossiersResult = PaginatedResponse<Dossier> & {
  meta: PaginatedResponse['meta'] & {
    summary?: DossierSummaryMetrics;
  };
};

@Injectable()
export class DossiersService {
  private readonly logger = new Logger(DossiersService.name);
  private readonly dossierRepository: TenantScopedRepositoryType<Dossier>;

  constructor(
    @InjectRepository(Dossier)
    dossierRepository: Repository<Dossier>,
    @InjectRepository(Comment)
    private readonly commentRepository: Repository<Comment>,
    @InjectRepository(Customer)
    private readonly customerRepository: Repository<Customer>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly auditLogsService: AuditLogsService,
    private readonly dossierAccessPolicy: DossierAccessPolicyService,
    private readonly dataSource: DataSource,
    @Optional()
    private readonly notificationsService?: NotificationsService,
    @Optional()
    private readonly customerAccessPolicy?: CustomerAccessPolicyService,
    @Optional()
    private readonly displayCodeService?: DisplayCodeService,
  ) {
    this.dossierRepository = createTenantScopedRepository(dossierRepository);
  }

  async findAll(
    user: CurrentUserPayload,
    queryDto: QueryDossierDto,
  ): Promise<PaginatedDossiersResult> {
    const { page, limit } = queryDto;
    const organizationId = user.organizationId;

    const queryBuilder = this.dossierRepository
      .createQueryBuilder('dossier')
      .leftJoinAndSelect(
        'dossier.customer',
        'customer',
        'customer.organizationId = dossier.organizationId',
      )
      .leftJoinAndSelect('dossier.businessLine', 'businessLine')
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
      .where('dossier.organizationId = :organizationId', { organizationId });

    this.applyFindAllFilters(queryBuilder, user, queryDto);

    queryBuilder
      .orderBy('dossier.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    // The summary is independent of the page query. Start both immediately,
    // and enrich the page as soon as it is available.
    const pagePromise = queryBuilder
      .getManyAndCount()
      .then(async ([items, total]) => {
        await this.hydrateListMetadata(organizationId, items);
        return [items, total] as const;
      });
    const [[items, total], summary] = await Promise.all([
      pagePromise,
      this.getScopedSummary(user, queryDto),
    ]);
    const totalPages = Math.ceil(total / limit);

    return {
      data: items,
      meta: {
        page,
        pageSize: limit,
        total,
        totalPages,
        ...(summary ? { summary } : {}),
      },
    };
  }

  private applyFindAllFilters<T extends ObjectLiteral>(
    queryBuilder: SelectQueryBuilder<T>,
    user: CurrentUserPayload,
    queryDto: QueryDossierDto,
    options: { includeStatusFilter?: boolean } = {},
  ): void {
    const { includeStatusFilter = true } = options;
    const {
      search,
      status,
      statuses,
      departureDateFrom,
      departureDateTo,
      scheduleFrom,
      scheduleTo,
      unscheduledOnly,
      priority,
      salesUserId,
    } = queryDto;

    this.dossierAccessPolicy.applyVisibilityScope(
      queryBuilder,
      'dossier',
      user,
      {
        salesUserAlias: 'salesUser',
        operatorUserAlias: 'operatorUser',
      },
    );

    if (includeStatusFilter) {
      if (statuses && statuses.length > 0) {
        queryBuilder.andWhere('dossier.status IN (:...statuses)', { statuses });
      } else if (status) {
        queryBuilder.andWhere('dossier.status = :status', { status });
      }
    }

    if (departureDateFrom) {
      queryBuilder.andWhere('dossier.startDate >= :departureDateFrom', {
        departureDateFrom,
      });
    }
    if (departureDateTo) {
      queryBuilder.andWhere('dossier.startDate <= :departureDateTo', {
        departureDateTo,
      });
    }

    if (unscheduledOnly) {
      queryBuilder.andWhere('dossier.startDate IS NULL');
    } else if (scheduleFrom && scheduleTo) {
      queryBuilder.andWhere(
        'dossier.startDate IS NOT NULL AND dossier.startDate <= :scheduleTo AND COALESCE(dossier.endDate, dossier.startDate) >= :scheduleFrom',
        { scheduleFrom, scheduleTo },
      );
    } else if (scheduleFrom) {
      queryBuilder.andWhere(
        'dossier.startDate IS NOT NULL AND COALESCE(dossier.endDate, dossier.startDate) >= :scheduleFrom',
        { scheduleFrom },
      );
    } else if (scheduleTo) {
      queryBuilder.andWhere(
        'dossier.startDate IS NOT NULL AND dossier.startDate <= :scheduleTo',
        { scheduleTo },
      );
    }

    if (priority) {
      queryBuilder.andWhere('dossier.priority = :priority', { priority });
    }

    if (salesUserId) {
      queryBuilder.andWhere('dossier.salesUserId = :salesUserId', {
        salesUserId,
      });
    }

    const normalizedSearch = search?.trim();
    if (normalizedSearch) {
      queryBuilder.andWhere(
        '(dossier.code ILIKE :search OR dossier.displayCode ILIKE :search OR dossier.name ILIKE :search OR dossier.route ILIKE :search OR customer.code ILIKE :search OR customer.displayCode ILIKE :search OR customer.displayName ILIKE :search OR customer.phone ILIKE :search OR customer.email ILIKE :search)',
        { search: `%${normalizedSearch}%` },
      );
    }
  }

  private async getScopedSummary(
    user: CurrentUserPayload,
    queryDto: QueryDossierDto,
  ): Promise<DossierSummaryMetrics | undefined> {
    const summaryQb = this.dossierRepository.createQueryBuilder('dossier');

    summaryQb
      .leftJoin(
        'dossier.customer',
        'customer',
        'customer.organizationId = dossier.organizationId',
      )
      .leftJoin(
        'dossier.salesUser',
        'salesUser',
        'salesUser.organizationId = dossier.organizationId',
      )
      .leftJoin(
        'dossier.operatorUser',
        'operatorUser',
        'operatorUser.organizationId = dossier.organizationId',
      );

    summaryQb
      .select('COUNT(dossier.id)', 'total')
      .addSelect(
        `COALESCE(SUM(CASE WHEN dossier.status IN ('DRAFT', 'SUBMITTED', 'RESUBMITTED', 'IN_REVIEW', 'EDITING') THEN 1 ELSE 0 END), 0)`,
        'waiting',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN dossier.status IN ('APPROVED', 'COMPLETED', 'LOCKED') THEN 1 ELSE 0 END), 0)`,
        'approved',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN dossier.status = 'NEED_CHANGES' THEN 1 ELSE 0 END), 0)`,
        'needsChanges',
      )
      .where('dossier.organizationId = :organizationId', {
        organizationId: user.organizationId,
      })
      .andWhere('dossier.deletedAt IS NULL');

    this.applyFindAllFilters(summaryQb, user, queryDto, {
      includeStatusFilter: false,
    });

    const raw = await summaryQb.getRawOne<{
      total?: string | number;
      waiting?: string | number;
      approved?: string | number;
      needsChanges?: string | number;
      needs_changes?: string | number;
    }>();

    if (!raw) return undefined;
    return {
      total: Number(raw.total) || 0,
      waiting: Number(raw.waiting) || 0,
      approved: Number(raw.approved) || 0,
      needsChanges: Number(raw.needsChanges ?? raw.needs_changes) || 0,
    };
  }

  async findArchived(
    user: CurrentUserPayload,
    queryDto: QueryArchivedDossierDto,
  ): Promise<
    PaginatedResponse<
      Dossier & { deletedByUser?: unknown; deletionReason?: string | null }
    >
  > {
    const {
      page,
      limit,
      search,
      status,
      salesUserId,
      departureDateFrom,
      departureDateTo,
    } = queryDto;
    const organizationId = user.organizationId;

    const queryBuilder = this.dossierRepository
      .createQueryBuilder('dossier')
      .withDeleted()
      .leftJoinAndSelect(
        'dossier.customer',
        'customer',
        'customer.organizationId = dossier.organizationId',
      )
      .leftJoinAndSelect('dossier.businessLine', 'businessLine')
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
      .where('dossier.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.deletedAt IS NOT NULL');

    this.dossierAccessPolicy.applyVisibilityScope(
      queryBuilder,
      'dossier',
      user,
      {
        salesUserAlias: 'salesUser',
        operatorUserAlias: 'operatorUser',
      },
    );

    if (status) {
      queryBuilder.andWhere('dossier.status = :status', { status });
    }

    if (departureDateFrom) {
      queryBuilder.andWhere('dossier.startDate >= :departureDateFrom', {
        departureDateFrom,
      });
    }
    if (departureDateTo) {
      queryBuilder.andWhere('dossier.startDate <= :departureDateTo', {
        departureDateTo,
      });
    }

    if (salesUserId) {
      queryBuilder.andWhere('dossier.salesUserId = :salesUserId', {
        salesUserId,
      });
    }

    const normalizedSearch = search?.trim();
    if (normalizedSearch) {
      queryBuilder.andWhere(
        '(dossier.code ILIKE :search OR dossier.displayCode ILIKE :search OR dossier.name ILIKE :search OR dossier.route ILIKE :search OR customer.code ILIKE :search OR customer.displayCode ILIKE :search OR customer.displayName ILIKE :search)',
        { search: `%${normalizedSearch}%` },
      );
    }

    queryBuilder
      .orderBy('dossier.deletedAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await queryBuilder.getManyAndCount();
    const totalPages = Math.ceil(total / limit);

    await this.hydrateListMetadata(organizationId, items);

    const dossierIds = items.map((d) => d.id);
    const auditMap = new Map<string, AuditLog>();

    if (dossierIds.length > 0) {
      try {
        const auditLogs = await this.dataSource.getRepository(AuditLog).find({
          where: {
            organizationId,
            entityType: AuditEntityType.DOSSIER,
            action: AuditAction.DOSSIER_DELETED,
            entityId: In(dossierIds),
          },
          relations: { actor: true },
          order: { createdAt: 'DESC' },
        });

        for (const log of auditLogs) {
          if (!auditMap.has(log.entityId)) {
            auditMap.set(log.entityId, log);
          }
        }
      } catch (err: any) {
        this.logger.warn(
          `Lỗi tra cứu audit log khi lấy danh sách thùng rác: ${err?.message}`,
        );
      }
    }

    const enrichedItems = items.map((dossier) => {
      const audit = auditMap.get(dossier.id);
      return Object.assign(dossier, {
        deletedByUser: audit?.actor ? toPublicUser(audit.actor) : null,
        deletionReason: audit?.beforeData?.deletionReason ?? null,
      });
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

  async findOne(
    user: CurrentUserPayload,
    id: string,
    logSensitiveView = true,
  ): Promise<Dossier> {
    const organizationId = user.organizationId;
    const dossier = await this.dossierRepository.findOne({
      where: { id, organizationId },
      relations: {
        customer: true,
        businessLine: true,
        marketType: true,
        salesUser: true,
        operatorUser: true,
        estimates: true,
      },
    });

    if (!dossier) {
      throw new NotFoundException(`Không tìm thấy hồ sơ với ID "${id}"`);
    }

    if (dossier.customer?.organizationId !== organizationId) {
      dossier.customer = undefined;
    }
    if (dossier.salesUser?.organizationId !== organizationId) {
      dossier.salesUser = undefined;
    }
    if (dossier.operatorUser?.organizationId !== organizationId) {
      dossier.operatorUser = undefined;
    }

    this.dossierAccessPolicy.assertCanViewDossierEntity(user, dossier, id);

    dossier.salesUser = toPublicUser(
      dossier.salesUser,
    ) as typeof dossier.salesUser;
    dossier.operatorUser = toPublicUser(
      dossier.operatorUser,
    ) as typeof dossier.operatorUser;

    if (logSensitiveView) {
      void this.auditLogsService
        .record({
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: AuditAction.DOSSIER_VIEWED,
          entityType: AuditEntityType.DOSSIER,
          entityId: id,
          afterData: {
            fields: ['customer', 'estimates', 'assignment'],
          },
        })
        .catch((err: Error) => {
          this.logger.warn(
            `Lỗi ghi audit log xem hồ sơ ${id}: ${err?.message}`,
          );
        });
    }

    return dossier;
  }

  private async findReportDirector(
    organizationId: string,
    requester?: CurrentUserPayload,
  ) {
    // When a CEO exports a dossier, use that CEO's current profile.
    if (
      requester?.organizationId === organizationId &&
      requester.roles.includes('CEO_ADMIN')
    ) {
      const requesterDirector = await this.userRepository.findOne({
        where: { id: requester.id, organizationId, status: UserStatus.ACTIVE },
        select: { id: true, fullName: true },
      });
      if (requesterDirector) return requesterDirector;
    }
    const options = {
      where: {
        organizationId,
        status: UserStatus.ACTIVE,
        roles: { code: 'CEO_ADMIN', organizationId },
      },
      select: { id: true, fullName: true, createdAt: true } as const,
      order: { createdAt: 'ASC', id: 'ASC' } as const,
    };
    // Prefer the company's CEO account when the platform administrator also has CEO_ADMIN.
    const companyDirector = await this.userRepository.findOne({
      ...options,
      where: {
        ...options.where,
        id: Raw((alias) => `NOT EXISTS (
          SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = ${alias} AND r.organization_id = :reportOrganizationId
            AND r.code = :platformRole AND r.deleted_at IS NULL
        )`, { reportOrganizationId: organizationId, platformRole: 'SUPER_ADMIN' }),
      },
    });
    return companyDirector || this.userRepository.findOne(options);
  }

  async getPdfMetadata(user: CurrentUserPayload, id: string, estimateId: string) {
    const dossier = await this.findOne(user, id, false);
    const organizationId = user.organizationId;
    const estimate = await this.dataSource.getRepository(Estimate).findOne({
      where: { id: estimateId, dossierId: id, organizationId },
      select: { id: true, createdBy: true },
    });
    if (!estimate) throw new NotFoundException('Không tìm thấy dự toán của hồ sơ');

    const [organization, director, preparer] = await Promise.all([
      this.dataSource.getRepository(Organization).findOne({
        where: { id: organizationId },
        select: { id: true, logoUrl: true },
      }),
      this.findReportDirector(organizationId, user),
      (estimate.createdBy || dossier.createdBy)
        ? this.userRepository.findOne({
            where: { id: estimate.createdBy || dossier.createdBy, organizationId },
            select: { id: true, fullName: true },
          })
        : Promise.resolve(null),
    ]);
    return {
      logoUrl: organization?.logoUrl,
      directorName: director?.fullName,
      preparerName: preparer?.fullName,
    };
  }

  async getMySalesReport(user: CurrentUserPayload, month?: string) {
    if (!user.roles.includes('SALES')) {
      throw new ForbiddenException('Chỉ tài khoản sale được xuất báo cáo này');
    }
    if (
      month !== undefined &&
      (typeof month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month))
    ) {
      throw new BadRequestException('Tháng báo cáo phải có định dạng YYYY-MM');
    }

    const organizationId = user.organizationId;
    const lineSum = (table: string, expression: string) => `(
      SELECT COALESCE(SUM(${expression}), 0) FROM ${table} line_value
      WHERE line_value.estimate_id = estimate.id
        AND line_value.organization_id = :organizationId
        AND line_value.deleted_at IS NULL
    )`;
    const revenueNet = lineSum('estimate_revenue_lines', VALUED_REVENUE_NET_SQL('line_value'));
    const revenueGross = lineSum('estimate_revenue_lines', WORKBOOK_GROSS_SQL('line_value'));
    const costNet = lineSum('estimate_cost_lines', VALUED_COST_NET_SQL('line_value'));
    const customerPaid = `(
      SELECT COALESCE(SUM(payment.amount), 0) FROM payments payment
      WHERE payment.dossier_id = dossier.id
        AND payment.organization_id = :organizationId
        AND payment.payment_direction = :receiptDirection
        AND payment.status <> :cancelledPayment
        AND payment.deleted_at IS NULL
    )`;

    const query = this.dataSource.getRepository(Dossier)
      .createQueryBuilder('dossier')
      .leftJoin('dossier.customer', 'customer')
      .innerJoin('dossier.estimates', 'estimate',
        latestApprovedEstimateJoinCondition('dossier', 'estimate'),
        { approvedEstimateStatus: EstimateStatus.APPROVED, organizationId })
      .where('dossier.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.salesUserId = :salesUserId', { salesUserId: user.id })
      .andWhere('dossier.status = :lockedStatus', { lockedStatus: DossierStatus.LOCKED })
      .andWhere('dossier.lockedAt IS NOT NULL')
      .andWhere('estimate.approvedAt IS NOT NULL')
      .andWhere(`EXISTS (
        SELECT 1 FROM estimates imported
        WHERE imported.dossier_id = dossier.id
          AND imported.organization_id = :organizationId
          AND imported.source_import_session_id IS NOT NULL
          AND imported.deleted_at IS NULL
      )`)
      .setParameters({
        receiptDirection: PaymentDirection.CUSTOMER_RECEIPT,
        cancelledPayment: PaymentStatus.CANCELLED,
      })
      .select('dossier.id', 'id')
      .addSelect('dossier.code', 'code')
      .addSelect('dossier.displayCode', 'displayCode')
      .addSelect('customer.displayName', 'customerName')
      .addSelect('estimate.approvedAt', 'approvedAt')
      .addSelect(revenueNet, 'revenueNet')
      .addSelect(revenueGross, 'revenueGross')
      .addSelect(costNet, 'costNet')
      .addSelect(customerPaid, 'customerPaid')
      .orderBy('estimate.approvedAt', 'DESC')
      .addOrderBy('dossier.code', 'ASC');

    if (month) {
      const { startUtc, endUtc } = resolvePeriodRange('MONTHLY', `${month}-01`);
      query.andWhere('estimate.approvedAt BETWEEN :startUtc AND :endUtc', { startUtc, endUtc });
    }

    const [rawRows, organization, director, salesUser] = await Promise.all([
      query.getRawMany<Record<string, string>>(),
      this.dataSource.getRepository(Organization).findOne({
        where: { id: organizationId },
        select: { id: true, logoUrl: true },
      }),
      this.findReportDirector(organizationId),
      this.userRepository.findOne({
        where: { id: user.id, organizationId },
        select: { id: true, fullName: true },
      }),
    ]);

    return {
      logoUrl: organization?.logoUrl,
      directorName: director?.fullName,
      salesName: salesUser?.fullName || user.fullName,
      rows: rawRows.map((row) => {
        const revenue = Math.round(Number(row.revenueNet || 0));
        const cost = Math.round(Number(row.costNet || 0));
        return {
          id: row.id,
          code: row.displayCode || row.code,
          customerName: row.customerName || '—',
          approvedAt: row.approvedAt,
          revenue,
          cost,
          profit: revenue - cost,
          receivable: Math.max(0, Math.round(Number(row.revenueGross || 0) - Number(row.customerPaid || 0))),
        };
      }),
    };
  }

  async create(
    user: CurrentUserPayload,
    createDossierDto: CreateDossierDto,
  ): Promise<Dossier> {
    const { code, displayCode } = createDossierDto;
    const organizationId = user.organizationId;

    const existingCode = await this.dossierRepository.findOne({
      where: { code, organizationId },
    });
    if (existingCode) {
      throw new ConflictException(
        `Mã hồ sơ "${code}" đã tồn tại trong tổ chức của bạn`,
      );
    }

    const resolvedDisplayCode = buildInitialDisplayCode(code, displayCode);
    await this.displayCodeService?.assertUniqueDisplayCode(
      this.dossierRepository,
      'dossier',
      organizationId,
      resolvedDisplayCode,
      undefined,
      'Hồ sơ',
    );

    if (
      !this.dossierAccessPolicy.isAdmin(user) &&
      createDossierDto.salesUserId &&
      createDossierDto.salesUserId !== user.id
    ) {
      throw new ForbiddenException(
        'Chỉ quản trị viên mới được phép tạo hồ sơ gán cho nhân viên Sales khác',
      );
    }

    await validateDossierCustomerReference({
      user,
      customerId: createDossierDto.customerId,
      customerRepository: this.customerRepository,
      customerAccessPolicy: this.customerAccessPolicy,
      dossierRepository: this.dossierRepository,
    });

    await this.assertAssignedUsersInOrganization(
      organizationId,
      createDossierDto.salesUserId || user.id,
      createDossierDto.operatorUserId,
    );

    const catalogRefs = await validateDossierCatalogReferences({
      businessLineId: createDossierDto.businessLineId,
      marketTypeId: createDossierDto.marketTypeId,
      businessLineRepository: this.dataSource?.getRepository?.(BusinessLine),
      marketTypeRepository: this.dataSource?.getRepository?.(MarketType),
    });

    const normalizedNote =
      createDossierDto.note !== undefined
        ? createDossierDto.note === null
          ? null
          : createDossierDto.note.trim() || null
        : undefined;

    const dossier = this.dossierRepository.create({
      ...createDossierDto,
      ...(normalizedNote !== undefined ? { note: normalizedNote } : {}),
      displayCode: resolvedDisplayCode,
      organizationId,
      status: DossierStatus.DRAFT,
      salesUserId: createDossierDto.salesUserId || user.id,
      createdBy: user.id,
      revenueRecognitionDate:
        createDossierDto.revenueRecognitionDate ||
        createDossierDto.endDate ||
        createDossierDto.startDate,
    });
    applySyncedCatalogSnapshotNames(dossier, createDossierDto, catalogRefs);

    let savedDossier: Dossier;
    try {
      savedDossier = await this.dossierRepository.save(dossier);
    } catch (err) {
      rethrowIfDisplayCodeUniqueViolation(err, resolvedDisplayCode, 'Hồ sơ');
      throw err;
    }
    await this.auditLogsService.record({
      organizationId,
      actorUserId: user.id,
      action: AuditAction.DOSSIER_CREATED,
      entityType: AuditEntityType.DOSSIER,
      entityId: savedDossier.id,
      afterData: this.auditSnapshot(savedDossier),
    });
    return savedDossier;
  }

  async update(
    user: CurrentUserPayload,
    id: string,
    updateDossierDto: UpdateDossierDto,
  ): Promise<Dossier> {
    const initialDossier = await this.findOne(user, id, false);
    this.dossierAccessPolicy.assertCanMutate(user, initialDossier, id);
    const organizationId = user.organizationId;
    const {
      code,
      displayCode,
      status,
      version: expectedVersion,
      ...updateData
    } = updateDossierDto;

    assertImmutableSystemCodeUnchanged(code, initialDossier.code);

    if (
      displayCode !== undefined &&
      String(displayCode).trim().toUpperCase() !==
        String(initialDossier.displayCode ?? initialDossier.code ?? '')
          .trim()
          .toUpperCase()
    ) {
      throw new BadRequestException(
        'Vui lòng sử dụng chức năng cập nhật mã hiển thị hồ sơ kèm lý do thay đổi.',
      );
    }

    if (
      expectedVersion !== undefined &&
      initialDossier.version !== expectedVersion
    ) {
      throw new ConflictException(
        'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
      );
    }

    if (initialDossier.status === DossierStatus.LOCKED) {
      throw new BadRequestException('Không thể chỉnh sửa hồ sơ khi đã bị khóa');
    }

    const {
      beforeData,
      previousStatus,
      previousSalesUserId,
      previousOperatorUserId,
      updatedDossier,
    } = await this.dataSource.transaction(async (manager) => {
      const txDossierRepo = manager.getRepository(Dossier);
      const dossier = await txDossierRepo
        .createQueryBuilder('dossier')
        .setLock('pessimistic_write')
        .where('dossier.id = :id', { id })
        .andWhere('dossier.organizationId = :organizationId', {
          organizationId,
        })
        .getOne();

      if (!dossier) {
        throw new NotFoundException(`Không tìm thấy hồ sơ với ID "${id}"`);
      }

      if (
        typeof this.dossierAccessPolicy?.assertCanMutateLockedDossier ===
        'function'
      ) {
        await this.dossierAccessPolicy.assertCanMutateLockedDossier(
          user,
          txDossierRepo,
          dossier,
          id,
        );
      } else {
        this.dossierAccessPolicy.assertCanMutate(user, dossier, id);
      }

      assertImmutableSystemCodeUnchanged(code, dossier.code);

      if (
        expectedVersion !== undefined &&
        dossier.version !== expectedVersion
      ) {
        throw new ConflictException(
          'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
        );
      }

      if (
        initialDossier.version !== undefined &&
        dossier.version !== undefined &&
        dossier.version !== initialDossier.version
      ) {
        throw new ConflictException(
          'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
        );
      }

      if (dossier.status === DossierStatus.LOCKED) {
        throw new BadRequestException(
          'Không thể chỉnh sửa hồ sơ khi đã bị khóa',
        );
      }

      const before = this.auditSnapshot(dossier);
      const prevStatus = dossier.status;
      const prevSalesUserId = dossier.salesUserId;
      const prevOperatorUserId = dossier.operatorUserId;
      const prevStartDate = dossier.startDate;
      const prevEndDate = dossier.endDate;

      if (status !== undefined && status !== dossier.status) {
        throw new BadRequestException(
          'Không thể thay đổi trạng thái hồ sơ trực tiếp qua API cập nhật thông tin chung. Vui lòng sử dụng quy trình phê duyệt (workflow).',
        );
      }

      const isCallerAdmin = this.dossierAccessPolicy.isAdmin(user);
      const isCeoOverride =
        hasAuthenticSuperAdmin(user) ||
        (user.roles || []).includes('CEO_ADMIN');
      const postReviewStatuses = [
        DossierStatus.APPROVED,
        DossierStatus.COMPLETED,
      ];
      if (postReviewStatuses.includes(dossier.status) && !isCeoOverride) {
        const sensitiveFieldsChanged =
          this.hasFieldChanged(updateData.salesUserId, dossier.salesUserId) ||
          this.hasFieldChanged(
            updateData.operatorUserId,
            dossier.operatorUserId,
          ) ||
          this.hasFieldChanged(updateData.customerId, dossier.customerId) ||
          this.hasDateFieldChanged(
            updateData.revenueRecognitionDate,
            dossier.revenueRecognitionDate,
          ) ||
          this.hasDateFieldChanged(updateData.startDate, dossier.startDate) ||
          this.hasDateFieldChanged(updateData.endDate, dossier.endDate);
        if (sensitiveFieldsChanged) {
          throw new ForbiddenException(
            'Chỉ Ban Giám đốc (CEO) mới được phép chỉnh sửa thông tin nhạy cảm sau khi hồ sơ đã được phê duyệt',
          );
        }
      }

      if (
        !isCallerAdmin &&
        updateData.salesUserId !== undefined &&
        updateData.salesUserId !== dossier.salesUserId
      ) {
        throw new ForbiddenException(
          'Chỉ quản trị viên mới được phép thay đổi Sales phụ trách hồ sơ',
        );
      }

      const txCustomerRepo =
        typeof manager?.getRepository === 'function'
          ? manager.getRepository(Customer)
          : this.customerRepository;
      const txUserRepo =
        typeof manager?.getRepository === 'function'
          ? manager.getRepository(User)
          : this.userRepository;
      const txBusinessLineRepo =
        typeof manager?.getRepository === 'function'
          ? manager.getRepository(BusinessLine)
          : this.dataSource?.getRepository?.(BusinessLine);
      const txMarketTypeRepo =
        typeof manager?.getRepository === 'function'
          ? manager.getRepository(MarketType)
          : this.dataSource?.getRepository?.(MarketType);

      if (updateData.customerId) {
        await validateDossierCustomerReference({
          user,
          customerId: updateData.customerId,
          customerRepository: txCustomerRepo,
          customerAccessPolicy: this.customerAccessPolicy,
          dossierRepository: txDossierRepo,
        });
      }

      await this.assertAssignedUsersInOrganization(
        organizationId,
        updateData.salesUserId,
        updateData.operatorUserId,
        txUserRepo,
      );

      const catalogRefs = await validateDossierCatalogReferences({
        businessLineId: updateData.businessLineId,
        marketTypeId: updateData.marketTypeId,
        businessLineRepository: txBusinessLineRepo,
        marketTypeRepository: txMarketTypeRepo,
      });

      const normalizedUpdateData = { ...updateData };
      if (normalizedUpdateData.note !== undefined) {
        normalizedUpdateData.note =
          normalizedUpdateData.note === null
            ? null
            : normalizedUpdateData.note.trim() || null;
      }

      Object.assign(dossier, normalizedUpdateData);
      applySyncedCatalogSnapshotNames(dossier, normalizedUpdateData, catalogRefs);

      const normalizedStart = toIsoDateOnly(dossier.startDate);
      const normalizedEnd = toIsoDateOnly(dossier.endDate);

      if (normalizedStart && normalizedEnd && normalizedEnd < normalizedStart) {
        throw new BadRequestException(
          'Ngày kết thúc không thể trước Ngày khởi hành',
        );
      }

      const scheduleUpdated =
        updateData.startDate !== undefined || updateData.endDate !== undefined;
      const prevStartOnly = toIsoDateOnly(prevStartDate);
      const prevEndOnly = toIsoDateOnly(prevEndDate);
      const currentRecogOnly = toIsoDateOnly(dossier.revenueRecognitionDate);

      const recognitionWasDefaulted =
        !currentRecogOnly ||
        (scheduleUpdated &&
          (currentRecogOnly === prevEndOnly ||
            currentRecogOnly === prevStartOnly));

      if (
        updateData.revenueRecognitionDate === undefined &&
        recognitionWasDefaulted &&
        (dossier.endDate || dossier.startDate)
      ) {
        dossier.revenueRecognitionDate = dossier.endDate || dossier.startDate;
      }

      let saved: Dossier;
      try {
        saved = await txDossierRepo.save(dossier);
      } catch (err) {
        if (err instanceof OptimisticLockVersionMismatchError) {
          throw new ConflictException(
            'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
          );
        }
        throw err;
      }

      return {
        beforeData: before,
        previousStatus: prevStatus,
        previousSalesUserId: prevSalesUserId,
        previousOperatorUserId: prevOperatorUserId,
        updatedDossier: saved,
      };
    });

    const afterData = this.auditSnapshot(updatedDossier);
    await this.auditLogsService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: AuditAction.DOSSIER_UPDATED,
      entityType: AuditEntityType.DOSSIER,
      entityId: id,
      beforeData,
      afterData,
    });
    if (previousStatus !== updatedDossier.status) {
      await this.auditLogsService.record({
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: AuditAction.DOSSIER_STATUS_CHANGED,
        entityType: AuditEntityType.DOSSIER,
        entityId: id,
        beforeData: { status: previousStatus },
        afterData: { status: updatedDossier.status },
      });
    }
    if (
      previousSalesUserId !== updatedDossier.salesUserId ||
      previousOperatorUserId !== updatedDossier.operatorUserId
    ) {
      await this.auditLogsService.record({
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: AuditAction.DOSSIER_ASSIGNEE_CHANGED,
        entityType: AuditEntityType.DOSSIER,
        entityId: id,
        beforeData: {
          salesUserId: previousSalesUserId ?? null,
          operatorUserId: previousOperatorUserId ?? null,
        },
        afterData: {
          salesUserId: updatedDossier.salesUserId ?? null,
          operatorUserId: updatedDossier.operatorUserId ?? null,
        },
      });

      if (this.notificationsService) {
        const assignedSales =
          updatedDossier.salesUserId &&
          updatedDossier.salesUserId !== previousSalesUserId &&
          updatedDossier.salesUserId !== user.id
            ? updatedDossier.salesUserId
            : null;
        const assignedOperator =
          updatedDossier.operatorUserId &&
          updatedDossier.operatorUserId !== previousOperatorUserId &&
          updatedDossier.operatorUserId !== user.id
            ? updatedDossier.operatorUserId
            : null;
        const dossierName = updatedDossier.name || updatedDossier.code;
        const assignerName = user.fullName || 'Quản trị viên';

        const assignments = new Map<string, ('SALES' | 'OPERATOR')[]>();
        if (assignedSales) {
          assignments.set(assignedSales, ['SALES']);
        }
        if (assignedOperator) {
          assignments.set(assignedOperator, [
            ...(assignments.get(assignedOperator) || []),
            'OPERATOR',
          ]);
        }

        for (const [recipientId, assignedRoles] of assignments.entries()) {
          const roleLabel =
            assignedRoles.length === 2
              ? 'Sales & Điều hành'
              : assignedRoles[0] === 'SALES'
                ? 'Sales'
                : 'Điều hành';
          try {
            await this.notificationsService.notify({
              organizationId: user.organizationId,
              userId: recipientId,
              title: `Bạn được phân công phụ trách hồ sơ ${updatedDossier.code}`,
              content: `${assignerName} đã giao bạn vai trò ${roleLabel} cho hồ sơ "${dossierName}".`,
              type: 'DOSSIER',
              linkUrl: `/dossiers/${updatedDossier.id}`,
              metadata: {
                dossierId: updatedDossier.id,
                action: 'ASSIGNED',
                assignedRoles,
              },
            });
          } catch (error) {
            this.logger.warn(
              `Không thể gửi thông báo bàn giao hồ sơ ${updatedDossier.id} tới ${recipientId}: ${(error as Error)?.message || error}`,
            );
          }
        }
      }
    }
    return updatedDossier;
  }

  async updateDisplayCode(
    user: CurrentUserPayload,
    id: string,
    dto: UpdateDisplayCodeDto,
  ): Promise<Dossier> {
    const initialDossier = await this.findOne(user, id, false);
    this.dossierAccessPolicy.assertCanMutate(user, initialDossier, id, {
      allowedPermissions: [
        'dossier.update',
        'dossier.manage.all',
        'dossier.manage.own',
      ],
    });

    if (dto.version !== undefined && initialDossier.version !== dto.version) {
      throw new ConflictException(
        'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
      );
    }

    const normalizedDisplayCode = validateDisplayCodeFormat(dto.displayCode);
    const reason = normalizeDisplayCodeReason(dto.reason);
    const organizationId = user.organizationId;

    await this.dataSource
      .transaction(async (manager) => {
        const txDossierRepo = createTenantScopedRepository(
          manager.getRepository(Dossier),
        );
        const dossier = await txDossierRepo
          .createQueryBuilder('dossier')
          .setLock('pessimistic_write')
          .where('dossier.id = :id', { id })
          .andWhere('dossier.organizationId = :organizationId', {
            organizationId,
          })
          .getOne();

        if (!dossier) {
          throw new NotFoundException(`Không tìm thấy hồ sơ với ID "${id}"`);
        }

        if (
          typeof this.dossierAccessPolicy.assertCanMutateLockedDossier ===
          'function'
        ) {
          await this.dossierAccessPolicy.assertCanMutateLockedDossier(
            user,
            txDossierRepo,
            dossier,
            id,
            {
              allowedPermissions: [
                'dossier.update',
                'dossier.manage.all',
                'dossier.manage.own',
              ],
            },
          );
        } else {
          this.dossierAccessPolicy.assertCanMutate(user, dossier, id, {
            allowedPermissions: [
              'dossier.update',
              'dossier.manage.all',
              'dossier.manage.own',
            ],
          });
        }

        if (dto.version !== undefined && dossier.version !== dto.version) {
          throw new ConflictException(
            'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
          );
        }

        if (
          initialDossier.version !== undefined &&
          dossier.version !== undefined &&
          dossier.version !== initialDossier.version
        ) {
          throw new ConflictException(
            'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
          );
        }

        if (dossier.status === DossierStatus.LOCKED) {
          throw new BadRequestException(
            'Không thể chỉnh sửa mã hiển thị khi hồ sơ đã bị khóa',
          );
        }

        const previousDisplayCode = dossier.displayCode ?? dossier.code;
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
          txDossierRepo,
          'dossier',
          organizationId,
          normalizedDisplayCode,
          id,
          'Hồ sơ',
        );

        dossier.displayCode = normalizedDisplayCode;
        try {
          await txDossierRepo.save(dossier);
        } catch (err) {
          if (err instanceof OptimisticLockVersionMismatchError) {
            throw new ConflictException(
              'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
            );
          }
          rethrowIfDisplayCodeUniqueViolation(
            err,
            normalizedDisplayCode,
            'Hồ sơ',
          );
          throw err;
        }

        const auditPayload = {
          organizationId,
          entityType: 'DOSSIER' as const,
          entityId: id,
          oldDisplayCode: previousDisplayCode,
          newDisplayCode: normalizedDisplayCode,
          reason,
          changedBy: user.id,
          entityStatusAtChange: dossier.status,
        };
        await this.displayCodeService?.recordChange(manager, auditPayload, {
          skipAudit: true,
        });

        return auditPayload;
      })
      .then(async (auditPayload) => {
        await this.displayCodeService?.recordAuditLog(auditPayload);
      });

    return this.findOne(user, id, false);
  }

  async getDisplayCodeHistory(user: CurrentUserPayload, id: string) {
    await this.findOne(user, id, false);
    if (!this.displayCodeService) {
      return { data: [] };
    }
    return this.displayCodeService.getHistory(
      user.organizationId,
      'DOSSIER',
      id,
    );
  }

  private hasFieldChanged(
    incoming: string | null | undefined,
    current: string | null | undefined,
  ): boolean {
    if (incoming === undefined) return false;
    return (incoming ?? null) !== (current ?? null);
  }

  private hasDateFieldChanged(
    incoming: string | Date | null | undefined,
    current: string | Date | null | undefined,
  ): boolean {
    if (incoming === undefined) return false;
    return toIsoDateOnly(incoming) !== toIsoDateOnly(current);
  }

  private async assertAssignedUsersInOrganization(
    organizationId: string,
    salesUserId?: string | null,
    operatorUserId?: string | null,
    userRepositoryOverride?: Repository<User>,
  ): Promise<void> {
    await validateDossierUserReferences({
      organizationId,
      userRepository: userRepositoryOverride ?? this.userRepository,
      salesUserId,
      operatorUserId,
    });
  }

  async remove(
    user: CurrentUserPayload,
    id: string,
    reason?: string,
  ): Promise<void> {
    const dossier = await this.findOne(user, id, false);

    // 1. Centralized deletion authorization guard
    this.dossierAccessPolicy.assertCanDelete(user, dossier, id);

    // 2. Transactional Cascade Soft-Delete & Financial Integrity Guard
    await this.dataSource.transaction(async (manager) => {
      // Financial Integrity Guard: Block deletion if actual collected money exists
      const payments = await manager.find(Payment, {
        where: { dossierId: id, organizationId: user.organizationId },
      });
      const hasRealPayment = payments.some((p) => this.isActiveRealPayment(p));
      if (hasRealPayment) {
        throw new ConflictException(
          'Không thể xóa hồ sơ đã phát sinh phiếu thu tiền thực tế. Vui lòng hủy các phiếu thu liên quan trước.',
        );
      }

      // Cascade soft-delete child estimates
      const estimates = await manager.find(Estimate, {
        where: { dossierId: id, organizationId: user.organizationId },
      });
      if (estimates && estimates.length > 0) {
        await manager.softRemove(Estimate, estimates);
      }

      // Soft-delete the dossier
      await manager.softRemove(Dossier, dossier);
    });

    // 3. Audit Logging
    await this.auditLogsService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: AuditAction.DOSSIER_DELETED,
      entityType: AuditEntityType.DOSSIER,
      entityId: id,
      beforeData: {
        ...this.auditSnapshot(dossier),
        deletionReason: reason ?? null,
      },
    });
  }

  async restore(user: CurrentUserPayload, id: string): Promise<Dossier> {
    const dossier = await this.dossierRepository
      .createQueryBuilder('dossier')
      .withDeleted()
      .where('dossier.id = :id', { id })
      .andWhere('dossier.organizationId = :organizationId', {
        organizationId: user.organizationId,
      })
      .andWhere('dossier.deletedAt IS NOT NULL')
      .getOne();

    if (!dossier) {
      throw new NotFoundException(`Không tìm thấy hồ sơ đã xóa với ID "${id}"`);
    }

    this.dossierAccessPolicy.assertCanRestore(user, dossier, id);

    await this.dataSource.transaction(async (manager) => {
      // 1. Collision check: if original code is currently taken by an active dossier
      const activeCollision = await manager.findOne(Dossier, {
        where: { organizationId: user.organizationId, code: dossier.code },
      });
      if (activeCollision && activeCollision.id !== dossier.id) {
        const baseCode = dossier.code.slice(0, 38);
        let newCode = `${baseCode}-RESTORED`;
        let suffix = 1;
        while (
          await manager.findOne(Dossier, {
            where: { organizationId: user.organizationId, code: newCode },
          })
        ) {
          newCode = `${baseCode}-RESTORED-${suffix++}`.slice(0, 50);
        }
        dossier.code = newCode;
        await manager.update(Dossier, { id: dossier.id }, { code: newCode });
      }

      // 1b. Collision check: if dossier.displayCode is taken by an active dossier
      if (dossier.displayCode) {
        const safeDisplayCode = await resolveUniqueDisplayCodeInManager(
          manager,
          Dossier,
          user.organizationId,
          dossier.displayCode,
          dossier.id,
        );
        if (safeDisplayCode !== dossier.displayCode) {
          dossier.displayCode = safeDisplayCode;
          try {
            await manager.update(
              Dossier,
              { id: dossier.id },
              { displayCode: safeDisplayCode },
            );
          } catch (err) {
            rethrowIfDisplayCodeUniqueViolation(err, safeDisplayCode, 'Hồ sơ');
            throw err;
          }
        }
      }

      // 2. Cascade recover estimates
      const estimates = await manager
        .createQueryBuilder(Estimate, 'estimate')
        .withDeleted()
        .where('estimate.dossierId = :dossierId', { dossierId: id })
        .andWhere('estimate.organizationId = :organizationId', {
          organizationId: user.organizationId,
        })
        .andWhere('estimate.deletedAt IS NOT NULL')
        .getMany();

      if (estimates.length > 0) {
        await manager.recover(Estimate, estimates);
      }

      // 3. Recover dossier
      try {
        await manager.recover(Dossier, dossier);
      } catch (err) {
        rethrowIfDisplayCodeUniqueViolation(
          err,
          dossier.displayCode || dossier.code,
          'Hồ sơ',
        );
        throw err;
      }
    });

    // 4. Audit Log
    await this.auditLogsService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: AuditAction.DOSSIER_RESTORED,
      entityType: AuditEntityType.DOSSIER,
      entityId: id,
      afterData: {
        ...this.auditSnapshot(dossier),
        restoredAt: new Date().toISOString(),
      },
    });

    return this.findOne(user, id, false);
  }

  async purge(user: CurrentUserPayload, id: string): Promise<void> {
    const dossier = await this.dossierRepository
      .createQueryBuilder('dossier')
      .withDeleted()
      .where('dossier.id = :id', { id })
      .andWhere('dossier.organizationId = :organizationId', {
        organizationId: user.organizationId,
      })
      .andWhere('dossier.deletedAt IS NOT NULL')
      .getOne();

    if (!dossier) {
      throw new NotFoundException(
        `Không tìm thấy hồ sơ trong thùng rác với ID "${id}"`,
      );
    }

    this.dossierAccessPolicy.assertCanPurge(user, dossier, id);

    // Financial Integrity Guard: Block purge if real payments exist
    const payments = await this.dataSource.getRepository(Payment).find({
      where: { dossierId: id, organizationId: user.organizationId },
    });
    const hasRealPayment = payments.some((p) => this.isActiveRealPayment(p));
    if (hasRealPayment) {
      throw new ConflictException(
        'Không thể xóa vĩnh viễn hồ sơ đã phát sinh phiếu thu tiền thực tế.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(Comment, { dossierId: id });
      await manager.delete(Estimate, {
        dossierId: id,
        organizationId: user.organizationId,
      });
      await manager.delete(Dossier, {
        id,
        organizationId: user.organizationId,
      });
    });

    await this.auditLogsService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: AuditAction.DOSSIER_PURGED,
      entityType: AuditEntityType.DOSSIER,
      entityId: id,
      beforeData: {
        ...this.auditSnapshot(dossier),
        purgedAt: new Date().toISOString(),
      },
    });
  }

  private isAdmin(user: CurrentUserPayload): boolean {
    return this.dossierAccessPolicy.isAdmin(user);
  }

  private auditSnapshot(dossier: Dossier): Record<string, unknown> {
    return {
      code: dossier.code,
      displayCode: dossier.displayCode ?? dossier.code,
      name: dossier.name,
      customerId: dossier.customerId,
      customerName: dossier.customerName ?? null,
      businessLineId: dossier.businessLineId ?? null,
      marketTypeId: dossier.marketTypeId ?? null,
      businessLineName: dossier.businessLineName ?? null,
      marketTypeName: dossier.marketTypeName ?? null,
      salesUserId: dossier.salesUserId ?? null,
      operatorUserId: dossier.operatorUserId ?? null,
      status: dossier.status,
      priority: dossier.priority,
      route: dossier.route ?? null,
      startDate: dossier.startDate ?? null,
      endDate: dossier.endDate ?? null,
      note: dossier.note ?? null,
    };
  }

  /**
   * API-COMMENT-001: Lấy danh sách bình luận của hồ sơ tour
   */
  async findComments(
    user: CurrentUserPayload,
    dossierId: string,
    queryDto?: QueryCommentDto,
  ) {
    // 1. Xác thực hồ sơ và quyền truy cập
    await this.findOne(user, dossierId, false);

    // 2. Truy vấn danh sách bình luận
    const queryBuilder = this.commentRepository
      .createQueryBuilder('comment')
      .leftJoinAndSelect('comment.user', 'user')
      .where('comment.dossierId = :dossierId', { dossierId })
      .andWhere('comment.organizationId = :organizationId', {
        organizationId: user.organizationId,
      })
      .orderBy('comment.createdAt', 'ASC');

    if (queryDto?.search) {
      queryBuilder.andWhere('comment.content ILIKE :search', {
        search: `%${queryDto.search}%`,
      });
    }

    if (queryDto?.page && queryDto?.pageSize) {
      const page = queryDto.page;
      const limit = queryDto.pageSize;
      queryBuilder.skip((page - 1) * limit).take(limit);
      const [comments, total] = await queryBuilder.getManyAndCount();

      const sanitizedComments = comments.map((c) => this.mapComment(c));
      return {
        data: sanitizedComments,
        meta: {
          page,
          pageSize: limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    }

    const comments = await queryBuilder.getMany();
    const sanitizedComments = comments.map((c) => this.mapComment(c));

    return {
      data: sanitizedComments,
    };
  }

  /**
   * API-COMMENT-002: Tạo bình luận cho hồ sơ tour
   */
  async createComment(
    user: CurrentUserPayload,
    dossierId: string,
    createCommentDto: CreateCommentDto,
  ) {
    // 1. Xác thực hồ sơ và kiểm tra trạng thái
    const dossier = await this.findOne(user, dossierId, false);
    if (dossier.status === DossierStatus.LOCKED) {
      throw new BadRequestException(
        'Không thể thêm bình luận khi hồ sơ đã bị khóa',
      );
    }

    const content = createCommentDto.content.trim();
    if (!content) {
      throw new BadRequestException('Nội dung bình luận không được để trống');
    }

    // 2. Kiểm tra parentId nếu có
    if (createCommentDto.parentId) {
      const parentComment = await this.commentRepository.findOne({
        where: {
          id: createCommentDto.parentId,
          dossierId,
          organizationId: user.organizationId,
        },
      });

      if (!parentComment) {
        throw new NotFoundException(
          'Không tìm thấy bình luận gốc (parent comment)',
        );
      }
    }

    // 3. Tạo và lưu entity comment
    const comment = this.commentRepository.create({
      organizationId: user.organizationId,
      dossierId,
      userId: user.id,
      content,
      parentId: createCommentDto.parentId || undefined,
    });

    const savedComment = await this.commentRepository.save(comment);

    // 4. Lấy chi tiết comment kèm thông tin user và ẩn dữ liệu nhạy cảm
    const commentWithUser = await this.commentRepository.findOne({
      where: { id: savedComment.id, organizationId: user.organizationId },
      relations: { user: true },
    });

    const result = this.mapComment(commentWithUser || savedComment);

    if (this.notificationsService) {
      try {
        const linkUrl = `/dossiers/${dossierId}`;
        const snippet =
          content.length > 80 ? `${content.slice(0, 80)}...` : content;
        const notifiedUserIds = new Set<string>();

        if (createCommentDto.parentId) {
          const parentComment = await this.commentRepository.findOne({
            where: {
              id: createCommentDto.parentId,
              organizationId: user.organizationId,
            },
          });
          if (parentComment && parentComment.userId !== user.id) {
            notifiedUserIds.add(parentComment.userId);
            await dispatchNotifications(
              this.notificationsService,
              {
                organizationId: user.organizationId,
                userIds: [parentComment.userId],
                excludeUserId: user.id,
                title: `Phản hồi mới trong hồ sơ ${dossier.code}`,
                content: `${user.fullName || 'Đồng nghiệp'} đã phản hồi: "${snippet}"`,
                type: 'DOSSIER',
                linkUrl,
                metadata: { dossierId, commentId: savedComment.id },
                contextLabel: `phản hồi bình luận hồ sơ ${dossierId}`,
              },
              this.logger,
            );
          }
        }

        const stakeholders = [dossier.salesUserId, dossier.operatorUserId].filter(
          (id): id is string => Boolean(id && !notifiedUserIds.has(id)),
        );
        await dispatchNotifications(
          this.notificationsService,
          {
            organizationId: user.organizationId,
            userIds: stakeholders,
            excludeUserId: user.id,
            title: `Bình luận mới trong hồ sơ ${dossier.code}`,
            content: `${user.fullName || 'Đồng nghiệp'}: "${snippet}"`,
            type: 'DOSSIER',
            linkUrl,
            metadata: { dossierId, commentId: savedComment.id },
            contextLabel: `bình luận hồ sơ ${dossierId}`,
          },
          this.logger,
        );
      } catch (err) {
        this.logger.error(
          `Lỗi gửi thông báo bình luận hồ sơ ${dossierId}: ${err?.message}`,
        );
      }
    }

    return {
      data: result,
    };
  }

  private isActiveRealPayment(
    payment: Pick<Payment, 'status' | 'amount'>,
  ): boolean {
    return (
      payment.status !== PaymentStatus.CANCELLED && Number(payment.amount) > 0
    );
  }

  private async hydrateListMetadata(
    organizationId: string,
    items: Dossier[],
  ): Promise<void> {
    const dossierIds = items.map((dossier) => dossier.id).filter(Boolean);
    const paidDossierIds = new Set<string>();

    if (dossierIds.length > 0) {
      try {
        const payments = await this.dataSource.getRepository(Payment).find({
          where: { organizationId, dossierId: In(dossierIds) },
          select: { dossierId: true, status: true, amount: true },
        });
        for (const payment of payments || []) {
          if (this.isActiveRealPayment(payment)) {
            paidDossierIds.add(payment.dossierId);
          }
        }
      } catch (err) {
        this.logger.warn(
          `Không thể kiểm tra trạng thái phiếu thu cho danh sách hồ sơ: ${(err as Error)?.message}`,
        );
      }
    }

    items.forEach((dossier) => {
      dossier.salesUser = toPublicUser(
        dossier.salesUser,
      ) as typeof dossier.salesUser;
      dossier.operatorUser = toPublicUser(
        dossier.operatorUser,
      ) as typeof dossier.operatorUser;
      (dossier as Dossier & { hasPayments?: boolean }).hasPayments =
        paidDossierIds.has(dossier.id);
    });
  }

  private mapComment(comment: Comment) {
    return {
      id: comment.id,
      organizationId: comment.organizationId,
      dossierId: comment.dossierId,
      userId: comment.userId,
      content: comment.content,
      parentId: comment.parentId ?? null,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
      ...(comment.user
        ? {
            user: {
              id: comment.user.id,
              fullName: comment.user.fullName,
              email: comment.user.email,
              avatarUrl: comment.user.avatarUrl,
            },
          }
        : {}),
    };
  }
}
