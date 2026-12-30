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
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import {
  TenantScopedRepositoryType,
  createTenantScopedRepository,
} from '../../../common/tenant';
import { KpiPeriodType, KpiTargetSource } from '../../../common/enums';
import { NotificationsService } from '../../notifications/notifications.service';
import { User } from '../../users/entities/user.entity';
import { CreateKpiTargetDto } from '../dto/create-kpi-target.dto';
import { UpdateKpiTargetDto } from '../dto/update-kpi-target.dto';
import { KpiResult } from '../entities/kpi-result.entity';
import { KpiTarget } from '../entities/kpi-target.entity';
import { assertSafeKpiNumber } from '../kpi-bounds.constants';
import {
  KpiAccessContext,
  KpiMetricMetaSummary,
  assertDepartmentKpiScope,
  assertValidKpiActor,
  findAndLockKpiTarget,
  formatKpiMetricLabel,
  formatKpiTargetValue,
  getKpiReadScope,
  getKpiWriteScope,
  hasRepoMethod,
  isPgUniqueViolation,
  mapKpiTarget,
  normalizeOrSlugifyKpiCode,
  runInKpiTransaction,
  validatePeriodRange,
} from '../kpi-policy.helper';
import {
  computeScopeKey,
  normalizeScopeFilters,
} from '../types/kpi-scope-filters';
import { KpiCatalogService } from './kpi-catalog.service';

@Injectable()
export class KpiTargetService {
  private readonly logger = new Logger(KpiTargetService.name);

  private readonly targetRepository: TenantScopedRepositoryType<KpiTarget>;
  private readonly resultRepository: TenantScopedRepositoryType<KpiResult>;
  private readonly userRepository: TenantScopedRepositoryType<User>;

  constructor(
    @InjectRepository(KpiTarget)
    rawTargetRepository: Repository<KpiTarget>,
    @InjectRepository(KpiResult)
    rawResultRepository: Repository<KpiResult>,
    @InjectRepository(User)
    rawUserRepository: Repository<User>,
    private readonly catalogService: KpiCatalogService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
    @Optional()
    private readonly dataSource?: DataSource,
  ) {
    this.targetRepository = createTenantScopedRepository(rawTargetRepository);
    this.resultRepository = createTenantScopedRepository(rawResultRepository);
    this.userRepository = createTenantScopedRepository(rawUserRepository);
  }

