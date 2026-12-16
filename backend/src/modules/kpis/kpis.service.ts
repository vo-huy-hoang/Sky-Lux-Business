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
import { In, IsNull, Not, Repository } from 'typeorm';
import {
  TenantScopedRepositoryType,
  createTenantScopedRepository,
} from '../../common/tenant';
import { randomUUID } from 'crypto';
import { QueryMyKpiDto } from './dto/query-my-kpi.dto';
import { QueryKpisDto } from './dto/query-kpis.dto';
import { CreateKpiTargetDto } from './dto/create-kpi-target.dto';
import { UpdateKpiTargetDto } from './dto/update-kpi-target.dto';
import { KpiTarget } from './entities/kpi-target.entity';
import { KpiCompletionLogEntry, KpiResult } from './entities/kpi-result.entity';
import { KpiMetricDefinition } from './entities/kpi-metric-definition.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { User } from '../users/entities/user.entity';
import { Task } from '../tasks/entities/task.entity';
import {
  KpiCalculationMode,
  KpiCrmFormula,
  KpiMetric,
  KpiMetricCategory,
  KpiPeriodType,
  KpiTargetSource,
  KpiValueFormat,
  DossierStatus,
} from '../../common/enums';
import {
  KpiScopeFilters,
  computeScopeKey,
  normalizeScopeFilters,
  resolveEffectiveScopeFilters,
} from './types/kpi-scope-filters';
import {
  applyCustomerScopeFilters,
  applyDossierScopeFilters,
  applySupplierScopeFilters,
} from './kpi-scoped-filter.helper';
import {
  CreateKpiMetricDto,
  UpdateKpiMetricDto,
} from './dto/kpi-metric-definition.dto';
import { QueryKpiEvidenceDto } from './dto/query-kpi-evidence.dto';
import { UpdateManualKpiActualDto } from './dto/manual-kpi-result.dto';
import { CompleteKpiTargetDto } from './dto/complete-kpi-target.dto';
import {
  DEFAULT_BUSINESS_TIMEZONE,
  resolveCalendarBounds,
  resolvePeriodRange,
} from '../../common/utils/period-range.util';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AttachmentsService } from '../attachments/attachments.service';
import {
  ATTACHMENT_ENTITY_TYPES,
  AttachmentSummary,
} from '../attachments/attachments.constants';
import { UploadFileOptions } from '../../shared/storage/storage.service';

export interface KpiAccessContext {
  userId: string;
  departmentId?: string;
  fullName?: string;
  roles?: string[];
  permissions?: string[];
}

export interface KpiMetricMetaSummary {
  code: string;
  name: string;
  category: KpiMetricCategory;
  unitLabel: string;
  valueFormat: KpiValueFormat;
  calculationMode: KpiCalculationMode;
  systemFormulaKey?: string | null;
  scopeFilters?: KpiScopeFilters | null;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
}

const BUILTIN_METRIC_SEEDS: Array<{
  code: KpiMetric;
  name: string;
  category: KpiMetricCategory;
  unitLabel: string;
  valueFormat: KpiValueFormat;
  calculationMode: KpiCalculationMode;
  systemFormulaKey: KpiMetric;
  sortOrder: number;
}> = [
  {
    code: KpiMetric.REVENUE,
    name: 'Doanh thu',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: 'đ',
    valueFormat: KpiValueFormat.CURRENCY,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    systemFormulaKey: KpiMetric.REVENUE,
    sortOrder: 10,
  },
  {
    code: KpiMetric.PROFIT,
    name: 'Lợi nhuận',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: 'đ',
    valueFormat: KpiValueFormat.CURRENCY,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    systemFormulaKey: KpiMetric.PROFIT,
    sortOrder: 20,
  },
  {
    code: KpiMetric.DOSSIER_COUNT,
    name: 'Số lượng hồ sơ',
    category: KpiMetricCategory.PARTNER_CUSTOMER,
    unitLabel: 'hồ sơ',
    valueFormat: KpiValueFormat.COUNT,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    systemFormulaKey: KpiMetric.DOSSIER_COUNT,
    sortOrder: 30,
  },
  {
    code: KpiMetric.CLOSE_RATE,
    name: 'Tỉ lệ chốt (%)',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: '%',
    valueFormat: KpiValueFormat.PERCENT,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    systemFormulaKey: KpiMetric.CLOSE_RATE,
    sortOrder: 40,
  },
];

const BUILTIN_FORMULA_SET = new Set<string>(Object.values(KpiCrmFormula));

const WON_DOSSIER_STATUSES: DossierStatus[] = [
  DossierStatus.APPROVED,
  DossierStatus.COMPLETED,
  DossierStatus.LOCKED,
];

@Injectable()
export class KpisService {
  private readonly logger = new Logger(KpisService.name);
  private readonly taskRepository?: TenantScopedRepositoryType<Task>;

  constructor(
    @InjectRepository(KpiTarget)
    private readonly targetRepository: Repository<KpiTarget>,
    @InjectRepository(KpiResult)
    private readonly resultRepository: Repository<KpiResult>,
    @InjectRepository(Dossier)
    private readonly dossierRepository: Repository<Dossier>,
    @InjectRepository(Estimate)
    private readonly estimateRepository: Repository<Estimate>,
    @InjectRepository(EstimateRevenueLine)
    private readonly revenueLineRepository: Repository<EstimateRevenueLine>,
    @InjectRepository(EstimateCostLine)
    private readonly costLineRepository: Repository<EstimateCostLine>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly financialReadModel: FinancialReadModelService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
    @Optional()
    @InjectRepository(KpiMetricDefinition)
    private readonly metricDefinitionRepository?: Repository<KpiMetricDefinition>,
    @Optional()
    @InjectRepository(Customer)
    private readonly customerRepository?: Repository<Customer>,
    @Optional()
    @InjectRepository(Supplier)
    private readonly supplierRepository?: Repository<Supplier>,
    @Optional()
    private readonly attachmentsService?: AttachmentsService,
    @Optional()
    @InjectRepository(Task)
    rawTaskRepository?: Repository<Task>,
  ) {
    this.taskRepository = rawTaskRepository
      ? createTenantScopedRepository(rawTaskRepository)
      : undefined;
  }

  async findMetricDefinitions(
    organizationId: string,
    actor?: KpiAccessContext,
    includeInactive = false,
  ) {
    const definitions = await this.ensureOrganizationMetrics(organizationId);
    const isManager = actor ? this.getWriteScope(actor).isManager : false;
    const allowInactive = includeInactive && isManager;

    const visible = definitions.filter((def) => allowInactive || def.isActive);

    return {
      data: visible,
      meta: { total: visible.length },
    };
  }

  private assertCanManageCatalog(
    actor: KpiAccessContext,
  ): Repository<KpiMetricDefinition> {
    this.assertValidActor(actor);
    if (!this.getWriteScope(actor).isGlobalManager) {
      throw new ForbiddenException(
        'Chỉ CEO hoặc quản lý toàn công ty mới có quyền quản lý danh mục loại KPI',
      );
    }
    if (!this.metricDefinitionRepository) {
      throw new BadRequestException(
        'Danh mục KPI chưa được cấu hình repository lưu trữ',
      );
    }
    return this.metricDefinitionRepository;
  }

  async createMetricDefinition(
    organizationId: string,
    actor: KpiAccessContext,
    createDto: CreateKpiMetricDto,
  ) {
    const repo = this.assertCanManageCatalog(actor);
    await this.ensureOrganizationMetrics(organizationId);

    const code = this.normalizeOrSlugifyCode(createDto.code, createDto.name);
    const existing = await repo.findOne({
      where: { organizationId, code },
    });
    if (existing) {
      throw new ConflictException(`Mã loại KPI "${code}" đã tồn tại`);
    }

    const systemFormulaKey =
      createDto.calculationMode === KpiCalculationMode.AUTO_CRM
        ? createDto.systemFormulaKey || null
        : null;
    if (
      createDto.calculationMode === KpiCalculationMode.AUTO_CRM &&
      !systemFormulaKey
    ) {
      throw new BadRequestException(
        'Loại KPI tự động CRM cần chọn công thức nền tảng',
      );
    }

    const created = repo.create({
      organizationId,
      code,
      name: createDto.name,
      description: createDto.description ?? null,
      category: createDto.category,
      unitLabel: createDto.unitLabel,
      valueFormat: createDto.valueFormat,
      calculationMode: createDto.calculationMode,
      systemFormulaKey,
      scopeFilters:
        createDto.calculationMode === KpiCalculationMode.AUTO_CRM
          ? normalizeScopeFilters(createDto.scopeFilters)
          : null,
      isSystem: false,
      isActive: createDto.isActive ?? true,
      sortOrder: createDto.sortOrder ?? 0,
    });

    const saved = await this.saveMetricWithConflictMapping(created);
    return {
      data: this.mapMetricDefinition(saved),
      meta: {},
    };
  }

