import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  Repository,
  In,
  OptimisticLockVersionMismatchError,
} from 'typeorm';
import { Estimate } from './entities/estimate.entity';
import { EstimateRevenueLine } from './entities/estimate-revenue-line.entity';
import { EstimateCostLine } from './entities/estimate-cost-line.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Customer } from '../customers/entities/customer.entity';
import {
  normalizeCustomerEmail,
  normalizeCustomerPhone,
} from '../imports/customer-contact-policy';
import { QueryEstimateDto } from './dto/query-estimate.dto';
import { CreateEstimateDto } from './dto/create-estimate.dto';
import { UpdateEstimateDto } from './dto/update-estimate.dto';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { DossiersService } from '../dossiers/dossiers.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { PaginatedResponse } from '../../common/interfaces/api-response.interface';
import { DossierStatus, EstimateStatus } from '../../common/enums';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DossierWorkflowService } from '../approvals/dossier-workflow.service';
import { RedisService } from '../../common/redis/redis.service';
import { KpisService } from '../kpis/kpis.service';
import {
  AuditAction,
  AuditEntityType,
} from '../audit-logs/audit-event.constants';
import { computeLineAmounts } from '../../common/utils/estimate-valuation.util';
import { FinancialReadModelService } from '../financials/financial-read-model.service';

const ESTIMATE_MUTATION_PERMS = [
  'estimate.create',
  'estimate.update',
  'dossier.update',
  'dossier.manage.all',
  'dossier.manage.own',
];

const FORBIDDEN_GENERIC_UPDATE_ESTIMATE_STATUSES = new Set<EstimateStatus>([
  EstimateStatus.IN_REVIEW,
  EstimateStatus.APPROVED,
  EstimateStatus.REJECTED,
  EstimateStatus.NEED_CHANGES,
  EstimateStatus.SUPERSEDED,
]);

function removeSourceAmountNote(note?: string): string | undefined {
  const cleaned = note
    ?.replace(/(?:^|;\s*)Số tiền nguồn:\s*[^;]*/gi, '')
    .replace(/^\s*;\s*|\s*;\s*$/g, '')
    .trim();
  return cleaned || undefined;
}

@Injectable()
export class EstimatesService {
  constructor(
    @InjectRepository(Estimate)
    private readonly estimateRepository: Repository<Estimate>,
    @InjectRepository(EstimateRevenueLine)
    private readonly revenueLineRepository: Repository<EstimateRevenueLine>,
    @InjectRepository(EstimateCostLine)
    private readonly costLineRepository: Repository<EstimateCostLine>,
    @InjectRepository(Supplier)
    private readonly supplierRepository: Repository<Supplier>,
    private readonly dossiersService: DossiersService,
    private readonly dossierAccessPolicy: DossierAccessPolicyService,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataSource: DataSource,
    private readonly financialReadModel: FinancialReadModelService,
    @Optional()
    private readonly dossierWorkflowService?: DossierWorkflowService,
    @Optional()
    private readonly redisService?: RedisService,
    @Optional()
    private readonly kpisService?: KpisService,
  ) {}

