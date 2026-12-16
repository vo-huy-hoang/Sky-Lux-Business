import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { KpiCalculationMode, KpiCrmFormula } from '../../../common/enums';
import {
  TenantScopedRepositoryType,
  createTenantScopedRepository,
} from '../../../common/tenant';
import { resolveCalendarBounds } from '../../../common/utils/period-range.util';
import { AttachmentsService } from '../../attachments/attachments.service';
import {
  ATTACHMENT_ENTITY_TYPES,
  AttachmentSummary,
} from '../../attachments/attachments.constants';
import { Customer } from '../../customers/entities/customer.entity';
import { Dossier } from '../../dossiers/entities/dossier.entity';
import { Estimate } from '../../estimates/entities/estimate.entity';
import { FinancialReadModelService } from '../../financials/financial-read-model.service';
import { applyCountablePostApprovalDossierFilter } from '../../financials/financial-read-model.sql';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { Task } from '../../tasks/entities/task.entity';
import { QueryKpiEvidenceDto } from '../dto/query-kpi-evidence.dto';
import { KpiResult } from '../entities/kpi-result.entity';
import { KpiTarget } from '../entities/kpi-target.entity';
import {
  KpiAccessContext,
  assertCanViewKpiTarget,
  assertValidKpiActor,
  findExistingResultForTarget,
  getWonDossierStatuses,
  mapKpiTarget,
  resolveTargetEvaluationMeta,
  wrapOptionalTenantRepo,
} from '../kpi-policy.helper';
import {
  applyCustomerScopeFilters,
  applyDossierScopeFilters,
} from '../kpi-scoped-filter.helper';
import {
  KpiScopeFilters,
  computeScopeKey,
  resolveEffectiveScopeFilters,
} from '../types/kpi-scope-filters';
import { KpiCatalogService } from './kpi-catalog.service';
import { KpiEvaluationService } from './kpi-evaluation.service';

export type KpiEvidenceType =
  | 'ESTIMATE_DOSSIERS'
  | 'DOSSIERS'
  | 'CUSTOMERS'
  | 'SUPPLIERS'
  | 'MANUAL'
  | 'TASK_DRIVEN';

@Injectable()
export class KpiEvidenceService {
  private readonly targetRepository: TenantScopedRepositoryType<KpiTarget>;
  private readonly resultRepository: TenantScopedRepositoryType<KpiResult>;
  private readonly dossierRepository: TenantScopedRepositoryType<Dossier>;
  private readonly estimateRepository: TenantScopedRepositoryType<Estimate>;
  private readonly customerRepository?: TenantScopedRepositoryType<Customer>;
  private readonly supplierRepository?: TenantScopedRepositoryType<Supplier>;
  private readonly taskRepository?: TenantScopedRepositoryType<Task>;

  constructor(
    @InjectRepository(KpiTarget)
    rawTargetRepository: Repository<KpiTarget>,
    @InjectRepository(KpiResult)
    rawResultRepository: Repository<KpiResult>,
    @InjectRepository(Dossier)
    rawDossierRepository: Repository<Dossier>,
    @InjectRepository(Estimate)
    rawEstimateRepository: Repository<Estimate>,
    private readonly financialReadModel: FinancialReadModelService,
    private readonly catalogService: KpiCatalogService,
    private readonly evaluationService: KpiEvaluationService,
    @Optional()
    @InjectRepository(Customer)
    rawCustomerRepository?: Repository<Customer>,
    @Optional()
    @InjectRepository(Supplier)
    rawSupplierRepository?: Repository<Supplier>,
    @Optional()
    private readonly attachmentsService?: AttachmentsService,
    @Optional()
    @InjectRepository(Task)
    rawTaskRepository?: Repository<Task>,
  ) {
    this.targetRepository = createTenantScopedRepository(rawTargetRepository);
    this.resultRepository = createTenantScopedRepository(rawResultRepository);
    this.dossierRepository = createTenantScopedRepository(rawDossierRepository);
    this.estimateRepository =
      createTenantScopedRepository(rawEstimateRepository);
    this.customerRepository = wrapOptionalTenantRepo(rawCustomerRepository);
    this.supplierRepository = wrapOptionalTenantRepo(rawSupplierRepository);
    this.taskRepository = wrapOptionalTenantRepo(rawTaskRepository);
  }

  private async loadAuthorizedTargetContext(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
  ) {
    assertValidKpiActor(actor);
    const target = await this.targetRepository.findOne({
      where: { id: targetId, organizationId },
      relations: { user: true },
    });
    if (!target) {
      throw new NotFoundException('Không tìm thấy KPI target');
    }

    assertCanViewKpiTarget(actor, target);
    const metricContext = await this.loadTargetMetricContext(
      organizationId,
      target,
    );
    return { target, ...metricContext };
  }

