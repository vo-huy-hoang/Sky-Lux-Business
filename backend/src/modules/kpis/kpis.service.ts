import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { UploadFileOptions } from '../../shared/storage/storage.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { Customer } from '../customers/entities/customer.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Task } from '../tasks/entities/task.entity';
import { User } from '../users/entities/user.entity';
import { CompleteKpiTargetDto } from './dto/complete-kpi-target.dto';
import { CreateKpiTargetDto } from './dto/create-kpi-target.dto';
import {
  CreateKpiMetricDto,
  UpdateKpiMetricDto,
} from './dto/kpi-metric-definition.dto';
import { UpdateManualKpiActualDto } from './dto/manual-kpi-result.dto';
import { QueryKpiEvidenceDto } from './dto/query-kpi-evidence.dto';
import { QueryKpisDto } from './dto/query-kpis.dto';
import { QueryMyKpiDto } from './dto/query-my-kpi.dto';
import { UpdateKpiTargetDto } from './dto/update-kpi-target.dto';
import { KpiMetricDefinition } from './entities/kpi-metric-definition.entity';
import { KpiResult } from './entities/kpi-result.entity';
import { KpiTarget } from './entities/kpi-target.entity';
import type {
  KpiAccessContext,
  KpiMetricMetaSummary,
} from './kpi-policy.helper';
import { KpiCatalogService } from './services/kpi-catalog.service';
import { KpiEvaluationService } from './services/kpi-evaluation.service';
import { KpiEvidenceService } from './services/kpi-evidence.service';
import { KpiTargetService } from './services/kpi-target.service';

export type { KpiAccessContext, KpiMetricMetaSummary };

/**
 * Narrow behavior-preserving Facade over the KPI Catalog, Target, Evaluation, and Evidence modules.
 */
@Injectable()
export class KpisService {
  private readonly catalogService: KpiCatalogService;
  private readonly targetService: KpiTargetService;
  private readonly evaluationService: KpiEvaluationService;
  private readonly evidenceService: KpiEvidenceService;

  constructor(
    @InjectRepository(KpiTarget)
    targetRepository: Repository<KpiTarget>,
    @InjectRepository(KpiResult)
    resultRepository: Repository<KpiResult>,
    @InjectRepository(Dossier)
    dossierRepository: Repository<Dossier>,
    @InjectRepository(Estimate)
    estimateRepository: Repository<Estimate>,
    @InjectRepository(EstimateRevenueLine)
    _revenueLineRepository: Repository<EstimateRevenueLine>,
    @InjectRepository(EstimateCostLine)
    _costLineRepository: Repository<EstimateCostLine>,
    @InjectRepository(User)
    userRepository: Repository<User>,
    financialReadModel: FinancialReadModelService,
    @Optional()
    notificationsService?: NotificationsService,
    @Optional()
    @InjectRepository(KpiMetricDefinition)
    metricDefinitionRepository?: Repository<KpiMetricDefinition>,
    @Optional()
    @InjectRepository(Customer)
    customerRepository?: Repository<Customer>,
    @Optional()
    @InjectRepository(Supplier)
    supplierRepository?: Repository<Supplier>,
    @Optional()
    attachmentsService?: AttachmentsService,
    @Optional()
    @InjectRepository(Task)
    rawTaskRepository?: Repository<Task>,
    @Optional()
    dataSource?: DataSource,
    @Optional()
    injectedCatalogService?: KpiCatalogService,
    @Optional()
    injectedTargetService?: KpiTargetService,
    @Optional()
    injectedEvaluationService?: KpiEvaluationService,
    @Optional()
    injectedEvidenceService?: KpiEvidenceService,
  ) {
    this.catalogService =
      injectedCatalogService ??
      new KpiCatalogService(metricDefinitionRepository);

    this.targetService =
      injectedTargetService ??
      new KpiTargetService(
        targetRepository,
        resultRepository,
        userRepository,
        this.catalogService,
        notificationsService,
        dataSource,
      );

    this.evaluationService =
      injectedEvaluationService ??
      new KpiEvaluationService(
        targetRepository,
        resultRepository,
        dossierRepository,
        userRepository,
        financialReadModel,
        this.catalogService,
        this.targetService,
        notificationsService,
        customerRepository,
        supplierRepository,
        attachmentsService,
        dataSource,
      );

    this.evidenceService =
      injectedEvidenceService ??
      new KpiEvidenceService(
        targetRepository,
        resultRepository,
        dossierRepository,
        estimateRepository,
        financialReadModel,
        this.catalogService,
        this.evaluationService,
        customerRepository,
        supplierRepository,
        attachmentsService,
        rawTaskRepository,
      );
  }

