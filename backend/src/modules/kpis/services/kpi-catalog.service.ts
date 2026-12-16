import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { KpiCalculationMode } from '../../../common/enums';
import {
  CreateKpiMetricDto,
  UpdateKpiMetricDto,
} from '../dto/kpi-metric-definition.dto';
import { KpiMetricDefinition } from '../entities/kpi-metric-definition.entity';
import { TenantScopedRepositoryType } from '../../../common/tenant';
import {
  BUILTIN_METRIC_SEEDS,
  KpiAccessContext,
  KpiMetricMetaSummary,
  assertValidKpiActor,
  getKpiWriteScope,
  hasRepoMethod,
  isPgUniqueViolation,
  mapKpiMetricDefinition,
  normalizeOrSlugifyKpiCode,
  wrapOptionalTenantRepo,
} from '../kpi-policy.helper';
import { normalizeScopeFilters } from '../types/kpi-scope-filters';

@Injectable()
export class KpiCatalogService {
  private readonly metricDefinitionRepository?: TenantScopedRepositoryType<KpiMetricDefinition>;

  constructor(
    @Optional()
    @InjectRepository(KpiMetricDefinition)
    metricDefinitionRepository?: Repository<KpiMetricDefinition>,
  ) {
    this.metricDefinitionRepository = wrapOptionalTenantRepo(
      metricDefinitionRepository,
    );
  }

  async findMetricDefinitions(
    organizationId: string,
    actor?: KpiAccessContext,
    includeInactive = false,
  ) {
    const definitions = await this.ensureOrganizationMetrics(organizationId);
    const isManager = actor ? getKpiWriteScope(actor).isManager : false;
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
    assertValidKpiActor(actor);
    if (!getKpiWriteScope(actor).isGlobalManager) {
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

    const code = normalizeOrSlugifyKpiCode(createDto.code, createDto.name);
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

    const saved = await this.saveMetricWithConflictMapping(repo, created);
    return {
      data: mapKpiMetricDefinition(saved),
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
      data: mapKpiMetricDefinition(saved),
      meta: {},
    };
  }

  async ensureOrganizationMetrics(
    organizationId: string,
  ): Promise<KpiMetricMetaSummary[]> {
    if (!this.metricDefinitionRepository) {
      return BUILTIN_METRIC_SEEDS.map((seed) => ({
        ...seed,
        isSystem: true,
        isActive: true,
      }));
    }

    const existingCount = hasRepoMethod(this.metricDefinitionRepository, 'count')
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
        return saved.map((row) => mapKpiMetricDefinition(row));
      } catch (error: unknown) {
        if (!isPgUniqueViolation(error)) {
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

    return rows.map((row) => mapKpiMetricDefinition(row));
  }

  async getMetricDefinitionsMap(
    organizationId: string,
  ): Promise<Map<string, KpiMetricMetaSummary>> {
    const definitions = await this.ensureOrganizationMetrics(organizationId);
    const map = new Map<string, KpiMetricMetaSummary>();
    for (const def of definitions) {
      map.set(def.code, def);
    }
    return map;
  }

  async getMetricLabelMap(organizationId: string): Promise<Map<string, string>> {
    const definitions = await this.ensureOrganizationMetrics(organizationId);
    const labels = new Map<string, string>();
    for (const def of definitions) {
      labels.set(def.code, def.name);
    }
    return labels;
  }

  private async saveMetricWithConflictMapping(
    repo: Repository<KpiMetricDefinition>,
    entity: KpiMetricDefinition,
  ): Promise<KpiMetricDefinition> {
    try {
      return await repo.save(entity);
    } catch (error: unknown) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictException(`Mã loại KPI "${entity.code}" đã tồn tại`);
      }
      throw error;
    }
  }
}
