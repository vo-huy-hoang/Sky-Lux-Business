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
import { In, Not, Repository } from 'typeorm';
import { QueryMyKpiDto } from './dto/query-my-kpi.dto';
import { QueryKpisDto } from './dto/query-kpis.dto';
import { CreateKpiTargetDto } from './dto/create-kpi-target.dto';
import { UpdateKpiTargetDto } from './dto/update-kpi-target.dto';
import { KpiTarget } from './entities/kpi-target.entity';
import { KpiResult } from './entities/kpi-result.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { User } from '../users/entities/user.entity';
import {
  KpiMetric,
  KpiPeriodType,
  KpiTargetSource,
  DossierStatus,
} from '../../common/enums';
import {
  DEFAULT_BUSINESS_TIMEZONE,
  resolveCalendarBounds,
  resolvePeriodRange,
} from '../../common/utils/period-range.util';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface KpiAccessContext {
  userId: string;
  departmentId?: string;
  fullName?: string;
  roles?: string[];
  permissions?: string[];
}

@Injectable()
export class KpisService {
  private readonly logger = new Logger(KpisService.name);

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
  ) {}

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
      canViewAll || access?.permissions?.includes('kpi.view.team');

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

    const buildScopeKey = (
      userId: string,
      metricCode: KpiMetric,
      pType: KpiPeriodType,
      pStart: string,
      pEnd: string,
    ) => `${userId}:${metricCode}:${pType}:${pStart}:${pEnd}`;

    const resultMap = new Map<string, KpiResult>();
    if (Array.isArray(batchResults)) {
      for (const row of batchResults) {
        resultMap.set(
          buildScopeKey(
            row.userId,
            row.metricCode,
            row.periodType,
            row.periodStart,
            row.periodEnd,
          ),
          row,
        );
      }
    }

    // Nhóm theo khóa kỳ+chỉ số để tính live 1 lần/chỉ số và ưu tiên COMPANY_ASSIGNED khi lưu achievementRate vào cache
    const primaryTargetByKey = new Map<string, KpiTarget>();
    for (const target of targets) {
      const key = buildScopeKey(
        target.userId,
        target.metricCode,
        periodType,
        periodStart,
        periodEnd,
      );
      const existing = primaryTargetByKey.get(key);
      const existingSource =
        existing?.source || KpiTargetSource.COMPANY_ASSIGNED;
      const targetSource = target.source || KpiTargetSource.COMPANY_ASSIGNED;
      if (
        !existing ||
        (existingSource === KpiTargetSource.SELF_SET &&
          targetSource === KpiTargetSource.COMPANY_ASSIGNED)
      ) {
        primaryTargetByKey.set(key, target);
      }
    }

    const financialTotalsCache = new Map<
      string,
      { revenueNet: number; profit: number }
    >();
    const syncedStateByKey = new Map<
      string,
      { actualValue: number; isLocked: boolean }
    >();

    for (const [key, primaryTarget] of primaryTargetByKey.entries()) {
      let existingResult = resultMap.get(key);
      if (
        !existingResult &&
        typeof this.resultRepository.findOne === 'function' &&
        (!Array.isArray(batchResults) || batchResults.length === 0)
      ) {
        existingResult =
          (await this.resultRepository.findOne({
            where: {
              organizationId,
              userId: primaryTarget.userId,
              metricCode: primaryTarget.metricCode,
              periodType,
              periodStart,
              periodEnd,
            },
          })) ?? undefined;
      }

      if (existingResult?.isLocked) {
        syncedStateByKey.set(key, {
          actualValue: Number(existingResult.actualValue || 0),
          isLocked: true,
        });
        continue;
      }

      const actualValue = await this.evaluateLiveMetric(
        organizationId,
        primaryTarget.userId,
        primaryTarget.metricCode,
        periodStart,
        periodEnd,
        financialTotalsCache,
      );

      const primaryTargetVal = Number(primaryTarget.targetValue) || 0;
      const primaryAchievementRate =
        primaryTargetVal > 0
          ? Number(((actualValue / primaryTargetVal) * 100).toFixed(2))
          : 0;

      const savedResult = await this.saveResultWithConflictRecovery({
        organizationId,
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
      const key = buildScopeKey(
        target.userId,
        target.metricCode,
        periodType,
        periodStart,
        periodEnd,
      );
      const state = syncedStateByKey.get(key) ?? {
        actualValue: 0,
        isLocked: false,
      };
      const targetVal = Number(target.targetValue) || 0;
      const achievementRate =
        targetVal > 0
          ? Number(((state.actualValue / targetVal) * 100).toFixed(2))
          : 0;

      return {
        target: this.mapTarget(target),
        actualValue: state.actualValue,
        achievementRate,
        isLocked: state.isLocked,
      };
    });
  }

  private async applyResultUpdateIfChanged(
    row: KpiResult,
    actualValue: number,
    achievementRate: number,
  ): Promise<KpiResult> {
    if (
      Number(row.actualValue) !== actualValue ||
      Number(row.achievementRate) !== achievementRate
    ) {
      row.actualValue = actualValue;
      row.achievementRate = achievementRate;
      return this.resultRepository.save(row);
    }
    return row;
  }

  private async saveResultWithConflictRecovery(params: {
    organizationId: string;
    existingResult?: KpiResult;
    userId: string;
    metricCode: KpiMetric;
    periodType: KpiPeriodType;
    periodStart: string;
    periodEnd: string;
    actualValue: number;
    achievementRate: number;
  }): Promise<KpiResult> {
    if (params.existingResult) {
      return this.applyResultUpdateIfChanged(
        params.existingResult,
        params.actualValue,
        params.achievementRate,
      );
    }

    const created = this.resultRepository.create({
      organizationId: params.organizationId,
      userId: params.userId,
      metricCode: params.metricCode,
      periodType: params.periodType,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      actualValue: params.actualValue,
      achievementRate: params.achievementRate,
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
              where: {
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
      if (concurrentRow.isLocked) {
        return concurrentRow;
      }

      return this.applyResultUpdateIfChanged(
        concurrentRow,
        params.actualValue,
        params.achievementRate,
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
    metricCode: KpiMetric,
    periodStart: string,
    periodEnd: string,
    financialTotalsCache: Map<string, { revenueNet: number; profit: number }>,
  ): Promise<number> {
    if (metricCode === KpiMetric.REVENUE || metricCode === KpiMetric.PROFIT) {
      const cacheKey = `${userId}:${periodStart}:${periodEnd}`;
      let totals = financialTotalsCache.get(cacheKey);
      if (!totals) {
        totals = await this.calculateLiveFinancialTotals(
          organizationId,
          userId,
          periodStart,
          periodEnd,
        );
        financialTotalsCache.set(cacheKey, totals);
      }
      return metricCode === KpiMetric.REVENUE
        ? totals.revenueNet
        : totals.profit;
    }

    if (metricCode === KpiMetric.DOSSIER_COUNT) {
      return this.calculateLiveDossierCount(
        organizationId,
        userId,
        periodStart,
        periodEnd,
      );
    }

    if (metricCode === KpiMetric.CLOSE_RATE) {
      return this.calculateLiveCloseRate(
        organizationId,
        userId,
        periodStart,
        periodEnd,
      );
    }

    return 0;
  }

  private async calculateLiveFinancialTotals(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
  ): Promise<{ revenueNet: number; profit: number }> {
    const { startUtc, endUtc } = resolveCalendarBounds(start, end);
    const estimateIds =
      await this.financialReadModel.getLatestApprovedEstimateIds({
        organizationId,
        salesUserId: userId,
        startUtc,
        endUtc,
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

    await this.assertPeriodUnlocked(organizationId, {
      userId: targetUserId,
      metricCode: createDto.metricCode,
      periodType: createDto.periodType,
      periodStart: createDto.periodStart,
      periodEnd: createDto.periodEnd,
    });

    await this.assertNoDuplicateTarget({
      organizationId,
      userId: targetUserId,
      metricCode: createDto.metricCode,
      periodType: createDto.periodType,
      periodStart: createDto.periodStart,
      periodEnd: createDto.periodEnd,
      source,
    });

    const newTarget = this.targetRepository.create({
      organizationId,
      createdBy: actor.userId,
      metricCode: createDto.metricCode,
      periodType: createDto.periodType,
      periodStart: createDto.periodStart,
      periodEnd: createDto.periodEnd,
      targetValue: createDto.targetValue,
      userId: targetUserId,
      source,
    });

    const saved = await this.saveTargetWithConflictMapping(newTarget);
    await this.notifyKpiTargetChange(organizationId, saved, actor, 'CREATED');
    return { data: this.mapTarget(saved), meta: {} };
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

    const nextTarget = {
      metricCode: updateDto.metricCode ?? target.metricCode,
      periodType: updateDto.periodType ?? target.periodType,
      periodStart: updateDto.periodStart ?? target.periodStart,
      periodEnd: updateDto.periodEnd ?? target.periodEnd,
      userId: isManager ? (updateDto.userId ?? target.userId) : actor.userId,
      source: isManager
        ? (updateDto.source ?? currentSource)
        : KpiTargetSource.SELF_SET,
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
      nextTarget.periodEnd !== target.periodEnd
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
      excludeId: id,
    });

    target.metricCode = nextTarget.metricCode;
    target.periodType = nextTarget.periodType;
    target.periodStart = nextTarget.periodStart;
    target.periodEnd = nextTarget.periodEnd;
    target.userId = nextTarget.userId;
    target.source = nextTarget.source;
    if (updateDto.targetValue !== undefined) {
      target.targetValue = updateDto.targetValue;
    }

    const updated = await this.saveTargetWithConflictMapping(target);
    await this.notifyKpiTargetChange(organizationId, updated, actor, 'UPDATED');

    return { data: this.mapTarget(updated), meta: {} };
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
    >,
  ) {
    const lockedResult = await this.resultRepository.findOne({
      where: {
        organizationId,
        userId: scope.userId,
        metricCode: scope.metricCode,
        periodType: scope.periodType,
        periodStart: scope.periodStart,
        periodEnd: scope.periodEnd,
        isLocked: true,
      },
    });
    if (lockedResult) {
      throw new ConflictException('KPI đã khóa và không thể cập nhật');
    }
  }

  private async assertNoDuplicateTarget(params: {
    organizationId: string;
    userId: string;
    metricCode: KpiMetric;
    periodType: KpiPeriodType;
    periodStart: string;
    periodEnd: string;
    source: KpiTargetSource;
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

  private formatMetricLabel(metricCode: KpiMetric): string {
    switch (metricCode) {
      case KpiMetric.REVENUE:
        return 'Doanh thu';
      case KpiMetric.PROFIT:
        return 'Lợi nhuận';
      case KpiMetric.DOSSIER_COUNT:
        return 'Số lượng hồ sơ';
      case KpiMetric.CLOSE_RATE:
        return 'Tỉ lệ chốt';
      default:
        return metricCode;
    }
  }

  private formatTargetValue(
    metricCode: KpiMetric,
    targetValue: number,
  ): string {
    const numeric = Number(targetValue) || 0;
    if (metricCode === KpiMetric.REVENUE || metricCode === KpiMetric.PROFIT) {
      return `${numeric.toLocaleString('vi-VN')} đ`;
    }
    if (metricCode === KpiMetric.CLOSE_RATE) {
      return `${numeric}%`;
    }
    return `${numeric}`;
  }

  private async notifyKpiTargetChange(
    organizationId: string,
    target: KpiTarget,
    actor: KpiAccessContext,
    action: 'CREATED' | 'UPDATED',
  ) {
    const source = target.source || KpiTargetSource.COMPANY_ASSIGNED;
    if (
      !this.notificationsService ||
      source !== KpiTargetSource.COMPANY_ASSIGNED ||
      actor.userId === target.userId
    ) {
      return;
    }

    const metricLabel = this.formatMetricLabel(target.metricCode);
    const formattedValue = this.formatTargetValue(
      target.metricCode,
      target.targetValue,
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

  private mapTarget(target: KpiTarget) {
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
      createdAt: target.createdAt,
      updatedAt: target.updatedAt,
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

  private async calculateLiveDossierCount(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
  ): Promise<number> {
    const { startUtc, endUtc } = resolveCalendarBounds(start, end);
    return this.dossierRepository
      .createQueryBuilder('dossier')
      .where('dossier.salesUserId = :userId', { userId })
      .andWhere('dossier.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.status IN (:...statuses)', {
        statuses: [
          DossierStatus.APPROVED,
          DossierStatus.COMPLETED,
          DossierStatus.LOCKED,
        ],
      })
      .andWhere('dossier.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      })
      .getCount();
  }

  private async calculateLiveCloseRate(
    organizationId: string,
    userId: string,
    start: string,
    end: string,
  ): Promise<number> {
    const { startUtc, endUtc } = resolveCalendarBounds(start, end);
    const totalAssigned = await this.dossierRepository
      .createQueryBuilder('dossier')
      .where('dossier.salesUserId = :userId', { userId })
      .andWhere('dossier.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.createdAt BETWEEN :start AND :end', {
        start: startUtc,
        end: endUtc,
      })
      .getCount();

    if (totalAssigned === 0) {
      return 0;
    }

    const wonCount = await this.calculateLiveDossierCount(
      organizationId,
      userId,
      start,
      end,
    );

    return Number(((wonCount / totalAssigned) * 100).toFixed(2));
  }
}