  findMetricDefinitions(
    organizationId: string,
    actor?: KpiAccessContext,
    includeInactive = false,
  ) {
    return this.catalogService.findMetricDefinitions(
      organizationId,
      actor,
      includeInactive,
    );
  }

  createMetricDefinition(
    organizationId: string,
    actor: KpiAccessContext,
    createDto: CreateKpiMetricDto,
  ) {
    return this.catalogService.createMetricDefinition(
      organizationId,
      actor,
      createDto,
    );
  }

  updateMetricDefinition(
    organizationId: string,
    id: string,
    actor: KpiAccessContext,
    updateDto: UpdateKpiMetricDto,
  ) {
    return this.catalogService.updateMetricDefinition(
      organizationId,
      id,
      actor,
      updateDto,
    );
  }

  getMetricLabelMap(organizationId: string): Promise<Map<string, string>> {
    return this.catalogService.getMetricLabelMap(organizationId);
  }

  findAssignableUsers(organizationId: string, access?: KpiAccessContext) {
    return this.targetService.findAssignableUsers(organizationId, access);
  }

  createKpiTarget(
    organizationId: string,
    actor: KpiAccessContext,
    createDto: CreateKpiTargetDto,
  ) {
    return this.targetService.createKpiTarget(organizationId, actor, createDto);
  }

  updateKpiTarget(
    organizationId: string,
    id: string,
    updateDto: UpdateKpiTargetDto,
    actor: KpiAccessContext,
  ) {
    return this.targetService.updateKpiTarget(
      organizationId,
      id,
      updateDto,
      actor,
    );
  }

  assertTargetAssignableToUser(
    organizationId: string,
    targetId: string,
    expectedAssigneeId?: string | null,
  ): Promise<void> {
    return this.targetService.assertTargetAssignableToUser(
      organizationId,
      targetId,
      expectedAssigneeId,
    );
  }

  assertActorCanRecordTaskLinkedCompletion(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
  ) {
    return this.targetService.assertActorCanRecordTaskLinkedCompletion(
      organizationId,
      targetId,
      actor,
    );
  }

  findMyKpi(organizationId: string, userId: string, queryDto: QueryMyKpiDto) {
    return this.evaluationService.findMyKpi(organizationId, userId, queryDto);
  }

  findAllKpis(
    organizationId: string,
    queryDto: QueryKpisDto,
    access?: KpiAccessContext,
  ) {
    return this.evaluationService.findAllKpis(organizationId, queryDto, access);
  }

  findSalesKpis(
    organizationId: string,
    queryDto: QueryKpisDto,
    access?: KpiAccessContext,
  ) {
    return this.evaluationService.findSalesKpis(
      organizationId,
      queryDto,
      access,
    );
  }

  syncLiveKpisForSalesUser(
    organizationId: string,
    salesUserId: string,
    referenceDates: Array<Date | string | undefined> = [],
  ) {
    return this.evaluationService.syncLiveKpisForSalesUser(
      organizationId,
      salesUserId,
      referenceDates,
    );
  }

  getTargetEvidence(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    queryDto: QueryKpiEvidenceDto,
  ) {
    return this.evidenceService.getTargetEvidence(
      organizationId,
      targetId,
      actor,
      queryDto,
    );
  }

  getAttachmentDownloadUrl(
    organizationId: string,
    targetId: string,
    attachmentId: string,
    actor: KpiAccessContext,
  ) {
    return this.evidenceService.getAttachmentDownloadUrl(
      organizationId,
      targetId,
      attachmentId,
      actor,
    );
  }

  recordManualActual(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    dto: UpdateManualKpiActualDto,
  ) {
    return this.evaluationService.recordManualActual(
      organizationId,
      targetId,
      actor,
      dto,
    );
  }

  toggleResultLock(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    isLocked: boolean,
  ) {
    return this.evaluationService.toggleResultLock(
      organizationId,
      targetId,
      actor,
      isLocked,
    );
  }

  completeKpiTarget(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    dto: CompleteKpiTargetDto,
    files?: UploadFileOptions[],
  ) {
    return this.evaluationService.completeKpiTarget(
      organizationId,
      targetId,
      actor,
      dto,
      files,
    );
  }

  recordTaskLinkedCompletion(
    organizationId: string,
    targetId: string,
    actor: KpiAccessContext,
    options: { taskId: string; taskTitle: string; note?: string },
  ) {
    return this.evaluationService.recordTaskLinkedCompletion(
      organizationId,
      targetId,
      actor,
      options,
    );
  }
}