  private async validateSuppliersOwnership(
    costLines: Array<{ supplierId?: string | null }>,
    organizationId: string,
  ): Promise<void> {
    const supplierIds = Array.from(
      new Set(
        costLines
          .map((l) => l.supplierId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    if (supplierIds.length > 0) {
      const count = await this.supplierRepository.count({
        where: { id: In(supplierIds), organizationId },
      });
      if (count !== supplierIds.length) {
        throw new BadRequestException(
          'Một hoặc nhiều nhà cung cấp không hợp lệ hoặc không thuộc tổ chức của bạn',
        );
      }
    }
  }

  async findAll(
    user: CurrentUserPayload,
    queryDto: QueryEstimateDto,
  ): Promise<PaginatedResponse<Estimate>> {
    const { page, limit, search, dossierId, status } = queryDto;
    const organizationId = user.organizationId;

    const queryBuilder = this.estimateRepository
      .createQueryBuilder('estimate')
      .leftJoinAndSelect(
        'estimate.dossier',
        'dossier',
        'dossier.organizationId = estimate.organizationId',
      )
      .leftJoinAndSelect(
        'dossier.customer',
        'customer',
        'customer.organizationId = dossier.organizationId',
      )
      .where('estimate.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.organizationId = :organizationId', { organizationId });

    this.dossierAccessPolicy.applyVisibilityScope(
      queryBuilder,
      'dossier',
      user,
    );

    if (dossierId) {
      queryBuilder.andWhere('estimate.dossierId = :dossierId', { dossierId });
    }

    if (status) {
      queryBuilder.andWhere('estimate.status = :status', { status });
    }

    if (search) {
      queryBuilder.andWhere(
        '(estimate.note ILIKE :search OR estimate.currency ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    queryBuilder
      .orderBy('estimate.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await queryBuilder.getManyAndCount();
    const totalPages = Math.ceil(total / limit);

    if (items.length > 0) {
      const estimateIds = items.map((e) => e.id);
      const totalsMap =
        await this.financialReadModel.getValuedTotalsByEstimateIds(
          organizationId,
          estimateIds,
        );

      items.forEach((item) => {
        const totals = totalsMap.get(item.id);
        (item as any).totalRevenue = totals?.revenueNet ?? 0;
        (item as any).totalCost = totals?.costNet ?? 0;
        (item as any).totalProfit = totals?.profit ?? 0;
        (item as any).revenueGross = totals?.revenueGross ?? 0;
        (item as any).costGross = totals?.costGross ?? 0;
        (item as any).profitMargin = totals?.marginPercent ?? 0;
      });
    }

    return {
      data: items,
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
  ): Promise<Estimate> {
    const organizationId = user.organizationId;
    const estimate = await this.estimateRepository.findOne({
      where: { id, organizationId },
      relations: {
        dossier: { customer: true },
        revenueLines: { unit: true, passengerType: true },
        costLines: { unit: true, serviceCategory: true, supplier: true },
      },
      order: {
        revenueLines: { sortOrder: 'ASC' },
        costLines: { sortOrder: 'ASC' },
      },
    });

    if (!estimate) {
      throw new NotFoundException(`Không tìm thấy bản báo giá với ID "${id}"`);
    }

    const verifiedDossier = await this.dossierAccessPolicy.assertCanView(
      user,
      estimate.dossierId,
    );
    if (!estimate.dossier) {
      estimate.dossier = verifiedDossier;
    }

    if (logSensitiveView) {
      await this.auditLogsService.record({
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: AuditAction.ESTIMATE_VIEWED,
        entityType: AuditEntityType.ESTIMATE,
        entityId: id,
        afterData: { fields: ['revenueLines', 'costLines', 'supplierCosts'] },
      });
    }

    const taxRates = await this.financialReadModel.getFinancialTaxRates(organizationId);
    const valuation = this.financialReadModel.valuateLoadedEstimate(
      estimate.revenueLines || [],
      estimate.costLines || [],
      taxRates,
    );
    (estimate as any).totalRevenue = valuation.revenueNet;
    (estimate as any).totalCost = valuation.costNet;
    (estimate as any).totalProfit = valuation.profit;
    (estimate as any).revenueGross = valuation.revenueGross;
    (estimate as any).costGross = valuation.costGross;
    (estimate as any).profitMargin = valuation.marginPercent;

    return estimate;
  }

  async create(
    user: CurrentUserPayload,
    createEstimateDto: CreateEstimateDto,
  ): Promise<Estimate> {
    const {
      dossierId,
      revenueLines = [],
      costLines = [],
      ...dtoData
    } = createEstimateDto;
    const organizationId = user.organizationId;

    // Verify dossier exists and is authorized (without recording spurious DOSSIER_VIEWED audit)
    const initialDossier = await this.dossiersService.findOne(
      user,
      dossierId,
      false,
    );

    // Verify suppliers belong to organization
    if (costLines.length > 0) {
      await this.validateSuppliersOwnership(costLines, organizationId);
    }

    const savedEstimate = await this.dataSource.transaction(async (manager) => {
      const txDossierRepo = manager.getRepository(Dossier);
      const txEstRepo = manager.getRepository(Estimate);
      const txRevRepo = manager.getRepository(EstimateRevenueLine);
      const txCostRepo = manager.getRepository(EstimateCostLine);

      const lockedDossier = await txDossierRepo
        .createQueryBuilder('dossier')
        .setLock('pessimistic_write')
        .where('dossier.id = :dossierId', { dossierId })
        .andWhere('dossier.organizationId = :organizationId', {
          organizationId,
        })
        .getOne();

      if (!lockedDossier) {
        throw new NotFoundException(
          `Không tìm thấy hồ sơ với ID "${dossierId}"`,
        );
      }

      this.dossierAccessPolicy.assertCanMutate(
        user,
        { ...(initialDossier || {}), ...lockedDossier },
        dossierId,
        { allowedPermissions: ESTIMATE_MUTATION_PERMS },
      );

      if (
        lockedDossier.status === DossierStatus.COMPLETED ||
        lockedDossier.status === DossierStatus.LOCKED ||
        lockedDossier.status === DossierStatus.CANCELLED
      ) {
        throw new BadRequestException(
          'Hồ sơ đã hoàn thành hoặc bị khóa, không thể tạo mới bản dự toán',
        );
      }

      // Compute next monotonic revision number under parent Dossier lock
      const maxVersionRow = await txEstRepo
        .createQueryBuilder('estimate')
        .withDeleted()
        .select('COALESCE(MAX(estimate.versionNo), 0)', 'maxVersionNo')
        .where('estimate.dossierId = :dossierId', { dossierId })
        .andWhere('estimate.organizationId = :organizationId', {
          organizationId,
        })
        .getRawOne<{ maxVersionNo?: string | number | null }>();
      const versionNo = Number(maxVersionRow?.maxVersionNo ?? 0) + 1;

      // Calculate math values for lines and assign organizationId (strip client line IDs on create)
      const processedRevenueLines = revenueLines.map((line) => {
        const { id: _ignoredLineId, ...lineData } = line;
        const { multiplier, vatRate, netAmount, grossAmount } =
          computeLineAmounts(line);
        return txRevRepo.create({
          ...lineData,
          organizationId,
          multiplier,
          vatRate,
          netAmount,
          grossAmount,
        });
      });

      const processedCostLines = costLines.map((line) => {
        const { id: _ignoredLineId, ...lineData } = line;
        const { multiplier, vatRate, netAmount, grossAmount } =
          computeLineAmounts(line);
        return txCostRepo.create({
          ...lineData,
          organizationId,
          multiplier,
          vatRate,
          sourceAmount: line.sourceAmount ?? null,
          netAmount,
          grossAmount,
        });
      });

      const customerSnapshot = await this.resolveCustomerContactSnapshot(
        manager,
        initialDossier,
        lockedDossier,
        organizationId,
      );

      const estimate = txEstRepo.create({
        ...dtoData,
        dossierId,
        organizationId,
        versionNo,
        status: EstimateStatus.DRAFT,
        createdBy: user.id,
        ...customerSnapshot,
        revenueLines: processedRevenueLines,
        costLines: processedCostLines,
      });

      return txEstRepo.save(estimate);
    });

    await this.auditLogsService.record({
      organizationId,
      actorUserId: user.id,
      action: AuditAction.ESTIMATE_CREATED,
      entityType: AuditEntityType.ESTIMATE,
      entityId: savedEstimate.id,
      afterData: this.auditSnapshot(savedEstimate),
    });
    return savedEstimate;
  }

  async update(
    user: CurrentUserPayload,
    id: string,
    updateEstimateDto: UpdateEstimateDto,
  ): Promise<Estimate> {
    const estimate = await this.findOne(user, id, false);
    const organizationId = user.organizationId;
    const beforeData = this.auditSnapshot(estimate);
    const previousStatus = estimate.status;
    const previousValue = this.totalRevenue(estimate);

    const {
      status,
      note,
      currency,
      revenueLines,
      costLines,
      version: expectedVersion,
    } = updateEstimateDto;

    this.dossierAccessPolicy.assertCanMutate(
      user,
      estimate.dossier,
      estimate.dossierId,
      { allowedPermissions: ESTIMATE_MUTATION_PERMS },
    );

    if (expectedVersion !== undefined && estimate.version !== expectedVersion) {
      throw new ConflictException(
        'Bản báo giá đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
      );
    }

    this.resolveUpdateTransition(
      estimate.status,
      estimate.dossier?.status,
      status ?? estimate.status,
      status,
    );

    if (costLines && costLines.length > 0) {
      await this.validateSuppliersOwnership(costLines, organizationId);
    }

    // Wrap validation, line sync, and estimate save in an atomic database transaction with pessimistic_write locks
    const {
      updatedEstimate,
      dossierStatus,
      revisedDossierStatus,
      wasApproved,
      salesUserId,
      dossierCreatedAt,
    } = await this.dataSource.transaction(async (manager) => {
      const txDossierRepo = manager.getRepository(Dossier);
      const revRepo = manager.getRepository(EstimateRevenueLine);
      const costRepo = manager.getRepository(EstimateCostLine);
      const estRepo = manager.getRepository(Estimate);

      let lockedDossier: Dossier | null = null;
      if (estimate.dossierId) {
        lockedDossier = await txDossierRepo
          .createQueryBuilder('dossier')
          .setLock('pessimistic_write')
          .where('dossier.id = :dossierId', {
            dossierId: estimate.dossierId,
          })
          .andWhere('dossier.organizationId = :organizationId', {
            organizationId,
          })
          .getOne();
        if (!lockedDossier) {
          throw new NotFoundException(
            `Không tìm thấy hồ sơ với ID "${estimate.dossierId}"`,
          );
        }
      }

      const lockedEstimate = await estRepo
        .createQueryBuilder('estimate')
        .setLock('pessimistic_write')
        .where('estimate.id = :id', { id })
        .andWhere('estimate.organizationId = :organizationId', {
          organizationId,
        })
        .getOne();
      if (!lockedEstimate) {
        throw new NotFoundException(
          `Không tìm thấy bản báo giá với ID "${id}"`,
        );
      }

      if (
        expectedVersion !== undefined &&
        lockedEstimate.version !== expectedVersion
      ) {
        throw new ConflictException(
          'Bản báo giá đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
        );
      }

      if (
        estimate.version !== undefined &&
        lockedEstimate.version !== undefined &&
        lockedEstimate.version !== estimate.version
      ) {
        throw new ConflictException(
          'Bản báo giá đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
        );
      }

      const currentDossierStatus =
        lockedDossier?.status ?? estimate.dossier?.status;
      if (lockedDossier) {
        this.dossierAccessPolicy.assertCanMutate(
          user,
          { ...(estimate.dossier || {}), ...lockedDossier },
          lockedDossier.id,
          { allowedPermissions: ESTIMATE_MUTATION_PERMS },
        );
      }
      const currentStatus = lockedEstimate.status;
      const { isApprovedEstimate, nextStatus } = this.resolveUpdateTransition(
        currentStatus,
        currentDossierStatus,
        status ?? currentStatus,
        status,
      );

      if (nextStatus !== currentStatus) {
        lockedEstimate.status = nextStatus;
        if (nextStatus === EstimateStatus.SUBMITTED) {
          lockedEstimate.submittedBy = user.id;
          lockedEstimate.submittedAt = new Date();
          const customerSnapshot = await this.resolveCustomerContactSnapshot(
            manager,
            estimate.dossier,
            lockedDossier,
            organizationId,
          );
          Object.assign(lockedEstimate, customerSnapshot);
        }
        if (currentStatus === EstimateStatus.APPROVED) {
          lockedEstimate.approvedBy = null;
          lockedEstimate.approvedAt = null;
        }
      }

      if (note !== undefined) lockedEstimate.note = note;
      if (currency !== undefined) lockedEstimate.currency = currency;

      // Sync revenue lines (validate all line IDs BEFORE any deletes)
      if (revenueLines) {
        const existingRevenueLines =
          typeof revRepo.find === 'function'
            ? await revRepo.find({ where: { estimateId: id, organizationId } })
            : (estimate.revenueLines ?? lockedEstimate.revenueLines ?? []);
        const existingRevenueMap = new Map(
          existingRevenueLines.map((el) => [el.id, el]),
        );

        for (const line of revenueLines) {
          if (line.id && !existingRevenueMap.has(line.id)) {
            throw new BadRequestException(
              `Dòng doanh thu "${line.id}" không tồn tại hoặc không thuộc dự toán này`,
            );
          }
        }

        const inputIds = revenueLines
          .map((l) => l.id)
          .filter(Boolean) as string[];
        const idsToDelete = existingRevenueLines
          .map((l) => l.id)
          .filter((eid) => !inputIds.includes(eid));
        if (idsToDelete.length > 0) {
          await revRepo.delete(idsToDelete);
        }

        lockedEstimate.revenueLines = revenueLines.map((line) => {
          const { multiplier, vatRate, netAmount, grossAmount } =
            computeLineAmounts(line);

          if (line.id) {
            const existing = existingRevenueMap.get(line.id)!;
            return Object.assign(existing, {
              ...line,
              organizationId,
              estimateId: id,
              multiplier,
              vatRate,
              netAmount,
              grossAmount,
            });
          } else {
            const { id: _ignoredLineId, ...lineData } = line;
            return revRepo.create({
              ...lineData,
              organizationId,
              estimateId: id,
              multiplier,
              vatRate,
              netAmount,
              grossAmount,
            });
          }
        });
      }

      // Sync cost lines (validate all line IDs BEFORE any deletes)
      if (costLines) {
        const existingCostLines =
          typeof costRepo.find === 'function'
            ? await costRepo.find({ where: { estimateId: id, organizationId } })
            : (estimate.costLines ?? lockedEstimate.costLines ?? []);
        const existingCostMap = new Map(
          existingCostLines.map((el) => [el.id, el]),
        );

        for (const line of costLines) {
          if (line.id && !existingCostMap.has(line.id)) {
            throw new BadRequestException(
              `Dòng chi phí "${line.id}" không tồn tại hoặc không thuộc dự toán này`,
            );
          }
        }

        const inputIds = costLines.map((l) => l.id).filter(Boolean) as string[];
        const idsToDelete = existingCostLines
          .map((l) => l.id)
          .filter((eid) => !inputIds.includes(eid));
        if (idsToDelete.length > 0) {
          await costRepo.delete(idsToDelete);
        }

        lockedEstimate.costLines = costLines.map((line) => {
          const { multiplier, vatRate, netAmount, grossAmount } =
            computeLineAmounts(line);

          if (line.id) {
            const existing = existingCostMap.get(line.id)!;
            const sourceAmount =
              line.sourceAmount === null
                ? null
                : (line.sourceAmount ?? existing.sourceAmount ?? null);
            const cleanedNote =
              sourceAmount === null
                ? removeSourceAmountNote(line.note ?? existing.note)
                : line.note;
            return Object.assign(existing, {
              ...line,
              organizationId,
              estimateId: id,
              multiplier,
              vatRate,
              sourceAmount,
              note: cleanedNote,
              netAmount,
              grossAmount,
            });
          } else {
            const { id: _ignoredLineId, ...lineData } = line;
            return costRepo.create({
              ...lineData,
              organizationId,
              estimateId: id,
              multiplier,
              vatRate,
              sourceAmount: line.sourceAmount ?? null,
              netAmount,
              grossAmount,
            });
          }
        });
      }

      lockedEstimate.updatedAt = new Date();

      try {
        const saved = await estRepo.save(lockedEstimate);
        saved.dossier ??= lockedDossier ?? estimate.dossier;

        // Atomic revision transition inside the transaction (Ticket 05)
        let revisedDossierStatus: DossierStatus | undefined;
        if (
          lockedDossier &&
          (isApprovedEstimate || currentDossierStatus === DossierStatus.EDITING)
        ) {
          if (this.dossierWorkflowService) {
            const revisionResult =
              await this.dossierWorkflowService.reviseApprovedEstimateInTx(
                manager,
                {
                  user,
                  dossier: lockedDossier,
                  estimate: saved,
                  wasApproved: isApprovedEstimate,
                  targetEstimateStatus: saved.status,
                },
              );
            revisedDossierStatus = revisionResult.targetDossierStatus;
          } else {
            // Direct transactional fallback
            const targetDossierStatus =
              saved.status === EstimateStatus.SUBMITTED
                ? DossierStatus.RESUBMITTED
                : DossierStatus.EDITING;
            if (currentDossierStatus !== targetDossierStatus) {
              lockedDossier.status = targetDossierStatus;
              await manager.save(Dossier, lockedDossier);
              revisedDossierStatus = targetDossierStatus;
            }
          }
        }

        return {
          updatedEstimate: saved,
          dossierStatus: currentDossierStatus,
          revisedDossierStatus,
          wasApproved: isApprovedEstimate,
          salesUserId:
            lockedDossier?.salesUserId ?? estimate.dossier?.salesUserId,
          dossierCreatedAt:
            lockedDossier?.createdAt ?? estimate.dossier?.createdAt,
        };
      } catch (err) {
        if (err instanceof OptimisticLockVersionMismatchError) {
          throw new ConflictException(
            'Bản báo giá đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi lưu.',
          );
        }
        throw err;
      }
    });

    // Invalidate dashboard analytics cache and record audit log on revision
    if (wasApproved || dossierStatus === DossierStatus.EDITING) {
      if (this.redisService) {
        try {
          await this.redisService.delByPattern(`dashboard:*${organizationId}*`);
        } catch (cacheErr: any) {
          // ignore cache error
        }
      }
      if (revisedDossierStatus && revisedDossierStatus !== dossierStatus) {
        await this.auditLogsService.record({
          organizationId,
          actorUserId: user.id,
          action: AuditAction.DOSSIER_STATUS_CHANGED,
          entityType: AuditEntityType.DOSSIER,
          entityId: estimate.dossierId,
          beforeData: { status: dossierStatus },
          afterData: { status: revisedDossierStatus },
        });
      }
    }
    if (
      this.kpisService &&
      salesUserId &&
      (wasApproved || updatedEstimate.status === EstimateStatus.APPROVED)
    ) {
      try {
        await this.kpisService.syncLiveKpisForSalesUser(
          organizationId,
          salesUserId,
          [new Date(), dossierCreatedAt],
        );
      } catch {
        // Non-blocking KPI sync after estimate update
      }
    }
    const afterData = this.auditSnapshot(updatedEstimate);
    await this.auditLogsService.record({
      organizationId,
      actorUserId: user.id,
      action: AuditAction.ESTIMATE_UPDATED,
      entityType: AuditEntityType.ESTIMATE,
      entityId: id,
      beforeData,
      afterData,
    });
    if (previousStatus !== updatedEstimate.status) {
      await this.auditLogsService.record({
        organizationId,
        actorUserId: user.id,
        action: AuditAction.ESTIMATE_STATUS_CHANGED,
        entityType: AuditEntityType.ESTIMATE,
        entityId: id,
        beforeData: { status: previousStatus },
        afterData: { status: updatedEstimate.status },
      });
    }
    const updatedValue = this.totalRevenue(updatedEstimate);
    if (previousValue !== updatedValue) {
      await this.auditLogsService.record({
        organizationId,
        actorUserId: user.id,
        action: AuditAction.ESTIMATE_VALUE_CHANGED,
        entityType: AuditEntityType.ESTIMATE,
        entityId: id,
        beforeData: { totalRevenue: previousValue },
        afterData: { totalRevenue: updatedValue },
      });
    }
    return updatedEstimate;
  }

  async remove(user: CurrentUserPayload, id: string): Promise<void> {
    const estimate = await this.findOne(user, id, false);
    const organizationId = user.organizationId;

    await this.dataSource.transaction(async (manager) => {
      const txDossierRepo = manager.getRepository(Dossier);
      const txEstRepo = manager.getRepository(Estimate);

      let lockedDossier: Dossier | null = null;
      if (estimate.dossierId) {
        lockedDossier = await txDossierRepo
          .createQueryBuilder('dossier')
          .setLock('pessimistic_write')
          .where('dossier.id = :dossierId', {
            dossierId: estimate.dossierId,
          })
          .andWhere('dossier.organizationId = :organizationId', {
            organizationId,
          })
          .getOne();

        if (!lockedDossier) {
          throw new NotFoundException(
            `Không tìm thấy hồ sơ với ID "${estimate.dossierId}"`,
          );
        }

        this.dossierAccessPolicy.assertCanMutate(
          user,
          { ...(estimate.dossier || {}), ...lockedDossier },
          lockedDossier.id,
          { allowedPermissions: ESTIMATE_MUTATION_PERMS },
        );

        if (
          lockedDossier.status === DossierStatus.COMPLETED ||
          lockedDossier.status === DossierStatus.LOCKED ||
          lockedDossier.status === DossierStatus.CANCELLED
        ) {
          throw new BadRequestException(
            'Hồ sơ đã hoàn thành hoặc bị khóa, không thể xóa dự toán',
          );
        }
      }

      const lockedEstimate = await txEstRepo
        .createQueryBuilder('estimate')
        .setLock('pessimistic_write')
        .where('estimate.id = :id', { id })
        .andWhere('estimate.organizationId = :organizationId', {
          organizationId,
        })
        .getOne();

      if (!lockedEstimate) {
        throw new NotFoundException(
          `Không tìm thấy bản báo giá với ID "${id}"`,
        );
      }

      if (
        lockedEstimate.status === EstimateStatus.APPROVED ||
        lockedEstimate.status === EstimateStatus.SUPERSEDED
      ) {
        throw new BadRequestException(
          'Không thể xóa bản dự toán đã được duyệt hoặc đã bị thay thế',
        );
      }

      await txEstRepo.softRemove(lockedEstimate);
    });

    await this.auditLogsService.record({
      organizationId,
      actorUserId: user.id,
      action: AuditAction.ESTIMATE_DELETED,
      entityType: AuditEntityType.ESTIMATE,
      entityId: id,
      beforeData: this.auditSnapshot(estimate),
    });
  }

  private async resolveCustomerContactSnapshot(
    manager: { getRepository?: (entity: any) => Repository<any> },
    dossierWithCustomer: Dossier | null | undefined,
    lockedDossier: Dossier | null | undefined,
    organizationId: string,
  ): Promise<{
    customerPhoneSnapshot: string | null;
    customerEmailSnapshot: string | null;
    contactSnapshotAt: Date;
  }> {
    const customerId =
      lockedDossier?.customerId ?? dossierWithCustomer?.customerId;
    let customer: Customer | undefined;
    if (customerId && typeof manager?.getRepository === 'function') {
      const txCustomerRepo = manager.getRepository(Customer);
      if (typeof txCustomerRepo?.findOne === 'function') {
        customer =
          (await txCustomerRepo.findOne({
            where: { id: customerId, organizationId },
          })) ?? undefined;
      }
    }
    if (!customer) {
      customer = dossierWithCustomer?.customer;
    }
    return {
      customerPhoneSnapshot: normalizeCustomerPhone(customer?.phone) || null,
      customerEmailSnapshot: normalizeCustomerEmail(customer?.email) || null,
      contactSnapshotAt: new Date(),
    };
  }

  private totalRevenue(estimate: Estimate): number {
    return (estimate.revenueLines ?? []).reduce(
      (total, line) => total + Number(line.netAmount || 0),
      0,
    );
  }

  private auditSnapshot(estimate: Estimate): Record<string, unknown> {
    return {
      dossierId: estimate.dossierId,
      versionNo: estimate.versionNo,
      status: estimate.status,
      currency: estimate.currency,
      totalRevenue: this.totalRevenue(estimate),
      revenueLineCount: estimate.revenueLines?.length ?? 0,
      costLineCount: estimate.costLines?.length ?? 0,
    };
  }

  private resolveUpdateTransition(
    currentStatus: EstimateStatus,
    currentDossierStatus: DossierStatus | undefined,
    requestedStatus: EstimateStatus,
    explicitRequestedStatus?: EstimateStatus,
  ): { isApprovedEstimate: boolean; nextStatus: EstimateStatus } {
    if (
      explicitRequestedStatus !== undefined &&
      FORBIDDEN_GENERIC_UPDATE_ESTIMATE_STATUSES.has(explicitRequestedStatus)
    ) {
      throw new BadRequestException(
        'Không thể chuyển trạng thái phê duyệt dự toán qua API cập nhật chung. Vui lòng sử dụng quy trình duyệt hồ sơ.',
      );
    }

    if (currentStatus === EstimateStatus.SUPERSEDED) {
      throw new BadRequestException(
        'Bản báo giá đã được thay thế, không thể chỉnh sửa thông tin',
      );
    }

    if (currentStatus === EstimateStatus.IN_REVIEW) {
      throw new BadRequestException(
        'Bản báo giá đang trong quy trình duyệt, không thể chỉnh sửa trực tiếp',
      );
    }

    if (
      currentDossierStatus === DossierStatus.LOCKED ||
      currentDossierStatus === DossierStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Hồ sơ đã bị khóa an toàn, không thể chỉnh sửa dự toán',
      );
    }

    const isApprovedEstimate = currentStatus === EstimateStatus.APPROVED;
    if (
      currentDossierStatus === DossierStatus.COMPLETED &&
      !isApprovedEstimate
    ) {
      throw new BadRequestException(
        'Hồ sơ đã hoàn thành, không thể chỉnh sửa bản dự toán chưa được duyệt',
      );
    }
    if (
      isApprovedEstimate &&
      currentDossierStatus !== DossierStatus.APPROVED &&
      currentDossierStatus !== DossierStatus.EDITING &&
      currentDossierStatus !== DossierStatus.COMPLETED
    ) {
      throw new BadRequestException(
        'Chỉ có thể sửa dự toán khi hồ sơ đang ở trạng thái Đã duyệt hoặc Hoàn thành',
      );
    }

    const nextStatus = isApprovedEstimate
      ? requestedStatus === EstimateStatus.SUBMITTED
        ? EstimateStatus.SUBMITTED
        : EstimateStatus.EDITING
      : requestedStatus;

    if (nextStatus !== currentStatus) {
      if (
        !(isApprovedEstimate && nextStatus === EstimateStatus.EDITING) &&
        !(isApprovedEstimate && nextStatus === EstimateStatus.SUBMITTED)
      ) {
        this.validateStatusTransition(currentStatus, nextStatus);
      }
    }

    return { isApprovedEstimate, nextStatus };
  }

  private validateStatusTransition(
    current: EstimateStatus,
    next: EstimateStatus,
  ) {
    if (current === next) return;

    const validTransitions: Record<EstimateStatus, EstimateStatus[]> = {
      [EstimateStatus.DRAFT]: [EstimateStatus.SUBMITTED],
      [EstimateStatus.SUBMITTED]: [EstimateStatus.DRAFT],
      [EstimateStatus.IN_REVIEW]: [],
      [EstimateStatus.NEED_CHANGES]: [
        EstimateStatus.DRAFT,
        EstimateStatus.SUBMITTED,
      ],
      [EstimateStatus.EDITING]: [EstimateStatus.SUBMITTED],
      [EstimateStatus.APPROVED]: [
        EstimateStatus.EDITING,
        EstimateStatus.SUBMITTED,
      ],
      [EstimateStatus.REJECTED]: [EstimateStatus.DRAFT],
      [EstimateStatus.SUPERSEDED]: [],
    };

    const allowed = validTransitions[current] || [];
    if (!allowed.includes(next)) {
      throw new BadRequestException(
        `Không thể chuyển đổi trạng thái báo giá từ ${current} sang ${next}`,
      );
    }
  }
}