  async updateMetricDefinition(
    organizationId: string,
    id: string,
    actor: KpiAccessContext,
    updateDto: UpdateKpiMetricDto,
  ) {
    const repo = this.assertCanManageCatalog(actor);

    const definition = await repo.findOne({
      where: { id, organizationId },
    });
    if (!definition) {
      throw new NotFoundException('Không tìm thấy loại KPI trong danh mục');
    }

    if (updateDto.name !== undefined) definition.name = updateDto.name;
    if (updateDto.description !== undefined) {
      definition.description = updateDto.description;
    }
    if (updateDto.category !== undefined) {
      definition.category = updateDto.category;
    }
    if (updateDto.unitLabel !== undefined) {
      definition.unitLabel = updateDto.unitLabel;
    }
    if (updateDto.valueFormat !== undefined) {
      definition.valueFormat = updateDto.valueFormat;
    }
    if (updateDto.calculationMode !== undefined) {
      definition.calculationMode = updateDto.calculationMode;
      if (
        !definition.isSystem &&
        updateDto.calculationMode !== KpiCalculationMode.AUTO_CRM
      ) {
        definition.systemFormulaKey = null;
      }
    }
    if (
      updateDto.systemFormulaKey !== undefined &&
      !definition.isSystem &&
      definition.calculationMode === KpiCalculationMode.AUTO_CRM
    ) {
      definition.systemFormulaKey = updateDto.systemFormulaKey;
    }
    if (
      definition.calculationMode === KpiCalculationMode.AUTO_CRM &&
      !definition.systemFormulaKey
    ) {
      throw new BadRequestException(
        'Loại KPI tự động CRM cần chọn công thức nền tảng',
      );
    }
    if (updateDto.isActive !== undefined) {
      definition.isActive = updateDto.isActive;
    }
    if (updateDto.scopeFilters !== undefined) {
      definition.scopeFilters =
        definition.calculationMode === KpiCalculationMode.AUTO_CRM
          ? normalizeScopeFilters(updateDto.scopeFilters)
          : null;
    } else if (definition.calculationMode !== KpiCalculationMode.AUTO_CRM) {
      definition.scopeFilters = null;
    }
    if (updateDto.sortOrder !== undefined) {
      definition.sortOrder = updateDto.sortOrder;
    }

    const saved = await repo.save(definition);
    return {
      data: this.mapMetricDefinition(saved),
      meta: {},
    };
  }