  async getTargetEvidence(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    queryDto: QueryKpiEvidenceDto,
  ) {
    const page = queryDto?.page || 1;
    const pageSize = queryDto?.pageSize || 20;

    const {
      target,
      effectiveFilters,
      calculationMode,
      formulaKey,
      existingResult,
      mappedTarget,
    } = await this.loadAuthorizedTargetContext(organizationId, targetId, actor);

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
    const { existingResult } = await this.loadAuthorizedTargetContext(
      organizationId,
      targetId,
      actor,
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

  /**
   * Single shared pagination + summary envelope builder across all 5 evidence sources and empty/MANUAL fallbacks.
   */
  private buildEvidenceResponse<T extends KpiEvidenceType>(params: {
    mappedTarget: ReturnType<typeof mapKpiTarget>;
    evidenceType: T;
    items: any[];
    page: number;
    pageSize: number;
    total: number;
    totalValue: number;
    existingResult: KpiResult | undefined;
    extraSummary?: Record<string, unknown>;
  }) {
    const recordedActualValue = params.existingResult
      ? Number(params.existingResult.actualValue ?? 0)
      : params.totalValue;

    return {
      data: {
        target: params.mappedTarget,
        evidenceType: params.evidenceType,
        items: params.items,
        summary: {
          totalCount: params.total,
          ...(params.extraSummary ?? {}),
          totalValue: params.totalValue,
          recordedActualValue,
          isLocked: Boolean(params.existingResult?.isLocked),
        },
      },
      meta: {
        page: params.page,
        pageSize: params.pageSize,
        total: params.total,
        totalPages: params.total > 0 ? Math.ceil(params.total / params.pageSize) : 0,
      },
    };
  }

  private buildEmptyEvidenceResponse<T extends KpiEvidenceType>(
    mappedTarget: ReturnType<typeof mapKpiTarget>,
    evidenceType: T,
    page: number,
    pageSize: number,
    existingResult: KpiResult | undefined,
    useRecordedValueAsTotal = false,
  ) {
    const recordedActualValue = Number(existingResult?.actualValue ?? 0);
    return this.buildEvidenceResponse({
      mappedTarget,
      evidenceType,
      items: [],
      page,
      pageSize,
      total: 0,
      totalValue: useRecordedValueAsTotal ? recordedActualValue : 0,
      existingResult,
    });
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
    const existingResult = await findExistingResultForTarget(
      this.resultRepository,
      organizationId,
      target,
      scopeHash,
    );
    const mappedTarget = mapKpiTarget(target, def);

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
    mappedTarget: ReturnType<typeof mapKpiTarget>,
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

    return this.buildEvidenceResponse({
      mappedTarget,
      evidenceType: 'TASK_DRIVEN',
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
      page,
      pageSize,
      total,
      totalValue: recordedActualValue,
      existingResult,
    });
  }

  private async getEstimateDossierEvidence(
    organizationId: string,
    target: KpiTarget,
    mappedTarget: ReturnType<typeof mapKpiTarget>,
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
      applyCountablePostApprovalDossierFilter(
        this.estimateRepository
          .createQueryBuilder('estimate')
          .innerJoinAndSelect('estimate.dossier', 'dossier')
          .leftJoinAndSelect('dossier.customer', 'evidenceCustomer')
          .where('estimate.organizationId = :organizationId', {
            organizationId,
          })
          .andWhere('estimate.id IN (:...estimateIds)', { estimateIds }),
        'dossier',
      )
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

    return this.buildEvidenceResponse({
      mappedTarget,
      evidenceType: 'ESTIMATE_DOSSIERS',
      items,
      page,
      pageSize,
      total,
      totalValue,
      existingResult,
    });
  }

  private async getDossierEvidence(
    organizationId: string,
    target: KpiTarget,
    mappedTarget: ReturnType<typeof mapKpiTarget>,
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
    const wonStatuses = getWonDossierStatuses(effectiveFilters);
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
        ? await this.evaluationService.calculateLiveDossierCount(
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

    return this.buildEvidenceResponse({
      mappedTarget,
      evidenceType: 'DOSSIERS',
      items,
      page,
      pageSize,
      total,
      totalValue,
      existingResult,
      extraSummary: { wonCount },
    });
  }

  private async getCustomerEvidence(
    organizationId: string,
    target: KpiTarget,
    mappedTarget: ReturnType<typeof mapKpiTarget>,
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

    return this.buildEvidenceResponse({
      mappedTarget,
      evidenceType: 'CUSTOMERS',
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
      page,
      pageSize,
      total,
      totalValue: total,
      existingResult,
    });
  }

  private async getSupplierEvidence(
    organizationId: string,
    target: KpiTarget,
    mappedTarget: ReturnType<typeof mapKpiTarget>,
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
    const qb = this.evaluationService.buildScopedSupplierQueryBuilder(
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

    return this.buildEvidenceResponse({
      mappedTarget,
      evidenceType: 'SUPPLIERS',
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
      page,
      pageSize,
      total,
      totalValue: total,
      existingResult,
    });
  }
}