  /**
   * Read-scoped list of active Sales staff for both KPI assignment (CEO/Managers)
   * and team KPI employee filtering (CEO/Managers/Operator). Enforces KPI read
   * scope (kpi.view.team / kpi.view.all), NOT kpi.manage — write operations must
   * continue enforcing getKpiWriteScope() separately.
   */
  async findAssignableUsers(
    organizationId: string,
    access?: KpiAccessContext,
  ) {
    assertValidKpiActor(access);
    const { canViewAll, canViewTeam } = getKpiReadScope(access!);
    if (!canViewTeam) {
      throw new ForbiddenException(
        'Bạn không có quyền xem danh sách nhân sự KPI',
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

    if (!canViewAll) {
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
    assertValidKpiActor(actor);
    const { isGlobalManager, isManager } = getKpiWriteScope(actor);
    const { targetUserId, source } = this.resolveCreateIntent(
      actor,
      isManager,
      createDto,
    );

    const targetUser = await this.ensureSalesUser(organizationId, targetUserId);
    assertDepartmentKpiScope(isGlobalManager, isManager, actor, targetUser);
    validatePeriodRange(createDto.periodStart, createDto.periodEnd);
    const safeTargetValue = assertSafeKpiNumber(
      createDto.targetValue,
      'Chỉ tiêu mục tiêu',
      { min: 0 },
    );

    const normalizedMetricCode = normalizeOrSlugifyKpiCode(
      createDto.metricCode,
    );
    const metricMap = await this.catalogService.getMetricDefinitionsMap(
      organizationId,
    );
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

    const saved = await runInKpiTransaction(
      this.dataSource,
      this.targetRepository,
      this.resultRepository,
      async ({ targetRepo, resultRepo }) => {
        await this.assertPeriodUnlocked(
          organizationId,
          {
            userId: targetUserId,
            metricCode: normalizedMetricCode,
            periodType: createDto.periodType,
            periodStart: createDto.periodStart,
            periodEnd: createDto.periodEnd,
            scopeKey,
          },
          targetRepo,
          resultRepo,
        );

        await this.assertNoDuplicateTarget(
          {
            organizationId,
            userId: targetUserId,
            metricCode: normalizedMetricCode,
            periodType: createDto.periodType,
            periodStart: createDto.periodStart,
            periodEnd: createDto.periodEnd,
            source,
            scopeKey,
          },
          targetRepo,
        );

        const newTarget = targetRepo.create({
          organizationId,
          createdBy: actor.userId,
          metricCode: normalizedMetricCode,
          periodType: createDto.periodType,
          periodStart: createDto.periodStart,
          periodEnd: createDto.periodEnd,
          targetValue: safeTargetValue,
          userId: targetUserId,
          source,
          scopeFilters: normalizedScopeFilters,
          scopeKey,
        });

        return this.saveTargetWithConflictMapping(targetRepo, newTarget);
      },
    );

    await this.notifyKpiTargetChange(
      organizationId,
      saved,
      actor,
      'CREATED',
      metricDef,
    );
    return { data: mapKpiTarget(saved, metricDef), meta: {} };
  }

  async updateKpiTarget(
    organizationId: string,
    id: string,
    updateDto: UpdateKpiTargetDto,
    actor: KpiAccessContext,
  ) {
    assertValidKpiActor(actor);

    const { updated, metricDef } = await runInKpiTransaction(
      this.dataSource,
      this.targetRepository,
      this.resultRepository,
      async ({ targetRepo, resultRepo, isTransactional }) => {
        const target = await findAndLockKpiTarget(
          targetRepo,
          this.userRepository,
          organizationId,
          id,
          isTransactional,
        );

        if (!target) {
          throw new NotFoundException('Không tìm thấy KPI target');
        }

        const { isGlobalManager, isManager } = getKpiWriteScope(actor);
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
            ? normalizeOrSlugifyKpiCode(updateDto.metricCode)
            : target.metricCode;

        const metricMap = await this.catalogService.getMetricDefinitionsMap(
          organizationId,
        );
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
          throw new ForbiddenException(
            'Chỉ có thể lập KPI tự đặt cho chính mình',
          );
        }

        validatePeriodRange(nextTarget.periodStart, nextTarget.periodEnd);
        const targetUser = await this.ensureSalesUser(
          organizationId,
          nextTarget.userId,
        );
        assertDepartmentKpiScope(isGlobalManager, isManager, actor, targetUser);

        await this.assertPeriodUnlocked(
          organizationId,
          target,
          targetRepo,
          resultRepo,
        );
        if (
          nextTarget.userId !== target.userId ||
          nextTarget.metricCode !== target.metricCode ||
          nextTarget.periodType !== target.periodType ||
          nextTarget.periodStart !== target.periodStart ||
          nextTarget.periodEnd !== target.periodEnd ||
          nextTarget.scopeKey !== (target.scopeKey ?? '')
        ) {
          await this.assertPeriodUnlocked(
            organizationId,
            nextTarget,
            targetRepo,
            resultRepo,
          );
        }

        await this.assertNoDuplicateTarget(
          {
            organizationId,
            userId: nextTarget.userId,
            metricCode: nextTarget.metricCode,
            periodType: nextTarget.periodType,
            periodStart: nextTarget.periodStart,
            periodEnd: nextTarget.periodEnd,
            source: nextTarget.source,
            scopeKey: nextTarget.scopeKey,
            excludeId: id,
          },
          targetRepo,
        );

        target.metricCode = nextTarget.metricCode;
        target.periodType = nextTarget.periodType;
        target.periodStart = nextTarget.periodStart;
        target.periodEnd = nextTarget.periodEnd;
        target.userId = nextTarget.userId;
        target.source = nextTarget.source;
        target.scopeFilters = nextScopeFilters;
        target.scopeKey = nextScopeKey;
        if (updateDto.targetValue !== undefined) {
          target.targetValue = assertSafeKpiNumber(
            updateDto.targetValue,
            'Chỉ tiêu mục tiêu',
            { min: 0 },
          );
        }

        const savedTarget = await this.saveTargetWithConflictMapping(
          targetRepo,
          target,
        );
        return {
          updated: savedTarget,
          metricDef: metricMap.get(savedTarget.metricCode),
        };
      },
    );

    await this.notifyKpiTargetChange(
      organizationId,
      updated,
      actor,
      'UPDATED',
      metricDef,
    );

    return { data: mapKpiTarget(updated, metricDef), meta: {} };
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

  async assertActorCanRecordTaskLinkedCompletion(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    targetRepo: Repository<KpiTarget> = this.targetRepository,
    isTransactional = false,
  ): Promise<KpiTarget | null> {
    assertValidKpiActor(actor);
    const target = await findAndLockKpiTarget(
      targetRepo,
      this.userRepository,
      organizationId,
      targetId,
      isTransactional,
    );
    if (!target) {
      return null;
    }

    const { isGlobalManager, isManager } = getKpiWriteScope(actor);
    if (target.userId !== actor.userId) {
      if (!isManager) {
        throw new ForbiddenException(
          'Chỉ nhân sự được giao KPI hoặc quản lý có thẩm quyền mới có thể ghi nhận hoàn tất KPI từ công việc',
        );
      }
      if (!isGlobalManager) {
        const targetUser =
          target.user ||
          (await this.userRepository?.findOne?.({
            where: { id: target.userId, organizationId },
            select: { id: true, departmentId: true },
          }));
        if (targetUser) {
          assertDepartmentKpiScope(isGlobalManager, isManager, actor, targetUser);
        }
      }
    }

    return target;
  }

  async ensureSalesUser(organizationId: string, userId: string): Promise<User> {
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

  private async assertPeriodUnlocked(
    organizationId: string,
    scope: Pick<
      KpiTarget,
      'userId' | 'metricCode' | 'periodType' | 'periodStart' | 'periodEnd'
    > & { id?: string; scopeKey?: string },
    targetRepo: Repository<KpiTarget>,
    resultRepo: Repository<KpiResult>,
  ) {
    const scopeKey = scope.scopeKey ?? '';
    const legacyNullClause = {
      organizationId,
      userId: scope.userId,
      metricCode: scope.metricCode,
      periodType: scope.periodType,
      periodStart: scope.periodStart,
      periodEnd: scope.periodEnd,
      targetId: IsNull(),
      isLocked: true,
    };

    let whereClause: any;

    if (scope.id) {
      whereClause = [
        { organizationId, targetId: scope.id, isLocked: true },
        ...(scopeKey === '' ? [legacyNullClause] : []),
      ];
    } else if (scopeKey !== '') {
      const sameScopeTargets = await targetRepo.find({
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
      whereClause = {
        organizationId,
        targetId: In(sameScopeTargets.map((t) => t.id)),
        isLocked: true,
      };
    } else if (hasRepoMethod(targetRepo, 'find')) {
      const unscopedTargets = await targetRepo.find({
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
      whereClause = Array.isArray(unscopedTargets)
        ? [
            ...(unscopedTargets.length > 0
              ? [
                  {
                    organizationId,
                    targetId: In(unscopedTargets.map((t) => t.id)),
                    isLocked: true,
                  },
                ]
              : []),
            legacyNullClause,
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
    } else {
      whereClause = {
        organizationId,
        userId: scope.userId,
        metricCode: scope.metricCode,
        periodType: scope.periodType,
        periodStart: scope.periodStart,
        periodEnd: scope.periodEnd,
        isLocked: true,
      };
    }

    const lockedResult = await resultRepo.findOne({ where: whereClause });
    if (lockedResult) {
      throw new ConflictException('KPI đã khóa và không thể cập nhật');
    }
  }

  private async assertNoDuplicateTarget(
    params: {
      organizationId: string;
      userId: string;
      metricCode: string;
      periodType: KpiPeriodType;
      periodStart: string;
      periodEnd: string;
      source: KpiTargetSource;
      scopeKey?: string;
      excludeId?: string;
    },
    targetRepo: Repository<KpiTarget>,
  ) {
    const duplicate = await targetRepo.findOne({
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

  private async saveTargetWithConflictMapping(
    targetRepo: Repository<KpiTarget>,
    target: KpiTarget,
  ): Promise<KpiTarget> {
    try {
      return await targetRepo.save(target);
    } catch (error: unknown) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictException(
          'KPI target đã tồn tại cho nhân viên này trong kỳ được chọn',
        );
      }
      throw error;
    }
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

    const metricLabel = formatKpiMetricLabel(target.metricCode, metricDef);
    const formattedValue = formatKpiTargetValue(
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
}