  async findMyKpi(
    organizationId: string,
    userId: string,
    queryDto: QueryMyKpiDto,
  ) {
    const periodType = queryDto.periodType || KpiPeriodType.MONTHLY;
    const { periodStart, periodEnd } = this.resolvePeriodDates(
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

  private async findKpis(
    organizationId: string,
    queryDto: QueryKpisDto,
    access: KpiAccessContext | undefined,
    salesOnly: boolean,
  ) {
    const periodType = queryDto.periodType || KpiPeriodType.MONTHLY;
    const { periodStart, periodEnd } = this.resolvePeriodDates(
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

    const { canViewAll, canViewTeam } = this.getReadScope(access);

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

    const batchResults =
      typeof this.resultRepository.find === 'function'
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

    const metricMap = await this.getMetricDefinitionsMap(organizationId);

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

    // Nhóm theo khóa kỳ + chỉ số + scopeKey để tính live hiệu quả cho từng phân khúc độc lập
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
        this.resolveTargetEvaluationMeta(target.metricCode, def)
          .calculationMode === KpiCalculationMode.AUTO_CRM;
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
        typeof this.resultRepository.findOne === 'function' &&
        (!Array.isArray(batchResults) || batchResults.length === 0)
      ) {
        existingResult = await this.findExistingResultForTarget(
          organizationId,
          primaryTarget,
          scopeHash,
        );
      }

      const def = metricMap.get(primaryTarget.metricCode);
      const { calculationMode, formulaKey } = this.resolveTargetEvaluationMeta(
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

      const primaryTargetVal = Number(primaryTarget.targetValue) || 0;
      const primaryAchievementRate =
        primaryTargetVal > 0
          ? Number(((actualValue / primaryTargetVal) * 100).toFixed(2))
          : 0;

      const savedResult = await this.saveResultWithConflictRecovery({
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
      });

      syncedStateByKey.set(key, {
        actualValue: Number(savedResult?.actualValue ?? actualValue),
        isLocked: Boolean(savedResult?.isLocked),
      });
    }

    return targets.map((target) => {
      const def = metricMap.get(target.metricCode);
      const { calculationMode } = this.resolveTargetEvaluationMeta(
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
      const targetVal = Number(target.targetValue) || 0;
      const achievementRate =
        targetVal > 0
          ? Number(((state.actualValue / targetVal) * 100).toFixed(2))
          : 0;

      const attachmentCount = this.countCompletionLogAttachments(
        ownResult?.completionLogs,
      );

      return {
        target: this.mapTarget(target, def),
        actualValue: state.actualValue,
        achievementRate,
        isLocked: state.isLocked,
        ...(attachmentCount > 0 ? { attachmentCount } : {}),
      };
    });
  }

  private countCompletionLogAttachments(
    logs?: KpiCompletionLogEntry[] | null,
  ): number {
    if (!Array.isArray(logs)) return 0;
    return logs.reduce(
      (sum, entry) =>
        sum +
        (Array.isArray(entry.attachmentIds) ? entry.attachmentIds.length : 0),
      0,
    );
  }

  private async applyResultUpdateIfChanged(
    row: KpiResult,
    actualValue: number,
    achievementRate: number,
    targetId?: string,
    isLocked?: boolean,
    completionLogs?: KpiCompletionLogEntry[] | null,
  ): Promise<KpiResult> {
    if (
      Number(row.actualValue) !== actualValue ||
      Number(row.achievementRate) !== achievementRate ||
      (targetId && row.targetId !== targetId) ||
      (isLocked !== undefined && Boolean(row.isLocked) !== isLocked) ||
      (completionLogs !== undefined && completionLogs !== row.completionLogs)
    ) {
      row.actualValue = actualValue;
      row.achievementRate = achievementRate;
      if (targetId && !row.targetId) {
        row.targetId = targetId;
      }
      if (isLocked !== undefined) {
        row.isLocked = isLocked;
      }
      if (completionLogs !== undefined) {
        row.completionLogs = completionLogs;
      }
      return this.resultRepository.save(row);
    }
    return row;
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
  }): Promise<KpiResult> {
    if (params.existingResult) {
      return this.applyResultUpdateIfChanged(
        params.existingResult,
        params.actualValue,
        params.achievementRate,
        params.targetId,
        params.isLocked,
        params.completionLogs,
      );
    }

    const created = this.resultRepository.create({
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
      return await this.resultRepository.save(created);
    } catch (error: unknown) {
      if (!this.isUniqueViolation(error)) {
        throw error;
      }

      const concurrentRow =
        typeof this.resultRepository.findOne === 'function'
          ? await this.resultRepository.findOne({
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
        return concurrentRow;
      }

      return this.applyResultUpdateIfChanged(
        concurrentRow,
        params.actualValue,
        params.achievementRate,
        params.targetId,
        params.isLocked,
        params.completionLogs,
      );
    }
  }

  async syncLiveKpisForSalesUser(
    organizationId: string,
    salesUserId: string,
    referenceDates?: Array<Date | string | undefined> | Date | string,
  ): Promise<void> {
    if (!salesUserId) {
      return;
    }

    const rawDates = Array.isArray(referenceDates)
      ? referenceDates
      : referenceDates
        ? [referenceDates]
        : [new Date()];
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

  async findSalesKpis(
    organizationId: string,
    queryDto: QueryKpisDto,
    access?: KpiAccessContext,
  ) {
    return this.findKpis(organizationId, queryDto, access, true);
  }

  async findAssignableUsers(organizationId: string, access?: KpiAccessContext) {
    this.assertValidActor(access);
    const { isGlobalManager, isManager } = this.getWriteScope(access!);
    if (!isManager) {
      throw new ForbiddenException(
        'Chỉ quản lý mới có quyền xem danh sách nhân sự giao KPI',
      );
    }

    const query = this.userRepository
      .createQueryBuilder('user')
      .innerJoin('user.roles', 'role', 'role.code = :roleCode', {
        roleCode: 'SALES',
      })
      .where('user.organizationId = :organizationId', { organizationId })
      .andWhere('user.status = :status', { status: 'ACTIVE' })
      .select(['user.id', 'user.fullName', 'user.email', 'user.employeeCode'])
      .orderBy('user.fullName', 'ASC');

    if (!isGlobalManager) {
      if (access?.departmentId) {
        query.andWhere('user.departmentId = :departmentId', {
          departmentId: access.departmentId,
        });
      } else {
        query.andWhere('1 = 0');
      }
    }

    const users = await query.getMany();

    return {
      data: users,
      meta: { total: users.length },
    };
  }

  async createKpiTarget(
    organizationId: string,
    actor: KpiAccessContext,
    createDto: CreateKpiTargetDto,
  ) {
    this.assertValidActor(actor);
    const { isGlobalManager, isManager } = this.getWriteScope(actor);
    const { targetUserId, source } = this.resolveCreateIntent(
      actor,
      isManager,
      createDto,
    );

    const targetUser = await this.ensureSalesUser(organizationId, targetUserId);
    this.assertDepartmentScope(isGlobalManager, isManager, actor, targetUser);
    this.validatePeriodRange(createDto.periodStart, createDto.periodEnd);

    const normalizedMetricCode = this.normalizeOrSlugifyCode(
      createDto.metricCode,
    );
    const metricMap = await this.getMetricDefinitionsMap(organizationId);
    const metricDef = metricMap.get(normalizedMetricCode);
    if (!metricDef || !metricDef.isActive) {
      throw new BadRequestException(
        'Loại KPI không tồn tại hoặc đã bị ngừng sử dụng trong tổ chức',
      );
    }

    const normalizedScopeFilters =
      createDto.scopeFilters !== undefined
        ? normalizeScopeFilters(createDto.scopeFilters)
        : null;
    const scopeKey = computeScopeKey(normalizedScopeFilters);

    await this.assertPeriodUnlocked(organizationId, {
      userId: targetUserId,
      metricCode: normalizedMetricCode,
      periodType: createDto.periodType,
      periodStart: createDto.periodStart,
      periodEnd: createDto.periodEnd,
      scopeKey,
    });

    await this.assertNoDuplicateTarget({
      organizationId,
      userId: targetUserId,
      metricCode: normalizedMetricCode,
      periodType: createDto.periodType,
      periodStart: createDto.periodStart,
      periodEnd: createDto.periodEnd,
      source,
      scopeKey,
    });

    const newTarget = this.targetRepository.create({
      organizationId,
      createdBy: actor.userId,
      metricCode: normalizedMetricCode,
      periodType: createDto.periodType,
      periodStart: createDto.periodStart,
      periodEnd: createDto.periodEnd,
      targetValue: createDto.targetValue,
      userId: targetUserId,
      source,
      scopeFilters: normalizedScopeFilters,
      scopeKey,
    });

    const saved = await this.saveTargetWithConflictMapping(newTarget);
    await this.notifyKpiTargetChange(
      organizationId,
      saved,
      actor,
      'CREATED',
      metricDef,
    );
    return { data: this.mapTarget(saved, metricDef), meta: {} };
  }

  async updateKpiTarget(
    organizationId: string,
    id: string,
    updateDto: UpdateKpiTargetDto,
    actor: KpiAccessContext,
  ) {
    this.assertValidActor(actor);
    const target = await this.targetRepository.findOne({
      where: { id, organizationId },
    });

    if (!target) {
      throw new NotFoundException('Không tìm thấy KPI target');
    }

    const { isGlobalManager, isManager } = this.getWriteScope(actor);
    const currentSource = target.source || KpiTargetSource.COMPANY_ASSIGNED;
    this.assertCanUpdateExistingTarget(
      actor,
      isManager,
      target,
      currentSource,
      updateDto,
    );

    const normalizedNextMetric =
      updateDto.metricCode !== undefined
        ? this.normalizeOrSlugifyCode(updateDto.metricCode)
        : target.metricCode;

    const metricMap = await this.getMetricDefinitionsMap(organizationId);
    const activeMetricDef = metricMap.get(normalizedNextMetric);
    if (
      updateDto.metricCode !== undefined &&
      normalizedNextMetric !== target.metricCode &&
      (!activeMetricDef || !activeMetricDef.isActive)
    ) {
      throw new BadRequestException(
        'Loại KPI không tồn tại hoặc đã bị ngừng sử dụng trong tổ chức',
      );
    }

    const nextScopeFilters =
      updateDto.scopeFilters !== undefined
        ? normalizeScopeFilters(updateDto.scopeFilters)
        : (target.scopeFilters ?? null);
    const nextScopeKey = computeScopeKey(nextScopeFilters);

    const nextTarget = {
      id: target.id,
      metricCode: normalizedNextMetric,
      periodType: updateDto.periodType ?? target.periodType,
      periodStart: updateDto.periodStart ?? target.periodStart,
      periodEnd: updateDto.periodEnd ?? target.periodEnd,
      userId: isManager ? (updateDto.userId ?? target.userId) : actor.userId,
      source: isManager
        ? (updateDto.source ?? currentSource)
        : KpiTargetSource.SELF_SET,
      scopeKey: nextScopeKey,
    };

    if (
      isManager &&
      nextTarget.source === KpiTargetSource.SELF_SET &&
      nextTarget.userId !== actor.userId
    ) {
      throw new ForbiddenException('Chỉ có thể lập KPI tự đặt cho chính mình');
    }

    this.validatePeriodRange(nextTarget.periodStart, nextTarget.periodEnd);
    const targetUser = await this.ensureSalesUser(
      organizationId,
      nextTarget.userId,
    );
    this.assertDepartmentScope(isGlobalManager, isManager, actor, targetUser);

    await this.assertPeriodUnlocked(organizationId, target);
    if (
      nextTarget.userId !== target.userId ||
      nextTarget.metricCode !== target.metricCode ||
      nextTarget.periodType !== target.periodType ||
      nextTarget.periodStart !== target.periodStart ||
      nextTarget.periodEnd !== target.periodEnd ||
      nextTarget.scopeKey !== (target.scopeKey ?? '')
    ) {
      await this.assertPeriodUnlocked(organizationId, nextTarget);
    }

    await this.assertNoDuplicateTarget({
      organizationId,
      userId: nextTarget.userId,
      metricCode: nextTarget.metricCode,
      periodType: nextTarget.periodType,
      periodStart: nextTarget.periodStart,
      periodEnd: nextTarget.periodEnd,
      source: nextTarget.source,
      scopeKey: nextTarget.scopeKey,
      excludeId: id,
    });

    target.metricCode = nextTarget.metricCode;
    target.periodType = nextTarget.periodType;
    target.periodStart = nextTarget.periodStart;
    target.periodEnd = nextTarget.periodEnd;
    target.userId = nextTarget.userId;
    target.source = nextTarget.source;
    target.scopeFilters = nextScopeFilters;
    target.scopeKey = nextScopeKey;
    if (updateDto.targetValue !== undefined) {
      target.targetValue = updateDto.targetValue;
    }

    const updated = await this.saveTargetWithConflictMapping(target);
    const metricDef = metricMap.get(updated.metricCode);
    await this.notifyKpiTargetChange(
      organizationId,
      updated,
      actor,
      'UPDATED',
      metricDef,
    );

    return { data: this.mapTarget(updated, metricDef), meta: {} };
  }

  private resolvePeriodDates(
    periodType: KpiPeriodType,
    periodStart?: string,
    periodEnd?: string,
    legacyDate?: string,
  ) {
    if (periodStart && periodEnd) {
      this.validatePeriodRange(periodStart, periodEnd);
      return { periodStart, periodEnd };
    }

    const resolved = resolvePeriodRange(periodType, periodStart || legacyDate);
    return {
      periodStart: resolved.periodStart,
      periodEnd: resolved.periodEnd,
    };
  }

  private isValidCalendarDate(dateStr: string): boolean {
    const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      return false;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    return (
      utcDate.getUTCFullYear() === year &&
      utcDate.getUTCMonth() === month - 1 &&
      utcDate.getUTCDate() === day
    );
  }

  private validatePeriodRange(periodStart: string, periodEnd: string) {
    if (
      !this.isValidCalendarDate(periodStart) ||
      !this.isValidCalendarDate(periodEnd)
    ) {
      throw new BadRequestException(
        'periodStart và periodEnd phải là ngày hợp lệ (YYYY-MM-DD)',
      );
    }
    if (Date.parse(periodStart) > Date.parse(periodEnd)) {
      throw new BadRequestException(
        'periodStart phải nhỏ hơn hoặc bằng periodEnd',
      );
    }
  }

  private assertValidActor(actor?: KpiAccessContext) {
    if (!actor?.userId) {
      throw new ForbiddenException(
        'Không xác định được người thực hiện thao tác KPI',
      );
    }
  }

  private resolveCreateIntent(
    actor: KpiAccessContext,
    isManager: boolean,
    createDto: CreateKpiTargetDto,
  ) {
    if (!isManager) {
      if (createDto.userId && createDto.userId !== actor.userId) {
        throw new ForbiddenException(
          'Sales chỉ được phép tự lập KPI cho chính mình',
        );
      }
      if (createDto.source === KpiTargetSource.COMPANY_ASSIGNED) {
        throw new ForbiddenException('Sales không có quyền giao KPI công ty');
      }
      return {
        targetUserId: actor.userId,
        source: KpiTargetSource.SELF_SET,
      };
    }

    const source = createDto.source ?? KpiTargetSource.COMPANY_ASSIGNED;
    if (!createDto.userId) {
      throw new BadRequestException('Vui lòng chọn nhân viên Sales');
    }
    if (
      source === KpiTargetSource.SELF_SET &&
      createDto.userId !== actor.userId
    ) {
      throw new ForbiddenException('Chỉ có thể lập KPI tự đặt cho chính mình');
    }
    return {
      targetUserId: createDto.userId,
      source,
    };
  }

  private assertCanUpdateExistingTarget(
    actor: KpiAccessContext,
    isManager: boolean,
    target: KpiTarget,
    currentSource: KpiTargetSource,
    updateDto: UpdateKpiTargetDto,
  ) {
    if (!isManager) {
      if (
        currentSource !== KpiTargetSource.SELF_SET ||
        target.userId !== actor.userId
      ) {
        throw new ForbiddenException(
          'Sales chỉ được phép chỉnh sửa KPI cá nhân tự lập của mình',
        );
      }
      if (updateDto.userId && updateDto.userId !== actor.userId) {
        throw new ForbiddenException(
          'Sales không thể chuyển KPI sang nhân viên khác',
        );
      }
      if (updateDto.source === KpiTargetSource.COMPANY_ASSIGNED) {
        throw new ForbiddenException(
          'Sales không thể chuyển đổi nguồn KPI sang Công ty giao',
        );
      }
      return;
    }

    if (
      currentSource === KpiTargetSource.SELF_SET &&
      target.userId !== actor.userId
    ) {
      throw new ForbiddenException(
        'Không thể chỉnh sửa KPI cá nhân tự lập của nhân viên khác',
      );
    }
  }

  private getReadScope(access?: KpiAccessContext) {
    const canViewAll =
      access?.roles?.some((role) =>
        ['SUPER_ADMIN', 'CEO_ADMIN'].includes(role),
      ) ||
      access?.permissions?.includes('*') ||
      access?.permissions?.includes('kpi.view.all') ||
      Boolean(
        access?.roles?.includes('OPERATOR') &&
        access?.permissions?.includes('dashboard.operator'),
      );
    const canViewTeam =
      canViewAll || Boolean(access?.permissions?.includes('kpi.view.team'));
    return { canViewAll: Boolean(canViewAll), canViewTeam };
  }

  private assertCanViewTarget(actor: KpiAccessContext, target: KpiTarget) {
    this.assertValidActor(actor);
    const { canViewAll, canViewTeam } = this.getReadScope(actor);
    if (canViewAll) {
      return;
    }
    if (canViewTeam) {
      if (
        actor.departmentId &&
        target.user?.departmentId === actor.departmentId
      ) {
        return;
      }
      if (!actor.departmentId && target.userId === actor.userId) {
        return;
      }
      throw new ForbiddenException(
        'Bạn không có quyền xem chi tiết KPI của phòng ban khác',
      );
    }
    if (target.userId !== actor.userId) {
      throw new ForbiddenException(
        'Bạn chỉ có thể xem dẫn chứng KPI của chính mình',
      );
    }
  }

  private resolveTargetEvaluationMeta(
    metricCode: string,
    def?: KpiMetricMetaSummary,
  ) {
    const calculationMode =
      def?.calculationMode ??
      (BUILTIN_FORMULA_SET.has(metricCode)
        ? KpiCalculationMode.AUTO_CRM
        : KpiCalculationMode.MANUAL);
    const formulaKey =
      def?.systemFormulaKey ??
      (BUILTIN_FORMULA_SET.has(metricCode) ? metricCode : null);
    return { calculationMode, formulaKey };
  }

  private calculateAchievementRate(actualValue: number, targetValue: number) {
    const targetNum = Number(targetValue) || 0;
    return targetNum > 0
      ? Number(((actualValue / targetNum) * 100).toFixed(2))
      : 0;
  }

  private async findExistingResultForTarget(
    organizationId: string,
    target: KpiTarget,
    scopeHash: string,
  ): Promise<KpiResult | undefined> {
    if (typeof this.resultRepository.findOne !== 'function') {
      return undefined;
    }
    const found = await this.resultRepository.findOne({
      where: target.id
        ? [
            { organizationId, targetId: target.id },
            ...(scopeHash === ''
              ? [
                  {
                    organizationId,
                    userId: target.userId,
                    metricCode: target.metricCode,
                    periodType: target.periodType,
                    periodStart: target.periodStart,
                    periodEnd: target.periodEnd,
                    targetId: IsNull(),
                  },
                ]
              : []),
          ]
        : {
            organizationId,
            userId: target.userId,
            metricCode: target.metricCode,
            periodType: target.periodType,
            periodStart: target.periodStart,
            periodEnd: target.periodEnd,
          },
    });
    return found ?? undefined;
  }

  async getTargetEvidence(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    queryDto: QueryKpiEvidenceDto,
  ) {
    this.assertValidActor(actor);
    const target = await this.targetRepository.findOne({
      where: { id: targetId, organizationId },
      relations: { user: true },
    });
    if (!target) {
      throw new NotFoundException('Không tìm thấy KPI target');
    }

    const page = queryDto?.page || 1;
    const pageSize = queryDto?.pageSize || 20;

    this.assertCanViewTarget(actor, target);
    const {
      def,
      effectiveFilters,
      calculationMode,
      formulaKey,
      existingResult,
      mappedTarget,
    } = await this.loadTargetMetricContext(organizationId, target);

    if (
      calculationMode === KpiCalculationMode.AUTO_CRM &&
      (formulaKey === String(KpiCrmFormula.REVENUE) ||
        formulaKey === String(KpiCrmFormula.PROFIT))
    ) {
      return this.getEstimateDossierEvidence(
        organizationId,
        target,
        mappedTarget,
        formulaKey,
        effectiveFilters,
        existingResult,
        page,
        pageSize,
      );
    }

    if (
      calculationMode === KpiCalculationMode.AUTO_CRM &&
      (formulaKey === String(KpiCrmFormula.DOSSIER_COUNT) ||
        formulaKey === String(KpiCrmFormula.CLOSE_RATE))
    ) {
      return this.getDossierEvidence(
        organizationId,
        target,
        mappedTarget,
        formulaKey,
        effectiveFilters,
        existingResult,
        page,
        pageSize,
      );
    }

    if (
      calculationMode === KpiCalculationMode.AUTO_CRM &&
      formulaKey === String(KpiCrmFormula.CUSTOMER_COUNT)
    ) {
      return this.getCustomerEvidence(
        organizationId,
        target,
        mappedTarget,
        effectiveFilters,
        existingResult,
        page,
        pageSize,
      );
    }

    if (
      calculationMode === KpiCalculationMode.AUTO_CRM &&
      formulaKey === String(KpiCrmFormula.SUPPLIER_COUNT)
    ) {
      return this.getSupplierEvidence(
        organizationId,
        target,
        mappedTarget,
        effectiveFilters,
        existingResult,
        page,
        pageSize,
      );
    }

    if (calculationMode === KpiCalculationMode.TASK_DRIVEN) {
      return this.getTaskDrivenEvidence(
        organizationId,
        mappedTarget,
        page,
        pageSize,
        existingResult,
      );
    }

    return this.buildEmptyEvidenceResponse(
      mappedTarget,
      'MANUAL',
      page,
      pageSize,
      existingResult,
      true,
    );
  }

  async getAttachmentDownloadUrl(
    organizationId: string,
    targetId: string,
    attachmentId: string,
    actor: KpiAccessContext,
  ) {
    this.assertValidActor(actor);
    const target = await this.targetRepository.findOne({
      where: { id: targetId, organizationId },
      relations: { user: true },
    });
    if (!target) {
      throw new NotFoundException('Không tìm thấy KPI target');
    }

    this.assertCanViewTarget(actor, target);
    const { existingResult } = await this.loadTargetMetricContext(
      organizationId,
      target,
    );

    const kpiLogTargets = (
      Array.isArray(existingResult?.completionLogs)
        ? existingResult.completionLogs
        : []
    )
      .filter((entry) => entry.source !== 'TASK')
      .map((entry) => ({
        entityType: ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
        entityId: entry.id,
      }));

    const linkedTaskIds = await this.findLinkedTaskIds(organizationId, targetId);
    const linkedTaskTargets = Array.from(linkedTaskIds).map((id) => ({
      entityType: ATTACHMENT_ENTITY_TYPES.TASK,
      entityId: id,
    }));

    const allowedTargets = [...kpiLogTargets, ...linkedTaskTargets];

    if (!this.attachmentsService) {
      throw new NotFoundException('Không tìm thấy tệp đính kèm');
    }

    return this.attachmentsService.mintSignedDownloadUrl(
      organizationId,
      attachmentId,
      allowedTargets,
    );
  }

  private async findLinkedTaskIds(
    organizationId: string,
    targetId: string,
  ): Promise<Set<string>> {
    if (!this.taskRepository) {
      return new Set<string>();
    }
    const rows = await this.taskRepository.find({
      where: { organizationId, kpiTargetId: targetId },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }

  private async loadTargetMetricContext(
    organizationId: string,
    target: KpiTarget,
  ) {
    const metricMap = await this.getMetricDefinitionsMap(organizationId);
    const def = metricMap.get(target.metricCode);
    const effectiveFilters = resolveEffectiveScopeFilters(
      target.scopeFilters,
      def?.scopeFilters,
    );
    const scopeHash = computeScopeKey(effectiveFilters);
    const { calculationMode, formulaKey } = this.resolveTargetEvaluationMeta(
      target.metricCode,
      def,
    );
    const existingResult = await this.findExistingResultForTarget(
      organizationId,
      target,
      scopeHash,
    );
    const mappedTarget = this.mapTarget(target, def);

    return {
      def,
      effectiveFilters,
      calculationMode,
      formulaKey,
      existingResult,
      mappedTarget,
    };
  }

  private async getTaskDrivenEvidence(
    organizationId: string,
    mappedTarget: ReturnType<KpisService['mapTarget']>,
    page: number,
    pageSize: number,
    existingResult: KpiResult | undefined,
  ) {
    const logs = Array.isArray(existingResult?.completionLogs)
      ? [...existingResult.completionLogs].sort((a, b) =>
          String(b.completedAt).localeCompare(String(a.completedAt)),
        )
      : [];
    const total = logs.length;
    const skip = (page - 1) * pageSize;
    const paged = logs.slice(skip, skip + pageSize);
    const recordedActualValue = Number(existingResult?.actualValue ?? 0);

    const logIds = paged.map((entry) => entry.id);
    const rawTaskIds = Array.from(
      new Set(
        paged
          .filter((entry) => entry.source === 'TASK' && entry.taskId)
          .map((entry) => String(entry.taskId)),
      ),
    );
    const linkedTaskIds =
      rawTaskIds.length > 0
        ? await this.findLinkedTaskIds(organizationId, mappedTarget.id)
        : new Set<string>();
    const taskIds = rawTaskIds.filter((id) => linkedTaskIds.has(id));
    const [kpiAttachmentMap, taskAttachmentMap] = await Promise.all([
      this.attachmentsService && logIds.length > 0
        ? this.attachmentsService.findByEntities(
            organizationId,
            ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
            logIds,
          )
        : Promise.resolve(new Map<string, AttachmentSummary[]>()),
      this.attachmentsService && taskIds.length > 0
        ? this.attachmentsService.findByEntities(
            organizationId,
            ATTACHMENT_ENTITY_TYPES.TASK,
            taskIds,
          )
        : Promise.resolve(new Map<string, AttachmentSummary[]>()),
    ]);

    return {
      data: {
        target: mappedTarget,
        evidenceType: 'TASK_DRIVEN' as const,
        items: paged.map((entry) => {
          const logAttachments = kpiAttachmentMap.get(entry.id) ?? [];
          const inheritedTaskAttachments =
            entry.source === 'TASK' &&
            entry.taskId &&
            linkedTaskIds.has(entry.taskId)
              ? (taskAttachmentMap.get(entry.taskId) ?? [])
              : [];
          return {
            kind: 'COMPLETION' as const,
            id: entry.id,
            completedAt: entry.completedAt,
            incrementBy: Number(entry.incrementBy ?? 1),
            note: entry.note ?? null,
            source: entry.source,
            actorName: entry.actorName ?? null,
            taskId: entry.taskId ?? null,
            taskTitle: entry.taskTitle ?? null,
            contributedValue: Number(entry.incrementBy ?? 1),
            attachments: [...logAttachments, ...inheritedTaskAttachments],
          };
        }),
        summary: {
          totalCount: total,
          totalValue: recordedActualValue,
          recordedActualValue,
          isLocked: Boolean(existingResult?.isLocked),
        },
      },
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  private buildEmptyEvidenceResponse<
    T extends
      | 'ESTIMATE_DOSSIERS'
      | 'DOSSIERS'
      | 'CUSTOMERS'
      | 'SUPPLIERS'
      | 'MANUAL'
      | 'TASK_DRIVEN',
  >(
    mappedTarget: ReturnType<KpisService['mapTarget']>,
    evidenceType: T,
    page: number,
    pageSize: number,
    existingResult: KpiResult | undefined,
    useRecordedValueAsTotal = false,
  ) {
    const recordedActualValue = Number(existingResult?.actualValue ?? 0);
    return {
      data: {
        target: mappedTarget,
        evidenceType,
        items: [],
        summary: {
          totalCount: 0,
          totalValue: useRecordedValueAsTotal ? recordedActualValue : 0,
          recordedActualValue,
          isLocked: Boolean(existingResult?.isLocked),
        },
      },
      meta: { page, pageSize, total: 0, totalPages: 0 },
    };
  }

  private async getEstimateDossierEvidence(
    organizationId: string,
    target: KpiTarget,
    mappedTarget: ReturnType<KpisService['mapTarget']>,
    formulaKey: string,
    effectiveFilters: KpiScopeFilters | null,
    existingResult: KpiResult | undefined,
    page: number,
    pageSize: number,
  ) {
    const skip = (page - 1) * pageSize;
    const { startUtc, endUtc } = resolveCalendarBounds(
      target.periodStart,
      target.periodEnd,
    );
    const estimateIds =
      await this.financialReadModel.getLatestApprovedEstimateIds({
        organizationId,
        salesUserId: target.userId,
        startUtc,
        endUtc,
        filters: effectiveFilters,
      });

    if (estimateIds.length === 0) {
      return this.buildEmptyEvidenceResponse(
        mappedTarget,
        'ESTIMATE_DOSSIERS',
        page,
        pageSize,
        existingResult,
      );
    }

    const [totals, [pageEstimates, total]] = await Promise.all([
      this.financialReadModel.getValuedTotalsForEstimates(
        organizationId,
        estimateIds,
      ),
      this.estimateRepository
        .createQueryBuilder('estimate')
        .innerJoinAndSelect('estimate.dossier', 'dossier')
        .leftJoinAndSelect('dossier.customer', 'evidenceCustomer')
        .where('estimate.organizationId = :organizationId', { organizationId })
        .andWhere('estimate.id IN (:...estimateIds)', { estimateIds })
        .orderBy('estimate.approvedAt', 'DESC')
        .addOrderBy('estimate.id', 'ASC')
        .skip(skip)
        .take(pageSize)
        .getManyAndCount(),
    ]);

    const valuationByEstimateId =
      await this.financialReadModel.getValuedTotalsByEstimateIds(
        organizationId,
        pageEstimates.map((item) => item.id),
      );

    const items = pageEstimates.map((estimate) => {
      const valued = valuationByEstimateId.get(estimate.id) ?? {
        revenueNet: 0,
        profit: 0,
      };
      return {
        kind: 'DOSSIER' as const,
        id: estimate.dossier.id,
        estimateId: estimate.id,
        code: estimate.dossier.code,
        name: estimate.dossier.name,
        customerName:
          estimate.dossier.customer?.displayName ||
          estimate.dossier.customerName ||
          null,
        customerType: estimate.dossier.customer?.customerType ?? null,
        businessLineName: estimate.dossier.businessLineName ?? null,
        marketTypeName: estimate.dossier.marketTypeName ?? null,
        status: estimate.dossier.status,
        approvedAt: estimate.approvedAt,
        createdAt: estimate.dossier.createdAt,
        revenueNet: valued.revenueNet,
        profit: valued.profit,
        contributedValue:
          formulaKey === String(KpiCrmFormula.PROFIT)
            ? valued.profit
            : valued.revenueNet,
      };
    });

    const totalValue =
      formulaKey === String(KpiCrmFormula.PROFIT)
        ? totals.profit
        : totals.revenueNet;

    return {
      data: {
        target: mappedTarget,
        evidenceType: 'ESTIMATE_DOSSIERS' as const,
        items,
        summary: {
          totalCount: total,
          totalValue,
          recordedActualValue: existingResult
            ? Number(existingResult.actualValue)
            : totalValue,
          isLocked: Boolean(existingResult?.isLocked),
        },
      },
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  private async getDossierEvidence(
    organizationId: string,
    target: KpiTarget,
    mappedTarget: ReturnType<KpisService['mapTarget']>,
    formulaKey: string,
    effectiveFilters: KpiScopeFilters | null,
    existingResult: KpiResult | undefined,
    page: number,
    pageSize: number,
  ) {
    const skip = (page - 1) * pageSize;
    const { startUtc, endUtc } = resolveCalendarBounds(
      target.periodStart,
      target.periodEnd,
    );
    const wonStatuses = this.getWonDossierStatuses(effectiveFilters);
    const qb = this.dossierRepository
      .createQueryBuilder('dossier')
      .leftJoinAndSelect('dossier.customer', 'evidenceCustomer')
      .where('dossier.salesUserId = :userId', { userId: target.userId })
      .andWhere('dossier.organizationId = :organizationId', {
        organizationId,
      })
      .andWhere('dossier.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      });

    if (formulaKey === String(KpiCrmFormula.DOSSIER_COUNT)) {
      qb.andWhere('dossier.status IN (:...statuses)', {
        statuses: wonStatuses,
      });
    }

    applyDossierScopeFilters(qb, 'dossier', {
      ...effectiveFilters,
      dossierStatuses: undefined,
    });

    const [dossiers, total] = await qb
      .orderBy('dossier.createdAt', 'DESC')
      .skip(skip)
      .take(pageSize)
      .getManyAndCount();

    const wonCount =
      formulaKey === String(KpiCrmFormula.CLOSE_RATE)
        ? await this.calculateLiveDossierCount(
            organizationId,
            target.userId,
            target.periodStart,
            target.periodEnd,
            effectiveFilters,
          )
        : total;

    const items = dossiers.map((dossier) => {
      const isWon = wonStatuses.includes(dossier.status);
      return {
        kind: 'DOSSIER' as const,
        id: dossier.id,
        code: dossier.code,
        name: dossier.name,
        customerName:
          dossier.customer?.displayName || dossier.customerName || null,
        customerType: dossier.customer?.customerType ?? null,
        businessLineName: dossier.businessLineName ?? null,
        marketTypeName: dossier.marketTypeName ?? null,
        status: dossier.status,
        createdAt: dossier.createdAt,
        isWon,
        contributedValue: isWon ? 1 : 0,
      };
    });

    const totalValue =
      formulaKey === String(KpiCrmFormula.CLOSE_RATE)
        ? total > 0
          ? Number(((wonCount / total) * 100).toFixed(2))
          : 0
        : total;

    return {
      data: {
        target: mappedTarget,
        evidenceType: 'DOSSIERS' as const,
        items,
        summary: {
          totalCount: total,
          wonCount,
          totalValue,
          recordedActualValue: existingResult
            ? Number(existingResult.actualValue)
            : totalValue,
          isLocked: Boolean(existingResult?.isLocked),
        },
      },
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  private async getCustomerEvidence(
    organizationId: string,
    target: KpiTarget,
    mappedTarget: ReturnType<KpisService['mapTarget']>,
    effectiveFilters: KpiScopeFilters | null,
    existingResult: KpiResult | undefined,
    page: number,
    pageSize: number,
  ) {
    if (!this.customerRepository) {
      return this.buildEmptyEvidenceResponse(
        mappedTarget,
        'CUSTOMERS',
        page,
        pageSize,
        existingResult,
      );
    }

    const skip = (page - 1) * pageSize;
    const { startUtc, endUtc } = resolveCalendarBounds(
      target.periodStart,
      target.periodEnd,
    );
    const qb = this.customerRepository
      .createQueryBuilder('customer')
      .where('customer.organizationId = :organizationId', { organizationId })
      .andWhere('customer.assignedSalesId = :userId', {
        userId: target.userId,
      })
      .andWhere('customer.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      });

    applyCustomerScopeFilters(qb, 'customer', effectiveFilters);

    const [customers, total] = await qb
      .orderBy('customer.createdAt', 'DESC')
      .skip(skip)
      .take(pageSize)
      .getManyAndCount();

    return {
      data: {
        target: mappedTarget,
        evidenceType: 'CUSTOMERS' as const,
        items: customers.map((customer) => ({
          kind: 'CUSTOMER' as const,
          id: customer.id,
          code: customer.code,
          name: customer.displayName,
          customerType: customer.customerType,
          phone: customer.phone ?? null,
          email: customer.email ?? null,
          status: customer.status,
          createdAt: customer.createdAt,
          contributedValue: 1,
        })),
        summary: {
          totalCount: total,
          totalValue: total,
          recordedActualValue: existingResult
            ? Number(existingResult.actualValue)
            : total,
          isLocked: Boolean(existingResult?.isLocked),
        },
      },
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  private async getSupplierEvidence(
    organizationId: string,
    target: KpiTarget,
    mappedTarget: ReturnType<KpisService['mapTarget']>,
    effectiveFilters: KpiScopeFilters | null,
    existingResult: KpiResult | undefined,
    page: number,
    pageSize: number,
  ) {
    if (!this.supplierRepository) {
      return this.buildEmptyEvidenceResponse(
        mappedTarget,
        'SUPPLIERS',
        page,
        pageSize,
        existingResult,
      );
    }

    const skip = (page - 1) * pageSize;
    const qb = this.buildScopedSupplierQueryBuilder(
      organizationId,
      target.userId,
      target.periodStart,
      target.periodEnd,
      effectiveFilters,
      true,
    );

    const [suppliers, total] = await qb
      .orderBy('supplier.createdAt', 'DESC')
      .skip(skip)
      .take(pageSize)
      .getManyAndCount();

    return {
      data: {
        target: mappedTarget,
        evidenceType: 'SUPPLIERS' as const,
        items: suppliers.map((supplier) => ({
          kind: 'SUPPLIER' as const,
          id: supplier.id,
          code: supplier.code,
          name: supplier.name,
          supplierTypeName: supplier.supplierType?.name ?? null,
          phone: supplier.phone ?? null,
          email: supplier.email ?? null,
          status: supplier.status,
          createdAt: supplier.createdAt,
          contributedValue: 1,
        })),
        summary: {
          totalCount: total,
          totalValue: total,
          recordedActualValue: existingResult
            ? Number(existingResult.actualValue)
            : total,
          isLocked: Boolean(existingResult?.isLocked),
        },
      },
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  private async resolveAuthorizedManageTarget(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    deniedMessage: string,
  ) {
    this.assertValidActor(actor);
    const { isGlobalManager, isManager } = this.getWriteScope(actor);
    if (!isManager) {
      throw new ForbiddenException(deniedMessage);
    }

    const target = await this.targetRepository.findOne({
      where: { id: targetId, organizationId },
      relations: { user: true },
    });
    if (!target) {
      throw new NotFoundException('Không tìm thấy KPI target');
    }

    const targetUser =
      target.user ||
      (await this.ensureSalesUser(organizationId, target.userId));
    this.assertDepartmentScope(isGlobalManager, isManager, actor, targetUser);

    const metricMap = await this.getMetricDefinitionsMap(organizationId);
    const def = metricMap.get(target.metricCode);
    const effectiveFilters = resolveEffectiveScopeFilters(
      target.scopeFilters,
      def?.scopeFilters,
    );
    const scopeHash = computeScopeKey(effectiveFilters);
    const { calculationMode, formulaKey } = this.resolveTargetEvaluationMeta(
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

    const { target, def, scopeHash, calculationMode } =
      await this.resolveAuthorizedManageTarget(
        organizationId,
        targetId,
        actor,
        'Chỉ quản lý mới có quyền cập nhật số liệu KPI thủ công',
      );

    if (calculationMode !== KpiCalculationMode.MANUAL) {
      throw new BadRequestException(
        'Chỉ các KPI chế độ Nhập tay (MANUAL) mới cho phép cập nhật số thực tế thủ công',
      );
    }

    const existingResult = await this.findExistingResultForTarget(
      organizationId,
      target,
      scopeHash,
    );
    if (existingResult?.isLocked) {
      throw new ConflictException('KPI đã khóa và không thể cập nhật');
    }

    const currentActual = Number(existingResult?.actualValue ?? 0);
    const nextActual = hasActual
      ? Number(dto.actualValue)
      : Number((currentActual + Number(dto.incrementBy)).toFixed(2));
    const achievementRate = this.calculateAchievementRate(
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
    });

    return {
      data: {
        target: this.mapTarget(target, def),
        actualValue: Number(saved.actualValue),
        achievementRate: Number(saved.achievementRate),
        isLocked: Boolean(saved.isLocked),
      },
      meta: {},
    };
  }

  async toggleResultLock(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    isLocked: boolean,
  ) {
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
    );

    const existingResult = await this.findExistingResultForTarget(
      organizationId,
      target,
      scopeHash,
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

    const achievementRate = this.calculateAchievementRate(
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
    });

    return {
      data: {
        target: this.mapTarget(target, def),
        actualValue: Number(saved.actualValue),
        achievementRate: Number(saved.achievementRate),
        isLocked: Boolean(saved.isLocked),
      },
      meta: {},
    };
  }

  async completeKpiTarget(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    dto: CompleteKpiTargetDto,
    files?: UploadFileOptions[],
  ) {
    this.assertValidActor(actor);
    const target = await this.targetRepository.findOne({
      where: { id: targetId, organizationId },
      relations: { user: true },
    });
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
      },
    );
    if (!completed) {
      throw new BadRequestException(
        'Chỉ các KPI theo công việc / hoàn tất (TASK_DRIVEN) mới hỗ trợ Hoàn tất trực tiếp',
      );
    }
    return completed;
  }

  async recordTaskLinkedCompletion(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    options: { taskId: string; taskTitle: string; note?: string },
  ) {
    this.assertValidActor(actor);
    const target = await this.targetRepository.findOne({
      where: { id: targetId, organizationId },
      relations: { user: true },
    });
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
    });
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
    },
  ) {
    const metricMap = await this.getMetricDefinitionsMap(organizationId);
    const def = metricMap.get(target.metricCode);
    const { calculationMode } = this.resolveTargetEvaluationMeta(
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
    const existingResult = await this.findExistingResultForTarget(
      organizationId,
      target,
      scopeHash,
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
        data: {
          target: this.mapTarget(target, def),
          actualValue: Number(existingResult?.actualValue ?? 0),
          achievementRate: Number(existingResult?.achievementRate ?? 0),
          isLocked: Boolean(existingResult?.isLocked),
        },
        meta: { deduplicated: true },
      };
    }

    const logId = randomUUID();
    let attachedFiles: AttachmentSummary[] = [];
    if (params.files && params.files.length > 0) {
      if (!this.attachmentsService) {
        throw new BadRequestException('Dịch vụ lưu trữ tệp đính kèm chưa sẵn sàng');
      }
      attachedFiles = await this.attachmentsService.attachFiles(
        organizationId,
        actor.userId,
        ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
        logId,
        params.files,
      );
    }

    const currentActual = Number(existingResult?.actualValue ?? 0);
    const step =
      params.incrementBy !== undefined ? Number(params.incrementBy) : 1;
    const nextActual = Number((currentActual + step).toFixed(2));
    const achievementRate = this.calculateAchievementRate(
      nextActual,
      target.targetValue,
    );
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

    let saved: KpiResult;
    try {
      saved = await this.saveResultWithConflictRecovery({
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
      });

      if (
        attachedFiles.length > 0 &&
        saved.isLocked &&
        !saved.completionLogs?.some((entry) => entry.id === logId)
      ) {
        throw new ConflictException('KPI đã khóa và không thể cập nhật');
      }
    } catch (error) {
      if (attachedFiles.length > 0) {
        await this.attachmentsService
          ?.rollbackEntityAttachments(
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
      throw error;
    }

    await this.notifyKpiTaskCompletion(organizationId, target, actor, {
      metricDef: def,
      step,
      nextActual,
      achievementRate,
      note: trimmedNote,
      taskTitle: params.taskTitle,
      source: params.source,
      attachmentCount: attachedFiles.length,
    });

    const attachmentCount = this.countCompletionLogAttachments(nextLogs);

    return {
      data: {
        target: this.mapTarget(target, def),
        actualValue: Number(saved.actualValue),
        achievementRate: Number(saved.achievementRate),
        isLocked: Boolean(saved.isLocked),
        ...(attachmentCount > 0 ? { attachmentCount } : {}),
      },
      meta: {},
    };
  }

  async getMetricLabelMap(
    organizationId: string,
  ): Promise<Map<string, string>> {
    const definitions = await this.ensureOrganizationMetrics(organizationId);
    const labels = new Map<string, string>();
    for (const def of definitions) {
      labels.set(def.code, def.name);
    }
    return labels;
  }

  async assertTargetAssignableToUser(
    organizationId: string,
    targetId: string,
    expectedAssigneeId?: string | null,
  ): Promise<void> {
    const target = await this.targetRepository.findOne({
      where: { id: targetId, organizationId },
      select: { id: true, userId: true },
    });
    if (!target) {
      throw new BadRequestException(
        'Chỉ tiêu KPI liên kết không tồn tại hoặc không thuộc tổ chức',
      );
    }
    if (!expectedAssigneeId || target.userId !== expectedAssigneeId) {
      throw new BadRequestException(
        'Chỉ tiêu KPI liên kết phải thuộc về nhân sự phụ trách công việc',
      );
    }
  }

  private async findOrgCeoRecipientIds(
    organizationId: string,
    excludeUserId?: string,
  ): Promise<string[]> {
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

    const recipients =
      target.createdBy && target.createdBy !== target.userId
        ? [target.createdBy]
        : await this.findOrgCeoRecipientIds(organizationId, actor.userId);

    if (recipients.length === 0) {
      return;
    }

    const metricLabel = this.formatMetricLabel(
      target.metricCode,
      details.metricDef,
    );
    const formattedNext = this.formatTargetValue(
      target.metricCode,
      details.nextActual,
      details.metricDef,
    );
    const formattedTarget = this.formatTargetValue(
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

  private getWriteScope(actor: KpiAccessContext) {
    const isGlobalManager =
      actor.roles?.some((role) =>
        ['SUPER_ADMIN', 'CEO_ADMIN'].includes(role),
      ) ||
      actor.permissions?.includes('*') ||
      actor.permissions?.includes('kpi.view.all');
    const isManager =
      isGlobalManager || actor.permissions?.includes('kpi.view.team');

    return {
      isGlobalManager: Boolean(isGlobalManager),
      isManager: Boolean(isManager),
    };
  }

  private assertDepartmentScope(
    isGlobalManager: boolean,
    isManager: boolean,
    actor: KpiAccessContext,
    targetUser: User,
  ) {
    if (
      !isGlobalManager &&
      isManager &&
      (!actor.departmentId || targetUser.departmentId !== actor.departmentId)
    ) {
      throw new ForbiddenException(
        'Bạn chỉ có thể giao hoặc sửa KPI cho nhân viên trong phòng ban của mình',
      );
    }
  }

  private async assertPeriodUnlocked(
    organizationId: string,
    scope: Pick<
      KpiTarget,
      'userId' | 'metricCode' | 'periodType' | 'periodStart' | 'periodEnd'
    > & { id?: string; scopeKey?: string },
  ) {
    const scopeKey = scope.scopeKey ?? '';
    if (!scope.id && scopeKey !== '') {
      const sameScopeTargets = await this.targetRepository.find({
        where: {
          organizationId,
          userId: scope.userId,
          metricCode: scope.metricCode,
          periodType: scope.periodType,
          periodStart: scope.periodStart,
          periodEnd: scope.periodEnd,
          scopeKey,
        },
        select: { id: true },
      });
      if (!Array.isArray(sameScopeTargets) || sameScopeTargets.length === 0) {
        return;
      }
      const lockedScopedResult = await this.resultRepository.findOne({
        where: {
          organizationId,
          targetId: In(sameScopeTargets.map((t) => t.id)),
          isLocked: true,
        },
      });
      if (lockedScopedResult) {
        throw new ConflictException('KPI đã khóa và không thể cập nhật');
      }
      return;
    }

    if (
      !scope.id &&
      scopeKey === '' &&
      typeof this.targetRepository.find === 'function'
    ) {
      const unscopedTargets = await this.targetRepository.find({
        where: {
          organizationId,
          userId: scope.userId,
          metricCode: scope.metricCode,
          periodType: scope.periodType,
          periodStart: scope.periodStart,
          periodEnd: scope.periodEnd,
          scopeKey: '',
        },
        select: { id: true },
      });
      if (Array.isArray(unscopedTargets)) {
        const lockedUnscopedResult = await this.resultRepository.findOne({
          where: [
            ...(unscopedTargets.length > 0
              ? [
                  {
                    organizationId,
                    targetId: In(unscopedTargets.map((t) => t.id)),
                    isLocked: true,
                  },
                ]
              : []),
            {
              organizationId,
              userId: scope.userId,
              metricCode: scope.metricCode,
              periodType: scope.periodType,
              periodStart: scope.periodStart,
              periodEnd: scope.periodEnd,
              targetId: IsNull(),
              isLocked: true,
            },
          ],
        });
        if (lockedUnscopedResult) {
          throw new ConflictException('KPI đã khóa và không thể cập nhật');
        }
        return;
      }
    }

    const whereClause = scope.id
      ? [
          { organizationId, targetId: scope.id, isLocked: true },
          ...(scopeKey === ''
            ? [
                {
                  organizationId,
                  userId: scope.userId,
                  metricCode: scope.metricCode,
                  periodType: scope.periodType,
                  periodStart: scope.periodStart,
                  periodEnd: scope.periodEnd,
                  targetId: IsNull(),
                  isLocked: true,
                },
              ]
            : []),
        ]
      : {
          organizationId,
          userId: scope.userId,
          metricCode: scope.metricCode,
          periodType: scope.periodType,
          periodStart: scope.periodStart,
          periodEnd: scope.periodEnd,
          isLocked: true,
        };

    const lockedResult = await this.resultRepository.findOne({
      where: whereClause,
    });
    if (lockedResult) {
      throw new ConflictException('KPI đã khóa và không thể cập nhật');
    }
  }

  private async assertNoDuplicateTarget(params: {
    organizationId: string;
    userId: string;
    metricCode: string;
    periodType: KpiPeriodType;
    periodStart: string;
    periodEnd: string;
    source: KpiTargetSource;
    scopeKey?: string;
    excludeId?: string;
  }) {
    const duplicate = await this.targetRepository.findOne({
      where: {
        organizationId: params.organizationId,
        userId: params.userId,
        metricCode: params.metricCode,
        periodType: params.periodType,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        source: params.source,
        ...(params.scopeKey !== undefined ? { scopeKey: params.scopeKey } : {}),
        ...(params.excludeId ? { id: Not(params.excludeId) } : {}),
      },
    });
    if (duplicate) {
      throw new ConflictException(
        'KPI target đã tồn tại cho nhân viên này trong kỳ được chọn',
      );
    }
  }

  private isUniqueViolation(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
      return false;
    }
    const candidate = error as {
      code?: string;
      driverError?: { code?: string };
    };
    return (
      candidate.code === '23505' || candidate.driverError?.code === '23505'
    );
  }

  private async saveTargetWithConflictMapping(
    target: KpiTarget,
  ): Promise<KpiTarget> {
    try {
      return await this.targetRepository.save(target);
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException(
          'KPI target đã tồn tại cho nhân viên này trong kỳ được chọn',
        );
      }
      throw error;
    }
  }

  private formatMetricLabel(
    metricCode: string,
    metricDef?: KpiMetricMetaSummary,
  ): string {
    if (metricDef?.name) {
      return metricDef.name;
    }
    const seedMatch = BUILTIN_METRIC_SEEDS.find(
      (seed) => String(seed.code) === metricCode,
    );
    return seedMatch?.name ?? metricCode;
  }

  private formatTargetValue(
    metricCode: string,
    targetValue: number,
    metricDef?: KpiMetricMetaSummary,
  ): string {
    const numeric = Number(targetValue) || 0;
    if (metricDef) {
      if (metricDef.valueFormat === KpiValueFormat.CURRENCY) {
        return `${numeric.toLocaleString('vi-VN')} ${metricDef.unitLabel || 'đ'}`;
      }
      if (metricDef.valueFormat === KpiValueFormat.PERCENT) {
        return `${numeric}${metricDef.unitLabel || '%'}`;
      }
      return metricDef.unitLabel
        ? `${numeric.toLocaleString('vi-VN')} ${metricDef.unitLabel}`
        : `${numeric}`;
    }
    if (
      metricCode === String(KpiMetric.REVENUE) ||
      metricCode === String(KpiMetric.PROFIT)
    ) {
      return `${numeric.toLocaleString('vi-VN')} đ`;
    }
    if (metricCode === String(KpiMetric.CLOSE_RATE)) {
      return `${numeric}%`;
    }
    return `${numeric}`;
  }

  private async notifyKpiTargetChange(
    organizationId: string,
    target: KpiTarget,
    actor: KpiAccessContext,
    action: 'CREATED' | 'UPDATED',
    metricDef?: KpiMetricMetaSummary,
  ) {
    const source = target.source || KpiTargetSource.COMPANY_ASSIGNED;
    if (
      !this.notificationsService ||
      source !== KpiTargetSource.COMPANY_ASSIGNED ||
      actor.userId === target.userId
    ) {
      return;
    }

    const metricLabel = this.formatMetricLabel(target.metricCode, metricDef);
    const formattedValue = this.formatTargetValue(
      target.metricCode,
      target.targetValue,
      metricDef,
    );
    const actorName = actor.fullName || 'Quản lý';
    const title =
      action === 'CREATED'
        ? `KPI mới được giao: ${metricLabel}`
        : `Chỉ tiêu KPI đã cập nhật: ${metricLabel}`;
    const content =
      action === 'CREATED'
        ? `${actorName} đã giao chỉ tiêu ${metricLabel} (${formattedValue}) cho kỳ ${target.periodStart} - ${target.periodEnd}.`
        : `${actorName} đã cập nhật chỉ tiêu ${metricLabel} (${formattedValue}) cho kỳ ${target.periodStart} - ${target.periodEnd}.`;

    try {
      await this.notificationsService.notify({
        organizationId,
        userId: target.userId,
        title,
        content,
        type: 'KPI',
        linkUrl: '/kpi',
        metadata: {
          targetId: target.id,
          metricCode: target.metricCode,
          periodType: target.periodType,
          periodStart: target.periodStart,
          periodEnd: target.periodEnd,
          source,
          action,
        },
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Không thể gửi thông báo KPI tới ${target.userId}: ${reason}`,
      );
    }
  }

  private async ensureSalesUser(
    organizationId: string,
    userId: string,
  ): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { id: userId, organizationId },
      relations: { roles: true },
    });

    if (!user) {
      throw new NotFoundException('Không tìm thấy nhân viên trong tổ chức');
    }

    if (!user.roles?.some((role) => role.code === 'SALES')) {
      throw new BadRequestException('Chỉ có thể giao KPI cho nhân viên Sales');
    }

    return user;
  }

  private normalizeOrSlugifyCode(
    rawCode?: string,
    fallbackName?: string,
  ): string {
    const sourceText = rawCode?.trim() ? rawCode : fallbackName || '';
    const ascii = sourceText
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D');
    const normalized = ascii
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64);

    if (!normalized) {
      throw new BadRequestException(
        'Mã loại KPI không hợp lệ. Vui lòng nhập tên hoặc mã không dấu.',
      );
    }
    return normalized;
  }

  private async ensureOrganizationMetrics(
    organizationId: string,
  ): Promise<KpiMetricMetaSummary[]> {
    if (!this.metricDefinitionRepository) {
      return BUILTIN_METRIC_SEEDS.map((seed) => ({
        ...seed,
        isSystem: true,
        isActive: true,
      }));
    }

    const countFn = this.metricDefinitionRepository.count;
    const existingCount =
      typeof countFn === 'function'
        ? await this.metricDefinitionRepository.count({
            where: { organizationId },
          })
        : 1;

    if (existingCount === 0) {
      const seeds = BUILTIN_METRIC_SEEDS.map((seed) =>
        this.metricDefinitionRepository!.create({
          organizationId,
          code: seed.code,
          name: seed.name,
          category: seed.category,
          unitLabel: seed.unitLabel,
          valueFormat: seed.valueFormat,
          calculationMode: seed.calculationMode,
          systemFormulaKey: seed.systemFormulaKey,
          isSystem: true,
          isActive: true,
          sortOrder: seed.sortOrder,
        }),
      );
      try {
        const saved = await this.metricDefinitionRepository.save(seeds);
        return saved.map((row) => this.mapMetricDefinition(row));
      } catch (error: unknown) {
        if (!this.isUniqueViolation(error)) {
          throw error;
        }
      }
    }

    const rows = await this.metricDefinitionRepository.find({
      where: { organizationId },
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });

    if (rows.length === 0) {
      return BUILTIN_METRIC_SEEDS.map((seed) => ({
        ...seed,
        isSystem: true,
        isActive: true,
      }));
    }

    return rows.map((row) => this.mapMetricDefinition(row));
  }

  private async getMetricDefinitionsMap(
    organizationId: string,
  ): Promise<Map<string, KpiMetricMetaSummary>> {
    const definitions = await this.ensureOrganizationMetrics(organizationId);
    const map = new Map<string, KpiMetricMetaSummary>();
    for (const def of definitions) {
      map.set(def.code, def);
    }
    return map;
  }

  private async saveMetricWithConflictMapping(
    entity: KpiMetricDefinition,
  ): Promise<KpiMetricDefinition> {
    try {
      return await this.metricDefinitionRepository!.save(entity);
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException(`Mã loại KPI "${entity.code}" đã tồn tại`);
      }
      throw error;
    }
  }

  private mapMetricDefinition(def: KpiMetricDefinition) {
    return {
      id: def.id,
      organizationId: def.organizationId,
      code: def.code,
      name: def.name,
      description: def.description ?? undefined,
      category: def.category,
      unitLabel: def.unitLabel,
      valueFormat: def.valueFormat,
      calculationMode: def.calculationMode,
      systemFormulaKey: def.systemFormulaKey ?? null,
      scopeFilters: normalizeScopeFilters(def.scopeFilters),
      isSystem: Boolean(def.isSystem),
      isActive: Boolean(def.isActive),
      sortOrder: Number(def.sortOrder ?? 100),
      createdAt: def.createdAt,
      updatedAt: def.updatedAt,
    };
  }

  private mapTarget(target: KpiTarget, metricDef?: KpiMetricMetaSummary) {
    const effectiveScopeFilters = resolveEffectiveScopeFilters(
      target.scopeFilters,
      metricDef?.scopeFilters,
    );
    return {
      id: target.id,
      organizationId: target.organizationId,
      userId: target.userId,
      metricCode: target.metricCode,
      periodType: target.periodType,
      periodStart: target.periodStart,
      periodEnd: target.periodEnd,
      targetValue: Number(target.targetValue),
      source: target.source || KpiTargetSource.COMPANY_ASSIGNED,
      createdBy: target.createdBy,
      scopeFilters: normalizeScopeFilters(target.scopeFilters),
      scopeKey: target.scopeKey || computeScopeKey(effectiveScopeFilters),
      createdAt: target.createdAt,
      updatedAt: target.updatedAt,
      metricMeta: metricDef
        ? {
            code: metricDef.code,
            name: metricDef.name,
            category: metricDef.category,
            unitLabel: metricDef.unitLabel,
            valueFormat: metricDef.valueFormat,
            calculationMode: metricDef.calculationMode,
            systemFormulaKey: metricDef.systemFormulaKey ?? null,
            scopeFilters: metricDef.scopeFilters ?? null,
            isSystem: metricDef.isSystem,
            isActive: metricDef.isActive,
          }
        : undefined,
      user: target.user
        ? {
            id: target.user.id,
            fullName: target.user.fullName,
            email: target.user.email,
            departmentId: target.user.departmentId,
          }
        : undefined,
    };
  }

  private getWonDossierStatuses(filters?: KpiScopeFilters | null) {
    return filters?.dossierStatuses && filters.dossierStatuses.length > 0
      ? filters.dossierStatuses
      : WON_DOSSIER_STATUSES;
  }

  private async calculateLiveDossierCount(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
    filters?: KpiScopeFilters | null,
  ): Promise<number> {
    const { startUtc, endUtc } = resolveCalendarBounds(start, end);
    const statuses = this.getWonDossierStatuses(filters);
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

  private buildScopedSupplierQueryBuilder(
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
}
