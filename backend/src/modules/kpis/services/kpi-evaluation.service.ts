import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, In, Repository } from 'typeorm';
import {
  TenantScopedRepositoryType,
  createTenantScopedRepository,
} from '../../../common/tenant';
import {
  KpiCalculationMode,
  KpiCrmFormula,
  KpiPeriodType,
  KpiTargetSource,
} from '../../../common/enums';
import {
  DEFAULT_BUSINESS_TIMEZONE,
  resolveCalendarBounds,
} from '../../../common/utils/period-range.util';
import { UploadFileOptions } from '../../../shared/storage/storage.service';
import { AttachmentsService } from '../../attachments/attachments.service';
import {
  ATTACHMENT_ENTITY_TYPES,
  AttachmentSummary,
} from '../../attachments/attachments.constants';
import { Customer } from '../../customers/entities/customer.entity';
import { Dossier } from '../../dossiers/entities/dossier.entity';
import { Estimate } from '../../estimates/entities/estimate.entity';
import { FinancialReadModelService } from '../../financials/financial-read-model.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { User } from '../../users/entities/user.entity';
import { CompleteKpiTargetDto } from '../dto/complete-kpi-target.dto';
import { UpdateManualKpiActualDto } from '../dto/manual-kpi-result.dto';
import { QueryKpisDto } from '../dto/query-kpis.dto';
import { QueryMyKpiDto } from '../dto/query-my-kpi.dto';
import { KpiCompletionLogEntry, KpiResult } from '../entities/kpi-result.entity';
import { KpiTarget } from '../entities/kpi-target.entity';
import { assertSafeKpiNumber } from '../kpi-bounds.constants';
import {
  KpiAccessContext,
  KpiMetricMetaSummary,
  assertDepartmentKpiScope,
  assertValidKpiActor,
  calculateKpiAchievementRate,
  countCompletionLogAttachments,
  findAndLockKpiTarget,
  findExistingResultForTarget,
  formatKpiMetricLabel,
  formatKpiTargetValue,
  getKpiReadScope,
  getKpiWriteScope,
  getWonDossierStatuses,
  hasRepoMethod,
  isPgUniqueViolation,
  mapKpiTarget,
  resolveKpiPeriodDates,
  resolveTargetEvaluationMeta,
  runInKpiTransaction,
  wrapOptionalTenantRepo,
} from '../kpi-policy.helper';
import {
  applyCustomerScopeFilters,
  applyDossierScopeFilters,
  applySupplierScopeFilters,
} from '../kpi-scoped-filter.helper';
import {
  KpiScopeFilters,
  computeScopeKey,
  resolveEffectiveScopeFilters,
} from '../types/kpi-scope-filters';
import { KpiCatalogService } from './kpi-catalog.service';
import { KpiTargetService } from './kpi-target.service';

@Injectable()
export class KpiEvaluationService {
  private readonly logger = new Logger(KpiEvaluationService.name);
  private readonly targetRepository: TenantScopedRepositoryType<KpiTarget>;
  private readonly resultRepository: TenantScopedRepositoryType<KpiResult>;
  private readonly dossierRepository: TenantScopedRepositoryType<Dossier>;
  private readonly userRepository: TenantScopedRepositoryType<User>;
  private readonly customerRepository?: TenantScopedRepositoryType<Customer>;
  private readonly supplierRepository?: TenantScopedRepositoryType<Supplier>;

  constructor(
    @InjectRepository(KpiTarget)
    rawTargetRepository: Repository<KpiTarget>,
    @InjectRepository(KpiResult)
    rawResultRepository: Repository<KpiResult>,
    @InjectRepository(Dossier)
    rawDossierRepository: Repository<Dossier>,
    @InjectRepository(User)
    rawUserRepository: Repository<User>,
    private readonly financialReadModel: FinancialReadModelService,
    private readonly catalogService: KpiCatalogService,
    private readonly targetService: KpiTargetService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
    @Optional()
    @InjectRepository(Customer)
    rawCustomerRepository?: Repository<Customer>,
    @Optional()
    @InjectRepository(Supplier)
    rawSupplierRepository?: Repository<Supplier>,
    @Optional()
    private readonly attachmentsService?: AttachmentsService,
    @Optional()
    private readonly dataSource?: DataSource,
  ) {
    this.targetRepository = createTenantScopedRepository(rawTargetRepository);
    this.resultRepository = createTenantScopedRepository(rawResultRepository);
    this.dossierRepository = createTenantScopedRepository(rawDossierRepository);
    this.userRepository = createTenantScopedRepository(rawUserRepository);
    this.customerRepository = wrapOptionalTenantRepo(rawCustomerRepository);
    this.supplierRepository = wrapOptionalTenantRepo(rawSupplierRepository);
  }

  async findMyKpi(
    organizationId: string,
    userId: string,
    queryDto: QueryMyKpiDto,
  ) {
    const periodType = queryDto.periodType || KpiPeriodType.MONTHLY;
    const { periodStart, periodEnd } = resolveKpiPeriodDates(
      periodType,
      queryDto.periodStart,
      queryDto.periodEnd,
      queryDto.date,
    );

    const targets = await this.targetRepository.find({
      where: {
        organizationId,
        userId,
        periodType,
        periodStart,
        periodEnd,
      },
    });

    const data = await this.evaluateTargetsWithLiveResults(
      organizationId,
      targets,
      periodType,
      periodStart,
      periodEnd,
    );

    return {
      data,
      meta: {
        page: 1,
        pageSize: data.length,
        total: data.length,
        totalPages: data.length > 0 ? 1 : 0,
      },
    };
  }

  async findAllKpis(
    organizationId: string,
    queryDto: QueryKpisDto,
    access?: KpiAccessContext,
  ) {
    return this.findKpis(organizationId, queryDto, access, false);
  }

  async findSalesKpis(
    organizationId: string,
    queryDto: QueryKpisDto,
    access?: KpiAccessContext,
  ) {
    return this.findKpis(organizationId, queryDto, access, true);
  }

  private async findKpis(
    organizationId: string,
    queryDto: QueryKpisDto,
    access: KpiAccessContext | undefined,
    salesOnly: boolean,
  ) {
    const periodType = queryDto.periodType || KpiPeriodType.MONTHLY;
    const { periodStart, periodEnd } = resolveKpiPeriodDates(
      periodType,
      queryDto.periodStart,
      queryDto.periodEnd,
    );

    const query = this.targetRepository
      .createQueryBuilder('target')
      .leftJoinAndSelect('target.user', 'user')
      .where('target.organizationId = :organizationId', { organizationId })
      .andWhere('target.periodType = :periodType', { periodType })
      .andWhere('target.periodStart = :periodStart', { periodStart })
      .andWhere('target.periodEnd = :periodEnd', { periodEnd });

    if (salesOnly) {
      query.innerJoin(
        'user.roles',
        'salesRole',
        'salesRole.code = :salesRoleCode',
        { salesRoleCode: 'SALES' },
      );
    }

    const { canViewAll, canViewTeam } = getKpiReadScope(access);

    if (queryDto.userId && canViewTeam) {
      query.andWhere('target.userId = :filterUserId', {
        filterUserId: queryDto.userId,
      });
    }

    if (!canViewAll && canViewTeam) {
      if (access?.departmentId) {
        query.andWhere('user.departmentId = :accessDepartmentId', {
          accessDepartmentId: access.departmentId,
        });
      } else if (access?.userId) {
        // Fail closed to own KPI records when team manager lacks departmentId
        query.andWhere('target.userId = :accessUserId', {
          accessUserId: access.userId,
        });
      } else {
        query.andWhere('1 = 0');
      }
    } else if (!canViewTeam && access?.userId) {
      query.andWhere('target.userId = :accessUserId', {
        accessUserId: access.userId,
      });
    }
    if (queryDto.departmentId) {
      query.andWhere('user.departmentId = :departmentId', {
        departmentId: queryDto.departmentId,
      });
    }

    const page = queryDto.page || 1;
    const pageSize = queryDto.pageSize || 20;
    const skip = (page - 1) * pageSize;

    query.skip(skip).take(pageSize).orderBy('target.createdAt', 'DESC');

    const [items, total] = await query.getManyAndCount();

    const data = await this.evaluateTargetsWithLiveResults(
      organizationId,
      items,
      periodType,
      periodStart,
      periodEnd,
    );

    return {
      data,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async syncLiveKpisForSalesUser(
    organizationId: string,
    salesUserId: string,
    referenceDates: Array<Date | string | undefined> = [],
  ) {
    const rawDates = referenceDates.length > 0 ? referenceDates : [new Date()];
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: DEFAULT_BUSINESS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const activeDates = Array.from(
      new Set(
        rawDates
          .filter((value): value is Date | string => Boolean(value))
          .map((value) => new Date(value))
          .filter((date) => !Number.isNaN(date.getTime()))
          .map((date) => formatter.format(date)),
      ),
    );
    if (activeDates.length === 0) {
      activeDates.push(formatter.format(new Date()));
    }

    const targets = await this.targetRepository.find({
      where: { organizationId, userId: salesUserId },
    });

    const activeTargets = targets.filter((target) =>
      activeDates.some(
        (activeDate) =>
          target.periodStart <= activeDate && target.periodEnd >= activeDate,
      ),
    );

    if (activeTargets.length === 0) {
      return;
    }

    const targetsByPeriod = new Map<string, KpiTarget[]>();
    for (const target of activeTargets) {
      const periodKey = `${target.periodType}:${target.periodStart}:${target.periodEnd}`;
      const bucket = targetsByPeriod.get(periodKey) || [];
      bucket.push(target);
      targetsByPeriod.set(periodKey, bucket);
    }

    for (const groupTargets of targetsByPeriod.values()) {
      const sample = groupTargets[0];
      await this.evaluateTargetsWithLiveResults(
        organizationId,
        groupTargets,
        sample.periodType,
        sample.periodStart,
        sample.periodEnd,
      );
    }
  }

  async recordManualActual(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    dto: UpdateManualKpiActualDto,
  ) {
    const hasActual = dto.actualValue !== undefined;
    const hasIncrement = dto.incrementBy !== undefined;
    if (!hasActual && !hasIncrement) {
      throw new BadRequestException(
        'Vui lòng nhập giá trị thực tế mới hoặc mức cộng thêm',
      );
    }
    if (hasActual && hasIncrement) {
      throw new BadRequestException(
        'Chỉ truyền actualValue hoặc incrementBy, không truyền đồng thời cả hai',
      );
    }

    const validatedInput = hasActual
      ? assertSafeKpiNumber(dto.actualValue, 'Giá trị thực tế', { min: 0 })
      : assertSafeKpiNumber(dto.incrementBy, 'Giá trị cộng thêm', {
          min: 0.01,
        });

    const { response, target, def, actualValue, achievementRate } =
      await runInKpiTransaction(
        this.dataSource,
        this.targetRepository,
        this.resultRepository,
        async ({ targetRepo, resultRepo, isTransactional }) => {
          const { target, def, scopeHash, calculationMode } =
            await this.resolveAuthorizedManageTarget(
              organizationId,
              targetId,
              actor,
              'Chỉ quản lý mới có quyền cập nhật số liệu KPI thủ công',
              targetRepo,
              isTransactional,
            );

          if (calculationMode !== KpiCalculationMode.MANUAL) {
            throw new BadRequestException(
              'Chỉ các KPI chế độ Nhập tay (MANUAL) mới cho phép cập nhật số thực tế thủ công',
            );
          }

          const existingResult = await findExistingResultForTarget(
            resultRepo,
            organizationId,
            target,
            scopeHash,
            isTransactional,
          );
          if (existingResult?.isLocked) {
            throw new ConflictException('KPI đã khóa và không thể cập nhật');
          }

          const currentActual = Number(existingResult?.actualValue ?? 0);
          const nextActual = hasActual
            ? validatedInput
            : assertSafeKpiNumber(
                Number((currentActual + validatedInput).toFixed(2)),
                'Giá trị thực tế KPI',
                { min: 0 },
              );
          const achievementRate = calculateKpiAchievementRate(
            nextActual,
            target.targetValue,
          );

          const saved = await this.saveResultWithConflictRecovery({
            organizationId,
            targetId: target.id,
            existingResult,
            userId: target.userId,
            metricCode: target.metricCode,
            periodType: target.periodType,
            periodStart: target.periodStart,
            periodEnd: target.periodEnd,
            actualValue: nextActual,
            achievementRate,
            resultRepo,
            requireUnlocked: true,
          });

          return {
            target,
            def,
            actualValue: Number(saved.actualValue),
            achievementRate: Number(saved.achievementRate),
            response: {
              data: {
                target: mapKpiTarget(target, def),
                actualValue: Number(saved.actualValue),
                achievementRate: Number(saved.achievementRate),
                isLocked: Boolean(saved.isLocked),
              },
              meta: {},
            },
          };
        },
      );

    if (
      this.notificationsService &&
      target.userId &&
      target.userId !== actor.userId
    ) {
      const metricLabel = formatKpiMetricLabel(target.metricCode, def);
      const formattedActual = formatKpiTargetValue(
        target.metricCode,
        actualValue,
        def,
      );
      const formattedTarget = formatKpiTargetValue(
        target.metricCode,
        target.targetValue,
        def,
      );
      try {
        await this.notificationsService.notify({
          organizationId,
          userId: target.userId,
          title: `Cập nhật kết quả KPI: ${metricLabel}`,
          content: `${actor.fullName || 'Quản lý'} đã cập nhật kết quả KPI ${metricLabel} của bạn thành ${formattedActual} / ${formattedTarget} (${achievementRate}%).`,
          type: 'KPI',
          linkUrl: '/kpi',
          metadata: {
            targetId: target.id,
            metricCode: target.metricCode,
            actualValue,
            achievementRate,
            action: 'MANUAL_ACTUAL_UPDATED',
          },
        });
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Không thể gửi thông báo cập nhật KPI thủ công tới ${target.userId}: ${reason}`,
        );
      }
    }

    return response;
  }

  async toggleResultLock(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    isLocked: boolean,
  ) {
    return runInKpiTransaction(
      this.dataSource,
      this.targetRepository,
      this.resultRepository,
      async ({ targetRepo, resultRepo, isTransactional }) => {
        const {
          target,
          def,
          effectiveFilters,
          scopeHash,
          calculationMode,
          formulaKey,
        } = await this.resolveAuthorizedManageTarget(
          organizationId,
          targetId,
          actor,
          'Chỉ quản lý mới có quyền khóa hoặc mở khóa kỳ KPI',
          targetRepo,
          isTransactional,
        );

        const existingResult = await findExistingResultForTarget(
          resultRepo,
          organizationId,
          target,
          scopeHash,
          isTransactional,
        );

        let actualValue = Number(existingResult?.actualValue ?? 0);
        if (
          isLocked &&
          !existingResult?.isLocked &&
          calculationMode === KpiCalculationMode.AUTO_CRM &&
          formulaKey
        ) {
          actualValue = await this.evaluateLiveMetric(
            organizationId,
            target.userId,
            formulaKey,
            target.periodStart,
            target.periodEnd,
            new Map(),
            effectiveFilters,
            scopeHash,
          );
        }

        const achievementRate = calculateKpiAchievementRate(
          actualValue,
          target.targetValue,
        );

        const saved = await this.saveResultWithConflictRecovery({
          organizationId,
          targetId: target.id,
          existingResult,
          userId: target.userId,
          metricCode: target.metricCode,
          periodType: target.periodType,
          periodStart: target.periodStart,
          periodEnd: target.periodEnd,
          actualValue,
          achievementRate,
          isLocked,
          resultRepo,
          requireUnlocked: false,
        });

        return {
          data: {
            target: mapKpiTarget(target, def),
            actualValue: Number(saved.actualValue),
            achievementRate: Number(saved.achievementRate),
            isLocked: Boolean(saved.isLocked),
          },
          meta: {},
        };
      },
    );
  }

  private async rollbackUploadedLogAttachments(
    organizationId: string,
    logId: string,
  ): Promise<void> {
    if (!this.attachmentsService) {
      return;
    }
    await this.attachmentsService
      .rollbackEntityAttachments(
        organizationId,
        ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
        logId,
      )
      .catch((rollbackError) => {
        this.logger.warn(
          `Failed to roll back KPI completion attachments for logId=${logId}: ${(rollbackError as Error).message}`,
        );
      });
  }

  private async executeTaskCompletionTransaction<T>(
    organizationId: string,
    work: (ctx: {
      targetRepo: Repository<KpiTarget>;
      resultRepo: Repository<KpiResult>;
      isTransactional: boolean;
      trackUploadedLogId: (logId: string) => void;
    }) => Promise<T>,
  ): Promise<T> {
    let uploadedLogId: string | null = null;
    try {
      return await runInKpiTransaction(
        this.dataSource,
        this.targetRepository,
        this.resultRepository,
        (ctx) =>
          work({
            ...ctx,
            trackUploadedLogId: (logId: string) => {
              uploadedLogId = logId;
            },
          }),
      );
    } catch (error) {
      if (uploadedLogId) {
        await this.rollbackUploadedLogAttachments(organizationId, uploadedLogId);
      }
      throw error;
    }
  }

  async completeKpiTarget(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    dto: CompleteKpiTargetDto,
    files?: UploadFileOptions[],
  ) {
    assertValidKpiActor(actor);
    if (dto.incrementBy !== undefined) {
      assertSafeKpiNumber(dto.incrementBy, 'Bước tăng tiến độ', { min: 0.01 });
    }

    const result = await this.executeTaskCompletionTransaction(
      organizationId,
      async ({ targetRepo, resultRepo, isTransactional, trackUploadedLogId }) => {
        const target = await findAndLockKpiTarget(
          targetRepo,
          this.userRepository,
          organizationId,
          targetId,
          isTransactional,
        );
        if (!target) {
          throw new NotFoundException('Không tìm thấy KPI target');
        }
        if (target.userId !== actor.userId) {
          throw new ForbiddenException(
            'Chỉ nhân sự được giao KPI này mới có thể bấm Hoàn tất',
          );
        }

        const completed = await this.applyTaskDrivenCompletion(
          organizationId,
          target,
          actor,
          {
            incrementBy: dto.incrementBy,
            note: dto.note,
            source: 'ONE_CLICK',
            files,
            resultRepo,
            isTransactional,
            trackUploadedLogId,
          },
        );
        if (!completed) {
          throw new BadRequestException(
            'Chỉ các KPI theo công việc / hoàn tất (TASK_DRIVEN) mới hỗ trợ Hoàn tất trực tiếp',
          );
        }
        return completed;
      },
    );

    if (result.pendingNotification) {
      await this.notifyKpiTaskCompletion(
        organizationId,
        result.pendingNotification.target,
        actor,
        result.pendingNotification.details,
      );
    }

    return result.response;
  }

  async recordTaskLinkedCompletion(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    options: { taskId: string; taskTitle: string; note?: string },
  ) {
    const result = await this.executeTaskCompletionTransaction(
      organizationId,
      async ({ targetRepo, resultRepo, isTransactional, trackUploadedLogId }) => {
        const target = await this.targetService.assertActorCanRecordTaskLinkedCompletion(
          organizationId,
          targetId,
          actor,
          targetRepo,
          isTransactional,
        );
        if (!target) {
          return null;
        }

        return this.applyTaskDrivenCompletion(organizationId, target, actor, {
          incrementBy: 1,
          note: options.note,
          source: 'TASK',
          taskId: options.taskId,
          taskTitle: options.taskTitle,
          allowNonTaskDriven: false,
          resultRepo,
          isTransactional,
          trackUploadedLogId,
        });
      },
    );

    if (!result) {
      return null;
    }

    if (result.pendingNotification) {
      await this.notifyKpiTaskCompletion(
        organizationId,
        result.pendingNotification.target,
        actor,
        result.pendingNotification.details,
      );
    }

    return result.response;
  }

  async calculateLiveDossierCount(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
    filters?: KpiScopeFilters | null,
  ): Promise<number> {
    const { startUtc, endUtc } = resolveCalendarBounds(start, end);
    const statuses = getWonDossierStatuses(filters);
    const qb = this.dossierRepository
      .createQueryBuilder('dossier')
      .where('dossier.salesUserId = :userId', { userId })
      .andWhere('dossier.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.status IN (:...statuses)', { statuses })
      .andWhere('dossier.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      });

    applyDossierScopeFilters(qb, 'dossier', {
      ...filters,
      dossierStatuses: undefined,
    });

    return qb.getCount();
  }

  buildScopedSupplierQueryBuilder(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
    filters?: KpiScopeFilters | null,
    includeTypeRelation = false,
  ) {
    const { startUtc, endUtc } = resolveCalendarBounds(start, end);
    const qb = this.supplierRepository!.createQueryBuilder('supplier');
    if (includeTypeRelation) {
      qb.leftJoinAndSelect('supplier.supplierType', 'supplierType');
    }
    qb.where('supplier.organizationId = :organizationId', { organizationId })
      .andWhere('supplier.assignedSalesId = :userId', { userId })
      .andWhere('supplier.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      });

    applySupplierScopeFilters(qb, 'supplier', filters);
    return qb;
  }

  private async evaluateTargetsWithLiveResults(
    organizationId: string,
    targets: KpiTarget[],
    periodType: KpiPeriodType,
    periodStart: string,
    periodEnd: string,
  ) {
    if (targets.length === 0) {
      return [];
    }

    const uniqueUserIds = Array.from(new Set(targets.map((t) => t.userId)));

    const batchResults = hasRepoMethod(this.resultRepository, 'find')
      ? await this.resultRepository.find({
          where: {
            organizationId,
            userId:
              uniqueUserIds.length === 1
                ? uniqueUserIds[0]
                : In(uniqueUserIds),
            periodType,
            periodStart,
            periodEnd,
          },
        })
      : undefined;

    const buildTargetCacheKey = (
      userId: string,
      metricCode: string,
      pType: KpiPeriodType,
      pStart: string,
      pEnd: string,
      scopeHash = '',
    ) => `${userId}:${metricCode}:${pType}:${pStart}:${pEnd}:${scopeHash}`;

    const metricMap = await this.catalogService.getMetricDefinitionsMap(
      organizationId,
    );

    const resultByTargetId = new Map<string, KpiResult>();
    const legacyResultMap = new Map<string, KpiResult>();
    if (Array.isArray(batchResults)) {
      for (const row of batchResults) {
        if (row.targetId) {
          resultByTargetId.set(row.targetId, row);
        } else {
          legacyResultMap.set(
            buildTargetCacheKey(
              row.userId,
              row.metricCode,
              row.periodType,
              row.periodStart,
              row.periodEnd,
              '',
            ),
            row,
          );
        }
      }
    }

    const primaryTargetByKey = new Map<
      string,
      {
        target: KpiTarget;
        effectiveFilters: KpiScopeFilters | null;
        scopeHash: string;
        legacyKey: string;
      }
    >();
    const targetGroupKey = new Map<string, string>();
    for (const target of targets) {
      const def = metricMap.get(target.metricCode);
      const effectiveFilters = resolveEffectiveScopeFilters(
        target.scopeFilters,
        def?.scopeFilters,
      );
      const scopeHash = computeScopeKey(effectiveFilters);
      const isAutoCrm =
        resolveTargetEvaluationMeta(target.metricCode, def).calculationMode ===
        KpiCalculationMode.AUTO_CRM;
      const baseKey = buildTargetCacheKey(
        target.userId,
        target.metricCode,
        periodType,
        periodStart,
        periodEnd,
        scopeHash,
      );
      const key = isAutoCrm ? baseKey : `${baseKey}:${target.id}`;
      targetGroupKey.set(target.id, key);
      const existing = primaryTargetByKey.get(key);
      const existingSource =
        existing?.target.source || KpiTargetSource.COMPANY_ASSIGNED;
      const targetSource = target.source || KpiTargetSource.COMPANY_ASSIGNED;
      if (
        !existing ||
        (existingSource === KpiTargetSource.SELF_SET &&
          targetSource === KpiTargetSource.COMPANY_ASSIGNED)
      ) {
        primaryTargetByKey.set(key, {
          target,
          effectiveFilters,
          scopeHash,
          legacyKey: baseKey,
        });
      }
    }

    const hasUnlockedSiblingByKey = new Map<string, boolean>();
    for (const target of targets) {
      const key = targetGroupKey.get(target.id);
      if (!key) continue;
      const primaryId = primaryTargetByKey.get(key)?.target.id;
      if (target.id === primaryId) continue;
      const ownResult = resultByTargetId.get(target.id);
      if (!ownResult?.isLocked) {
        hasUnlockedSiblingByKey.set(key, true);
      }
    }

    const lockedTargetActualById = new Map<string, number>();
    const financialTotalsCache = new Map<
      string,
      { revenueNet: number; profit: number }
    >();
    const syncedStateByKey = new Map<
      string,
      { actualValue: number; isLocked: boolean }
    >();

    for (const [
      key,
      { target: primaryTarget, effectiveFilters, scopeHash, legacyKey },
    ] of primaryTargetByKey.entries()) {
      let existingResult =
        resultByTargetId.get(primaryTarget.id) ??
        (scopeHash === '' ? legacyResultMap.get(legacyKey) : undefined);
      if (
        !existingResult &&
        hasRepoMethod(this.resultRepository, 'findOne') &&
        (!Array.isArray(batchResults) || batchResults.length === 0)
      ) {
        existingResult = await findExistingResultForTarget(
          this.resultRepository,
          organizationId,
          primaryTarget,
          scopeHash,
        );
      }

      const def = metricMap.get(primaryTarget.metricCode);
      const { calculationMode, formulaKey } = resolveTargetEvaluationMeta(
        primaryTarget.metricCode,
        def,
      );

      if (existingResult?.isLocked) {
        lockedTargetActualById.set(
          primaryTarget.id,
          Number(existingResult.actualValue || 0),
        );
        if (
          hasUnlockedSiblingByKey.get(key) &&
          calculationMode === KpiCalculationMode.AUTO_CRM &&
          formulaKey
        ) {
          const siblingLiveActual = await this.evaluateLiveMetric(
            organizationId,
            primaryTarget.userId,
            formulaKey,
            periodStart,
            periodEnd,
            financialTotalsCache,
            effectiveFilters,
            scopeHash,
          );
          syncedStateByKey.set(key, {
            actualValue: siblingLiveActual,
            isLocked: false,
          });
        } else {
          syncedStateByKey.set(key, {
            actualValue: Number(existingResult.actualValue || 0),
            isLocked: true,
          });
        }
        continue;
      }

      if (calculationMode !== KpiCalculationMode.AUTO_CRM || !formulaKey) {
        syncedStateByKey.set(key, {
          actualValue: Number(existingResult?.actualValue ?? 0),
          isLocked: false,
        });
        continue;
      }

      const actualValue = await this.evaluateLiveMetric(
        organizationId,
        primaryTarget.userId,
        formulaKey,
        periodStart,
        periodEnd,
        financialTotalsCache,
        effectiveFilters,
        scopeHash,
      );

      const primaryAchievementRate = calculateKpiAchievementRate(
        actualValue,
        primaryTarget.targetValue,
      );

      let savedResult = existingResult;
      try {
        savedResult = await this.saveResultWithConflictRecovery({
          organizationId,
          targetId: primaryTarget.id,
          existingResult,
          userId: primaryTarget.userId,
          metricCode: primaryTarget.metricCode,
          periodType,
          periodStart,
          periodEnd,
          actualValue,
          achievementRate: primaryAchievementRate,
          requireUnlocked: true,
          throwOnLockedConflict: false,
        });
      } catch (err) {
        if (!(err instanceof ConflictException)) {
          throw err;
        }
        const reloaded = await findExistingResultForTarget(
          this.resultRepository,
          organizationId,
          primaryTarget,
          scopeHash,
        );
        if (reloaded) {
          savedResult = reloaded;
        }
      }

      syncedStateByKey.set(key, {
        actualValue: Number(savedResult?.actualValue ?? actualValue),
        isLocked: Boolean(savedResult?.isLocked),
      });
    }

    return targets.map((target) => {
      const def = metricMap.get(target.metricCode);
      const { calculationMode } = resolveTargetEvaluationMeta(
        target.metricCode,
        def,
      );
      const isAutoCrm = calculationMode === KpiCalculationMode.AUTO_CRM;
      const ownResult = resultByTargetId.get(target.id);
      const key =
        targetGroupKey.get(target.id) ??
        buildTargetCacheKey(
          target.userId,
          target.metricCode,
          periodType,
          periodStart,
          periodEnd,
          computeScopeKey(
            resolveEffectiveScopeFilters(
              target.scopeFilters,
              def?.scopeFilters,
            ),
          ),
        );
      const syncedState = syncedStateByKey.get(key) ?? {
        actualValue: 0,
        isLocked: false,
      };
      const primaryTargetId = primaryTargetByKey.get(key)?.target.id;
      const lockedPrimarySnapshot = lockedTargetActualById.get(target.id);
      const state =
        ownResult?.isLocked || lockedPrimarySnapshot !== undefined
          ? {
              actualValue: Number(
                ownResult?.actualValue ?? lockedPrimarySnapshot ?? 0,
              ),
              isLocked: true,
            }
          : isAutoCrm
            ? {
                actualValue: syncedState.actualValue,
                isLocked:
                  primaryTargetId === target.id
                    ? Boolean(ownResult?.isLocked ?? syncedState.isLocked)
                    : false,
              }
            : ownResult
              ? {
                  actualValue: Number(ownResult.actualValue || 0),
                  isLocked: Boolean(ownResult.isLocked),
                }
              : syncedState;
      const achievementRate = calculateKpiAchievementRate(
        state.actualValue,
        target.targetValue,
      );

      const attachmentCount = countCompletionLogAttachments(
        ownResult?.completionLogs,
      );

      return {
        target: mapKpiTarget(target, def),
        actualValue: state.actualValue,
        achievementRate,
        isLocked: state.isLocked,
        ...(attachmentCount > 0 ? { attachmentCount } : {}),
      };
    });
  }

  private async resolveAuthorizedManageTarget(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    deniedMessage: string,
    targetRepo: Repository<KpiTarget>,
    isTransactional: boolean,
  ) {
    assertValidKpiActor(actor);
    const { isGlobalManager, isManager } = getKpiWriteScope(actor);
    if (!isManager) {
      throw new ForbiddenException(deniedMessage);
    }

    const target = await findAndLockKpiTarget(
      targetRepo,
      this.userRepository,
      organizationId,
      targetId,
      isTransactional,
    );
    if (!target) {
      throw new NotFoundException('Không tìm thấy KPI target');
    }

    const targetUser =
      target.user ||
      (await this.targetService.ensureSalesUser(organizationId, target.userId));
    assertDepartmentKpiScope(isGlobalManager, isManager, actor, targetUser);

    const metricMap = await this.catalogService.getMetricDefinitionsMap(
      organizationId,
    );
    const def = metricMap.get(target.metricCode);
    const effectiveFilters = resolveEffectiveScopeFilters(
      target.scopeFilters,
      def?.scopeFilters,
    );
    const scopeHash = computeScopeKey(effectiveFilters);
    const { calculationMode, formulaKey } = resolveTargetEvaluationMeta(
      target.metricCode,
      def,
    );

    return {
      target,
      def,
      effectiveFilters,
      scopeHash,
      calculationMode,
      formulaKey,
    };
  }

  private async applyTaskDrivenCompletion(
    organizationId: string,
    target: KpiTarget,
    actor: KpiAccessContext,
    params: {
      incrementBy?: number;
      note?: string;
      source: 'ONE_CLICK' | 'TASK';
      taskId?: string;
      taskTitle?: string;
      allowNonTaskDriven?: boolean;
      files?: UploadFileOptions[];
      resultRepo?: Repository<KpiResult>;
      isTransactional?: boolean;
      trackUploadedLogId?: (logId: string) => void;
    },
  ) {
    const resultRepo = params.resultRepo ?? this.resultRepository;
    const isTransactional = Boolean(params.isTransactional);
    const metricMap = await this.catalogService.getMetricDefinitionsMap(
      organizationId,
    );
    const def = metricMap.get(target.metricCode);
    const { calculationMode } = resolveTargetEvaluationMeta(
      target.metricCode,
      def,
    );

    if (calculationMode !== KpiCalculationMode.TASK_DRIVEN) {
      if (params.allowNonTaskDriven === false) {
        return null;
      }
      throw new BadRequestException(
        'Chỉ các KPI theo công việc / hoàn tất (TASK_DRIVEN) mới hỗ trợ Hoàn tất trực tiếp',
      );
    }

    const effectiveFilters = resolveEffectiveScopeFilters(
      target.scopeFilters,
      def?.scopeFilters,
    );
    const scopeHash = computeScopeKey(effectiveFilters);
    const existingResult = await findExistingResultForTarget(
      resultRepo,
      organizationId,
      target,
      scopeHash,
      isTransactional,
    );
    if (existingResult?.isLocked) {
      throw new ConflictException('KPI đã khóa và không thể cập nhật');
    }

    const existingLogs = Array.isArray(existingResult?.completionLogs)
      ? existingResult.completionLogs
      : [];
    if (
      params.source === 'TASK' &&
      params.taskId &&
      existingLogs.some(
        (entry) => entry.source === 'TASK' && entry.taskId === params.taskId,
      )
    ) {
      return {
        response: {
          data: {
            target: mapKpiTarget(target, def),
            actualValue: Number(existingResult?.actualValue ?? 0),
            achievementRate: Number(existingResult?.achievementRate ?? 0),
            isLocked: Boolean(existingResult?.isLocked),
          },
          meta: { deduplicated: true },
        },
        pendingNotification: null,
      };
    }

    const currentActual = Number(existingResult?.actualValue ?? 0);
    const step =
      params.incrementBy !== undefined
        ? assertSafeKpiNumber(params.incrementBy, 'Bước tăng tiến độ', {
            min: 0.01,
          })
        : 1;
    const nextActual = assertSafeKpiNumber(
      Number((currentActual + step).toFixed(2)),
      'Giá trị thực tế KPI',
      { min: 0 },
    );
    const achievementRate = calculateKpiAchievementRate(
      nextActual,
      target.targetValue,
    );

    const logId = randomUUID();
    let attachedFiles: AttachmentSummary[] = [];
    if (params.files && params.files.length > 0) {
      if (!this.attachmentsService) {
        throw new BadRequestException(
          'Dịch vụ lưu trữ tệp đính kèm chưa sẵn sàng',
        );
      }
      attachedFiles = await this.attachmentsService.attachFiles(
        organizationId,
        actor.userId,
        ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
        logId,
        params.files,
      );
      if (attachedFiles.length > 0) {
        params.trackUploadedLogId?.(logId);
      }
    }

    const trimmedNote = params.note?.trim() || null;

    const newLog: KpiCompletionLogEntry = {
      id: logId,
      completedAt: new Date().toISOString(),
      incrementBy: step,
      note: trimmedNote,
      source: params.source,
      actorId: actor.userId,
      actorName: actor.fullName || target.user?.fullName || null,
      taskId: params.taskId ?? null,
      taskTitle: params.taskTitle ?? null,
      ...(attachedFiles.length > 0
        ? { attachmentIds: attachedFiles.map((item) => item.id) }
        : {}),
    };

    const nextLogs = [...existingLogs, newLog];

    const saved = await this.saveResultWithConflictRecovery({
      organizationId,
      targetId: target.id,
      existingResult,
      userId: target.userId,
      metricCode: target.metricCode,
      periodType: target.periodType,
      periodStart: target.periodStart,
      periodEnd: target.periodEnd,
      actualValue: nextActual,
      achievementRate,
      completionLogs: nextLogs,
      resultRepo,
      requireUnlocked: true,
    });

    if (
      attachedFiles.length > 0 &&
      saved.isLocked &&
      !saved.completionLogs?.some((entry) => entry.id === logId)
    ) {
      throw new ConflictException('KPI đã khóa và không thể cập nhật');
    }

    const attachmentCount = countCompletionLogAttachments(nextLogs);

    return {
      response: {
        data: {
          target: mapKpiTarget(target, def),
          actualValue: Number(saved.actualValue),
          achievementRate: Number(saved.achievementRate),
          isLocked: Boolean(saved.isLocked),
          ...(attachmentCount > 0 ? { attachmentCount } : {}),
        },
        meta: {},
      },
      pendingNotification: {
        target,
        details: {
          metricDef: def,
          step,
          nextActual,
          achievementRate,
          note: trimmedNote,
          taskTitle: params.taskTitle,
          source: params.source,
          attachmentCount: attachedFiles.length,
        },
      },
    };
  }

  private async applyResultUpdateIfChanged(
    row: KpiResult,
    actualValue: number,
    achievementRate: number,
    targetId?: string,
    isLocked?: boolean,
    completionLogs?: KpiCompletionLogEntry[] | null,
    resultRepo: Repository<KpiResult> = this.resultRepository,
    requireUnlocked = false,
  ): Promise<KpiResult> {
    if (requireUnlocked && row.isLocked) {
      throw new ConflictException('KPI đã khóa và không thể cập nhật');
    }

    const hasChanges =
      Number(row.actualValue) !== actualValue ||
      Number(row.achievementRate) !== achievementRate ||
      (targetId && row.targetId !== targetId) ||
      (isLocked !== undefined && Boolean(row.isLocked) !== isLocked) ||
      (completionLogs !== undefined && completionLogs !== row.completionLogs);

    if (!hasChanges) {
      return row;
    }

    const patch: Partial<KpiResult> = {
      actualValue,
      achievementRate,
      ...(targetId && !row.targetId ? { targetId } : {}),
      ...(isLocked !== undefined ? { isLocked } : {}),
      ...(completionLogs !== undefined ? { completionLogs } : {}),
    };

    if (requireUnlocked && hasRepoMethod(resultRepo, 'createQueryBuilder')) {
      const updateResult = await resultRepo
        .createQueryBuilder()
        .update(KpiResult)
        .set(patch as any)
        .where(
          'id = :id AND organizationId = :organizationId AND isLocked = :isLocked',
          {
            id: row.id,
            organizationId: row.organizationId,
            isLocked: false,
          },
        )
        .execute();

      if (!updateResult?.affected) {
        throw new ConflictException('KPI đã khóa và không thể cập nhật');
      }

      Object.assign(row, patch);
      return row;
    }

    Object.assign(row, patch);
    return resultRepo.save(row);
  }

  private async saveResultWithConflictRecovery(params: {
    organizationId: string;
    targetId?: string;
    existingResult?: KpiResult;
    userId: string;
    metricCode: string;
    periodType: KpiPeriodType;
    periodStart: string;
    periodEnd: string;
    actualValue: number;
    achievementRate: number;
    isLocked?: boolean;
    completionLogs?: KpiCompletionLogEntry[] | null;
    resultRepo?: Repository<KpiResult>;
    requireUnlocked?: boolean;
    throwOnLockedConflict?: boolean;
  }): Promise<KpiResult> {
    const resultRepo = params.resultRepo ?? this.resultRepository;
    const requireUnlocked =
      params.requireUnlocked ?? params.isLocked === undefined;
    const throwOnLockedConflict =
      params.throwOnLockedConflict ?? requireUnlocked;

    if (params.existingResult) {
      return this.applyResultUpdateIfChanged(
        params.existingResult,
        params.actualValue,
        params.achievementRate,
        params.targetId,
        params.isLocked,
        params.completionLogs,
        resultRepo,
        requireUnlocked,
      );
    }

    const created = resultRepo.create({
      organizationId: params.organizationId,
      targetId: params.targetId ?? null,
      userId: params.userId,
      metricCode: params.metricCode,
      periodType: params.periodType,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      actualValue: params.actualValue,
      achievementRate: params.achievementRate,
      ...(params.isLocked !== undefined ? { isLocked: params.isLocked } : {}),
      ...(params.completionLogs !== undefined
        ? { completionLogs: params.completionLogs }
        : {}),
    });

    try {
      return await resultRepo.save(created);
    } catch (error: unknown) {
      if (!isPgUniqueViolation(error)) {
        throw error;
      }

      const concurrentRow = hasRepoMethod(resultRepo, 'findOne')
        ? await resultRepo.findOne({
              where: params.targetId
                ? {
                    organizationId: params.organizationId,
                    targetId: params.targetId,
                  }
                : {
                    organizationId: params.organizationId,
                    userId: params.userId,
                    metricCode: params.metricCode,
                    periodType: params.periodType,
                    periodStart: params.periodStart,
                    periodEnd: params.periodEnd,
                  },
            })
          : null;

      if (!concurrentRow) {
        throw error;
      }
      if (concurrentRow.isLocked && params.isLocked === undefined) {
        if (throwOnLockedConflict) {
          throw new ConflictException('KPI đã khóa và không thể cập nhật');
        }
        return concurrentRow;
      }

      return this.applyResultUpdateIfChanged(
        concurrentRow,
        params.actualValue,
        params.achievementRate,
        params.targetId,
        params.isLocked,
        params.completionLogs,
        resultRepo,
        requireUnlocked,
      );
    }
  }

  private async evaluateLiveMetric(
    organizationId: string,
    userId: string,
    metricCode: string,
    periodStart: string,
    periodEnd: string,
    financialTotalsCache: Map<string, { revenueNet: number; profit: number }>,
    filters?: KpiScopeFilters | null,
    scopeHash = '',
  ): Promise<number> {
    if (
      metricCode === String(KpiCrmFormula.REVENUE) ||
      metricCode === String(KpiCrmFormula.PROFIT)
    ) {
      const cacheKey = `${userId}:${periodStart}:${periodEnd}:${scopeHash}`;
      let totals = financialTotalsCache.get(cacheKey);
      if (!totals) {
        totals = await this.calculateLiveFinancialTotals(
          organizationId,
          userId,
          periodStart,
          periodEnd,
          filters,
        );
        financialTotalsCache.set(cacheKey, totals);
      }
      return metricCode === String(KpiCrmFormula.REVENUE)
        ? totals.revenueNet
        : totals.profit;
    }

    if (metricCode === String(KpiCrmFormula.DOSSIER_COUNT)) {
      return this.calculateLiveDossierCount(
        organizationId,
        userId,
        periodStart,
        periodEnd,
        filters,
      );
    }

    if (metricCode === String(KpiCrmFormula.CLOSE_RATE)) {
      return this.calculateLiveCloseRate(
        organizationId,
        userId,
        periodStart,
        periodEnd,
        filters,
      );
    }

    if (metricCode === String(KpiCrmFormula.CUSTOMER_COUNT)) {
      return this.calculateLiveCustomerCount(
        organizationId,
        userId,
        periodStart,
        periodEnd,
        filters,
      );
    }

    if (metricCode === String(KpiCrmFormula.SUPPLIER_COUNT)) {
      return this.calculateLiveSupplierCount(
        organizationId,
        userId,
        periodStart,
        periodEnd,
        filters,
      );
    }

    return 0;
  }

  private async calculateLiveFinancialTotals(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
    filters?: KpiScopeFilters | null,
  ): Promise<{ revenueNet: number; profit: number }> {
    const { startUtc, endUtc } = resolveCalendarBounds(start, end);
    const estimateIds =
      await this.financialReadModel.getLatestApprovedEstimateIds({
        organizationId,
        salesUserId: userId,
        startUtc,
        endUtc,
        filters,
      });

    if (estimateIds.length === 0) {
      return { revenueNet: 0, profit: 0 };
    }

    const totals = await this.financialReadModel.getValuedTotalsForEstimates(
      organizationId,
      estimateIds,
    );
    return {
      revenueNet: totals.revenueNet,
      profit: totals.profit,
    };
  }

  private async calculateLiveCloseRate(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
    filters?: KpiScopeFilters | null,
  ): Promise<number> {
    const { startUtc, endUtc } = resolveCalendarBounds(start, end);
    const totalQb = this.dossierRepository
      .createQueryBuilder('dossier')
      .where('dossier.salesUserId = :userId', { userId })
      .andWhere('dossier.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      });

    applyDossierScopeFilters(totalQb, 'dossier', {
      ...filters,
      dossierStatuses: undefined,
    });

    const totalAssigned = await totalQb.getCount();
    if (totalAssigned === 0) {
      return 0;
    }

    const wonCount = await this.calculateLiveDossierCount(
      organizationId,
      userId,
      start,
      end,
      filters,
    );

    return Number(((wonCount / totalAssigned) * 100).toFixed(2));
  }

  private async calculateLiveCustomerCount(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
    filters?: KpiScopeFilters | null,
  ): Promise<number> {
    if (!this.customerRepository) {
      return 0;
    }
    const { startUtc, endUtc } = resolveCalendarBounds(start, end);
    const qb = this.customerRepository
      .createQueryBuilder('customer')
      .where('customer.organizationId = :organizationId', { organizationId })
      .andWhere('customer.assignedSalesId = :userId', { userId })
      .andWhere('customer.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      });

    applyCustomerScopeFilters(qb, 'customer', filters);
    return qb.getCount();
  }

  private async calculateLiveSupplierCount(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
    filters?: KpiScopeFilters | null,
  ): Promise<number> {
    if (!this.supplierRepository) {
      return 0;
    }
    return this.buildScopedSupplierQueryBuilder(
      organizationId,
      userId,
      start,
      end,
      filters,
    ).getCount();
  }

  private async findOrgCeoRecipientIds(
    organizationId: string,
    excludeUserId?: string,
  ): Promise<string[]> {
    if (!hasRepoMethod(this.userRepository, 'createQueryBuilder')) {
      return [];
    }

    const rows = await this.userRepository
      .createQueryBuilder('user')
      .innerJoin('user.roles', 'role', 'role.code IN (:...roleCodes)', {
        roleCodes: ['CEO_ADMIN', 'SUPER_ADMIN'],
      })
      .where('user.organizationId = :organizationId', { organizationId })
      .andWhere('user.status = :status', { status: 'ACTIVE' })
      .select(['user.id'])
      .getMany();

    return Array.from(
      new Set(
        rows
          .map((u) => u.id)
          .filter((id) => Boolean(id) && id !== excludeUserId),
      ),
    );
  }

  private async notifyKpiTaskCompletion(
    organizationId: string,
    target: KpiTarget,
    actor: KpiAccessContext,
    details: {
      metricDef?: KpiMetricMetaSummary;
      step: number;
      nextActual: number;
      achievementRate: number;
      note?: string | null;
      taskTitle?: string;
      source: 'ONE_CLICK' | 'TASK';
      attachmentCount?: number;
    },
  ) {
    if (!this.notificationsService) {
      return;
    }

    const recipients = (
      target.createdBy && target.createdBy !== target.userId
        ? [target.createdBy]
        : await this.findOrgCeoRecipientIds(organizationId, actor.userId)
    ).filter((id) => Boolean(id && id !== actor.userId));

    if (recipients.length === 0) {
      return;
    }

    const metricLabel = formatKpiMetricLabel(
      target.metricCode,
      details.metricDef,
    );
    const formattedNext = formatKpiTargetValue(
      target.metricCode,
      details.nextActual,
      details.metricDef,
    );
    const formattedTarget = formatKpiTargetValue(
      target.metricCode,
      target.targetValue,
      details.metricDef,
    );
    const performerName =
      actor.fullName || target.user?.fullName || 'Nhân sự Sales';
    const noteSuffix = details.note ? ` Ghi chú: "${details.note}"` : '';
    const attachmentSuffix =
      details.attachmentCount && details.attachmentCount > 0
        ? ` Đính kèm ${details.attachmentCount} tệp.`
        : '';
    const title = `Hoàn tất KPI: ${metricLabel}`;
    const content =
      details.source === 'TASK' && details.taskTitle
        ? `${performerName} vừa hoàn thành công việc "${details.taskTitle}" gắn KPI ${metricLabel} (${formattedNext} / ${formattedTarget} · ${details.achievementRate}%).${noteSuffix}${attachmentSuffix}`
        : `${performerName} vừa bấm Hoàn tất KPI ${metricLabel} (+${details.step}, hiện đạt ${formattedNext} / ${formattedTarget} · ${details.achievementRate}%).${noteSuffix}${attachmentSuffix}`;

    for (const recipientId of recipients) {
      try {
        await this.notificationsService.notify({
          organizationId,
          userId: recipientId,
          title,
          content,
          type: 'KPI',
          linkUrl: '/kpi',
          metadata: {
            targetId: target.id,
            metricCode: target.metricCode,
            incrementBy: details.step,
            actualValue: details.nextActual,
            achievementRate: details.achievementRate,
            note: details.note ?? null,
            taskTitle: details.taskTitle ?? null,
            action: 'COMPLETED',
          },
        });
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Không thể gửi thông báo hoàn tất KPI tới ${recipientId}: ${reason}`,
        );
      }
    }
  }
}
