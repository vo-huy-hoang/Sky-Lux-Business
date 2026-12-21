import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  Logger,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, In, IsNull, Repository, SelectQueryBuilder } from 'typeorm';
import { Supplier } from './entities/supplier.entity';
import { SupplierType } from './entities/supplier-type.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { User } from '../users/entities/user.entity';
import { toPublicUser } from '../../common/utils/public-user';
import { QuerySupplierDto } from './dto/query-supplier.dto';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { BatchCreateSuppliersDto } from './dto/batch-create-suppliers.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import {
  QuerySupplierDossiersDto,
  SupplierDossierHistoryItem,
} from './dto/query-supplier-dossiers.dto';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { PaginatedResponse } from '../../common/interfaces/api-response.interface';
import { DossierStatus, EstimateStatus } from '../../common/enums';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { hasPermission } from '../../common/utils/permission.util';
import {
  LATEST_APPROVED_ESTIMATE_SUBQUERY,
  VALUED_COST_NET_SQL,
} from '../financials/financial-read-model.sql';
import {
  createTenantScopedRepository,
  TenantScopedRepositoryType,
} from '../../common/tenant';

export interface SupplierWithTotalAmount extends Supplier {
  totalAmount?: number;
}

@Injectable()
export class SuppliersService {
  private readonly logger = new Logger(SuppliersService.name);
  private readonly supplierRepository: TenantScopedRepositoryType<Supplier>;
  private readonly estimateCostLineRepository: TenantScopedRepositoryType<EstimateCostLine>;

  constructor(
    @InjectRepository(Supplier)
    supplierRepository: Repository<Supplier>,
    @InjectRepository(SupplierType)
    private readonly supplierTypeRepository: Repository<SupplierType>,
    @InjectRepository(EstimateCostLine)
    estimateCostLineRepository: Repository<EstimateCostLine>,
    private readonly financialReadModel: FinancialReadModelService,
    @Optional()
    private readonly auditLogsService?: AuditLogsService,
    @Optional()
    @InjectRepository(User)
    private readonly userRepository?: Repository<User>,
    @Optional()
    private readonly dossierAccessPolicy?: DossierAccessPolicyService,
  ) {
    this.supplierRepository = createTenantScopedRepository(supplierRepository);
    this.estimateCostLineRepository = createTenantScopedRepository(
      estimateCostLineRepository,
    );
  }

  /**
   * Resolve the text entered in the supplier form to the existing catalog
   * record, creating a catalog entry when this is a new supplier type.
   */
  private async findOrCreateSupplierType(
    name: string,
    organizationId: string,
    supplierTypeRepo: Repository<SupplierType> = this.supplierTypeRepository,
  ): Promise<SupplierType> {
    const trimmedName = name.trim();
    const existingType =
      (await supplierTypeRepo.findOne({
        where: { name: ILike(trimmedName), organizationId },
      })) ??
      (await supplierTypeRepo.findOne({
        where: {
          name: ILike(trimmedName),
          organizationId: IsNull(),
          isSystem: true,
        },
      }));
    if (existingType) return existingType;

    const baseCode =
      trimmedName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toUpperCase()
        .slice(0, 40) || 'CUSTOM';

    let code = baseCode;
    let suffix = 1;
    while (
      await supplierTypeRepo.findOne({
        where: [
          { code, organizationId },
          { code, organizationId: IsNull(), isSystem: true },
        ],
      })
    ) {
      code = `${baseCode.slice(0, 40 - String(suffix).length - 1)}-${suffix}`;
      suffix += 1;
    }

    const supplierType = supplierTypeRepo.create({
      code,
      name: trimmedName,
      status: 'ACTIVE',
      sortOrder: 0,
      organizationId,
    });
    return supplierTypeRepo.save(supplierType);
  }

  async findAll(
    user: CurrentUserPayload,
    queryDto: QuerySupplierDto,
  ): Promise<PaginatedResponse<SupplierWithTotalAmount>> {
    const page = Math.max(1, queryDto.page || 1);
    const limit = Math.min(
      100,
      Math.max(1, queryDto.pageSize || queryDto.limit || 20),
    );
    const { search, status, supplierTypeId, assignedSalesId } = queryDto;
    const organizationId = user.organizationId;

    const queryBuilder = this.supplierRepository
      .createQueryBuilder('supplier')
      .leftJoinAndSelect('supplier.supplierType', 'supplierType')
      .leftJoinAndSelect(
        'supplier.assignedSales',
        'assignedSales',
        'assignedSales.organizationId = supplier.organizationId',
      )
      .where('supplier.organizationId = :organizationId', { organizationId });

    if (status) {
      queryBuilder.andWhere('supplier.status = :status', { status });
    }

    if (supplierTypeId) {
      queryBuilder.andWhere('supplier.supplierTypeId = :supplierTypeId', {
        supplierTypeId,
      });
    }

    if (assignedSalesId) {
      queryBuilder.andWhere('supplier.assignedSalesId = :assignedSalesId', {
        assignedSalesId,
      });
    }

    if (search && search.trim()) {
      const keyword = `%${search.trim()}%`;
      queryBuilder.andWhere(
        '(supplier.code ILIKE :keyword OR supplier.name ILIKE :keyword OR supplier.phone ILIKE :keyword OR supplier.email ILIKE :keyword OR supplier.taxCode ILIKE :keyword OR supplier.contactName ILIKE :keyword)',
        { keyword },
      );
    }

    queryBuilder
      .orderBy('supplier.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await queryBuilder.getManyAndCount();
    const totalPages = Math.ceil(total / limit) || 1;

    if (items.length > 0) {
      const supplierIds = items.map((s) => s.id);
      const amountMap = await this.financialReadModel.getSupplierTotalsByIds(
        organizationId,
        supplierIds,
      );

      items.forEach((item: SupplierWithTotalAmount) => {
        item.totalAmount = amountMap.get(item.id) || 0;
        this.sanitizeSupplierAssignedSales(item, organizationId);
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
  ): Promise<SupplierWithTotalAmount> {
    const organizationId = user.organizationId;
    const supplier = await this.supplierRepository.findOne({
      where: { id, organizationId },
      relations: { supplierType: true, assignedSales: true },
    });

    if (!supplier) {
      throw new NotFoundException(
        `Không tìm thấy nhà cung cấp với ID "${id}" trong tổ chức`,
      );
    }

    this.sanitizeSupplierAssignedSales(supplier, organizationId);

    const amountMap = await this.financialReadModel.getSupplierTotalsByIds(
      organizationId,
      [id],
    );
    (supplier as SupplierWithTotalAmount).totalAmount = amountMap.get(id) || 0;

    return supplier;
  }

  async create(
    user: CurrentUserPayload,
    createSupplierDto: CreateSupplierDto,
  ): Promise<Supplier> {
    const {
      code,
      supplierTypeId,
      supplierTypeName,
      assignedSalesId,
      ...supplierData
    } = createSupplierDto;
    const organizationId = user.organizationId;

    const resolvedAssignedSalesId = await this.resolveCreateAssignedSalesId(
      user,
      organizationId,
      assignedSalesId,
    );

    // Check code uniqueness inside organization
    const existingCode = await this.supplierRepository.findOne({
      where: { code, organizationId },
    });
    if (existingCode) {
      throw new ConflictException(
        `Mã nhà cung cấp "${code}" đã tồn tại trong tổ chức`,
      );
    }

    let resolvedSupplierTypeId = supplierTypeId;
    if (supplierTypeName?.trim()) {
      const supplierType = await this.findOrCreateSupplierType(
        supplierTypeName,
        organizationId,
      );
      resolvedSupplierTypeId = supplierType.id;
    }

    // Validate a legacy supplierTypeId if provided directly by an API client.
    if (resolvedSupplierTypeId && !supplierTypeName?.trim()) {
      const existingType = await this.supplierTypeRepository.findOne({
        where: [
          { id: resolvedSupplierTypeId, organizationId },
          {
            id: resolvedSupplierTypeId,
            organizationId: IsNull(),
            isSystem: true,
          },
        ],
      });
      if (!existingType) {
        throw new NotFoundException(
          `Loại nhà cung cấp với ID "${resolvedSupplierTypeId}" không tồn tại`,
        );
      }
    }

    const supplier = this.supplierRepository.create({
      code,
      ...supplierData,
      ...(resolvedAssignedSalesId !== undefined
        ? { assignedSalesId: resolvedAssignedSalesId }
        : {}),
      supplierTypeId: resolvedSupplierTypeId,
      organizationId,
      status: createSupplierDto.status || 'ACTIVE',
    });

    const savedSupplier = await this.supplierRepository.save(supplier);
    this.logger.log(
      `Supplier created: ${savedSupplier.id} (${savedSupplier.code}) by user ${user.id}`,
    );

    return this.findOne(user, savedSupplier.id);
  }

  async batchCreate(
    user: CurrentUserPayload,
    batchDto: BatchCreateSuppliersDto,
  ): Promise<{
    total: number;
    imported: number;
    items: Supplier[];
  }> {
    const { suppliers } = batchDto;
    const organizationId = user.organizationId;

    if (!suppliers || suppliers.length === 0) {
      return { total: 0, imported: 0, items: [] };
    }

    // 1. Check duplicate codes within the payload itself
    const codeCounts = new Map<string, number>();
    for (const item of suppliers) {
      const code = item.code?.trim();
      if (!code) {
        throw new BadRequestException('Mã nhà cung cấp không được để trống');
      }
      codeCounts.set(code, (codeCounts.get(code) || 0) + 1);
    }

    const payloadDuplicates = Array.from(codeCounts.entries())
      .filter(([_, count]) => count > 1)
      .map(([code]) => code);

    if (payloadDuplicates.length > 0) {
      throw new ConflictException(
        `File import chứa mã nhà cung cấp bị trùng lặp: ${payloadDuplicates.join(', ')}`,
      );
    }

    // 2. Execute within an atomic transaction
    return this.supplierRepository.manager.transaction(async (manager) => {
      const supplierRepo = manager.getRepository(Supplier);
      const supplierTypeRepo = manager.getRepository(SupplierType);

      // Check duplicates against existing database records for this tenant
      const allCodes = Array.from(codeCounts.keys());
      const existingInDb = await supplierRepo.find({
        where: {
          organizationId,
          code: In(allCodes),
        },
        select: { id: true, code: true },
      });

      if (existingInDb.length > 0) {
        const existingCodes = existingInDb.map((s) => s.code);
        throw new ConflictException(
          `Mã nhà cung cấp đã tồn tại trong hệ thống: ${existingCodes.join(', ')}`,
        );
      }

      // Pre-resolve all distinct supplier types
      const supplierTypeCache = new Map<string, string>();

      // Validate any provided legacy supplierTypeIds
      const distinctTypeIds = Array.from(
        new Set(
          suppliers
            .filter((s) => s.supplierTypeId && !s.supplierTypeName?.trim())
            .map((s) => s.supplierTypeId as string),
        ),
      );

      if (distinctTypeIds.length > 0) {
        const validTypes = await supplierTypeRepo.find({
          where: [
            { id: In(distinctTypeIds), organizationId },
            {
              id: In(distinctTypeIds),
              organizationId: IsNull(),
              isSystem: true,
            },
          ],
        });
        const validIds = new Set(validTypes.map((t) => t.id));
        const invalidIds = distinctTypeIds.filter((id) => !validIds.has(id));
        if (invalidIds.length > 0) {
          throw new NotFoundException(
            `Các loại nhà cung cấp không tồn tại: ${invalidIds.join(', ')}`,
          );
        }
      }

      // Pre-resolve supplierTypeNames
      for (const item of suppliers) {
        const typeName = item.supplierTypeName?.trim();
        if (typeName && !supplierTypeCache.has(typeName)) {
          const typeEntity = await this.findOrCreateSupplierType(
            typeName,
            organizationId,
            supplierTypeRepo,
          );
          supplierTypeCache.set(typeName, typeEntity.id);
        }
      }

      const canAssignSales = this.canAssignSupplierSales(user);
      const isSalesActor = Boolean(user.roles?.includes('SALES'));
      if (!canAssignSales) {
        for (const item of suppliers) {
          if (
            item.assignedSalesId !== undefined &&
            item.assignedSalesId !== user.id
          ) {
            throw new ForbiddenException(
              'Chỉ quản lý mới có quyền gán nhân sự phụ trách cho người khác',
            );
          }
        }
      }

      const distinctAssignedSalesIds = Array.from(
        new Set(
          suppliers
            .map((item) => item.assignedSalesId)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      await this.assertAssignedSalesBatchInOrganization(
        organizationId,
        distinctAssignedSalesIds,
      );

      // Build entities
      const entitiesToCreate = suppliers.map((item) => {
        const {
          code,
          supplierTypeId,
          supplierTypeName,
          assignedSalesId,
          ...rest
        } = item;
        let resolvedTypeId = supplierTypeId;
        if (supplierTypeName?.trim()) {
          resolvedTypeId =
            supplierTypeCache.get(supplierTypeName.trim()) || supplierTypeId;
        }
        const resolvedSalesId =
          assignedSalesId !== undefined
            ? assignedSalesId || null
            : isSalesActor
              ? user.id
              : undefined;

        return supplierRepo.create({
          ...rest,
          ...(resolvedSalesId !== undefined
            ? { assignedSalesId: resolvedSalesId }
            : {}),
          code: code.trim(),
          organizationId,
          supplierTypeId: resolvedTypeId || null,
          status: item.status || 'ACTIVE',
        });
      });

      // Save in chunks of 100 for optimal batch insert
      const savedItems = await supplierRepo.save(entitiesToCreate, {
        chunk: 100,
      });

      this.logger.log(
        `Batch created ${savedItems.length} suppliers for org ${organizationId} by user ${user.id}`,
      );

      if (this.auditLogsService) {
        await this.auditLogsService.record({
          organizationId,
          actorUserId: user.id,
          action: 'SUPPLIERS_BATCH_IMPORTED',
          entityType: 'supplier',
          entityId: savedItems[0]?.id || organizationId,
          afterData: {
            total: suppliers.length,
            imported: savedItems.length,
            codes: savedItems.map((s) => s.code),
          },
        });
      }

      return {
        total: suppliers.length,
        imported: savedItems.length,
        items: savedItems.map((item) => ({
          id: item.id,
          code: item.code,
          name: item.name,
          supplierTypeId: item.supplierTypeId,
          assignedSalesId: item.assignedSalesId ?? null,
          status: item.status,
          contactName: item.contactName,
          phone: item.phone,
          email: item.email,
        })) as any,
      };
    });
  }

  async update(
    user: CurrentUserPayload,
    id: string,
    updateSupplierDto: UpdateSupplierDto,
  ): Promise<Supplier> {
    const supplier = await this.findOne(user, id);
    this.assertCanMutateSupplier(user, supplier);
    const {
      code,
      supplierTypeId,
      supplierTypeName,
      assignedSalesId,
      ...updateData
    } = updateSupplierDto;
    const organizationId = user.organizationId;

    if (
      Object.prototype.hasOwnProperty.call(updateSupplierDto, 'assignedSalesId')
    ) {
      const nextAssignedSalesId = assignedSalesId || null;
      const currentAssignedSalesId = supplier.assignedSalesId ?? null;
      if (
        !this.canAssignSupplierSales(user) &&
        nextAssignedSalesId !== currentAssignedSalesId
      ) {
        throw new ForbiddenException(
          'Chỉ quản lý mới có quyền thay đổi nhân sự phụ trách đối tác',
        );
      }
      if (nextAssignedSalesId) {
        await this.assertAssignedSalesInOrganization(
          organizationId,
          nextAssignedSalesId,
        );
        supplier.assignedSalesId = nextAssignedSalesId;
      } else {
        supplier.assignedSalesId = null;
      }
      supplier.assignedSales = undefined;
    }

    if (code && code !== supplier.code) {
      const existingCode = await this.supplierRepository.findOne({
        where: { code, organizationId },
      });
      if (existingCode && existingCode.id !== id) {
        throw new ConflictException(
          `Mã nhà cung cấp "${code}" đã tồn tại trong tổ chức`,
        );
      }
      supplier.code = code;
    }

    const hasSupplierTypeName = Object.prototype.hasOwnProperty.call(
      updateSupplierDto,
      'supplierTypeName',
    );
    if (hasSupplierTypeName) {
      if (supplierTypeName?.trim()) {
        const supplierType = await this.findOrCreateSupplierType(
          supplierTypeName,
          organizationId,
        );
        supplier.supplierTypeId = supplierType.id;
      } else {
        supplier.supplierTypeId = null;
      }
    } else if (supplierTypeId && supplierTypeId !== supplier.supplierTypeId) {
      const existingType = await this.supplierTypeRepository.findOne({
        where: [
          { id: supplierTypeId, organizationId },
          {
            id: supplierTypeId,
            organizationId: IsNull(),
            isSystem: true,
          },
        ],
      });
      if (!existingType) {
        throw new NotFoundException(
          `Loại nhà cung cấp với ID "${supplierTypeId}" không tồn tại`,
        );
      }
      supplier.supplierTypeId = supplierTypeId;
    }

    Object.assign(supplier, updateData);
    const updated = await this.supplierRepository.save(supplier);
    this.logger.log(
      `Supplier updated: ${updated.id} (${updated.code}) by user ${user.id}`,
    );

    return this.findOne(user, updated.id);
  }

  async remove(user: CurrentUserPayload, id: string): Promise<void> {
    const supplier = await this.findOne(user, id);
    this.assertCanMutateSupplier(user, supplier);
    const organizationId = user.organizationId;

    // Check if supplier is used in any estimate cost lines
    const activeCostLinesCount = await this.estimateCostLineRepository.count({
      where: { supplierId: id, organizationId },
    });

    if (activeCostLinesCount > 0) {
      throw new ConflictException(
        `Không thể xóa nhà cung cấp "${supplier.name}" vì đang được sử dụng trong ${activeCostLinesCount} dòng chi phí dự toán`,
      );
    }

    await this.supplierRepository.softRemove(supplier);
    this.logger.log(
      `Supplier soft-deleted: ${supplier.id} (${supplier.code}) by user ${user.id}`,
    );
  }

  private applySupplierDossierFilters(
    qb: SelectQueryBuilder<EstimateCostLine>,
    supplierId: string,
    organizationId: string,
    queryDto: QuerySupplierDossiersDto,
  ): SelectQueryBuilder<EstimateCostLine> {
    qb.where('line.supplierId = :supplierId', { supplierId })
      .andWhere('line.organizationId = :organizationId', { organizationId })
      .andWhere('estimate.organizationId = :organizationId', { organizationId })
      .andWhere('dossier.organizationId = :organizationId', { organizationId })
      .andWhere('estimate.status = :approvedEstimateStatus', {
        approvedEstimateStatus: EstimateStatus.APPROVED,
      })
      .andWhere(`estimate.id = ${LATEST_APPROVED_ESTIMATE_SUBQUERY}`, {
        organizationId,
        approvedEstimateStatus: EstimateStatus.APPROVED,
      });

    if (queryDto.status) {
      qb.andWhere('dossier.status = :status', { status: queryDto.status });
    } else if (queryDto.completedOnly !== false) {
      qb.andWhere('dossier.status IN (:...countableStatuses)', {
        countableStatuses: [DossierStatus.COMPLETED, DossierStatus.LOCKED],
      });
    } else {
      qb.andWhere('dossier.status != :cancelledStatus', {
        cancelledStatus: DossierStatus.CANCELLED,
      });
    }

    if (queryDto.search && queryDto.search.trim()) {
      const keyword = `%${queryDto.search.trim()}%`;
      qb.andWhere(
        '(dossier.code ILIKE :keyword OR dossier.name ILIKE :keyword)',
        { keyword },
      );
    }

    return qb;
  }

  async getSupplierDossierHistory(
    user: CurrentUserPayload,
    supplierId: string,
    queryDto: QuerySupplierDossiersDto,
  ): Promise<PaginatedResponse<SupplierDossierHistoryItem>> {
    const organizationId = user.organizationId;
    const page = Math.max(1, queryDto.page || 1);
    const limit = Math.min(100, Math.max(1, queryDto.limit || 20));

    // Verify supplier exists within tenant organization
    const supplier = await this.supplierRepository.findOne({
      where: { id: supplierId, organizationId },
    });
    if (!supplier) {
      throw new NotFoundException(
        `Nhà cung cấp với ID "${supplierId}" không tồn tại`,
      );
    }

    // 1. Base query for distinct dossiers count (scoped by caller dossier visibility)
    if (!this.dossierAccessPolicy) {
      throw new ForbiddenException(
        'DossierAccessPolicyService is required for supplier dossier visibility',
      );
    }
    const countQb = this.applySupplierDossierFilters(
      this.estimateCostLineRepository
        .createQueryBuilder('line')
        .innerJoin('line.estimate', 'estimate')
        .innerJoin('estimate.dossier', 'dossier'),
      supplierId,
      organizationId,
      queryDto,
    );
    this.dossierAccessPolicy.applyVisibilityScope(countQb, 'dossier', user);

    const countRaw = await countQb
      .select('COUNT(DISTINCT dossier.id)', 'count')
      .getRawOne();
    const total = Number(countRaw?.count || 0);
    const totalPages = Math.ceil(total / limit) || 1;

    // 2. Query aggregated dossier history items (scoped by caller dossier visibility)
    const dataQb = this.applySupplierDossierFilters(
      this.estimateCostLineRepository
        .createQueryBuilder('line')
        .innerJoin('line.estimate', 'estimate')
        .innerJoin('estimate.dossier', 'dossier')
        .leftJoin('dossier.salesUser', 'salesUser')
        .leftJoin('dossier.operatorUser', 'operatorUser'),
      supplierId,
      organizationId,
      queryDto,
    );
    this.dossierAccessPolicy.applyVisibilityScope(dataQb, 'dossier', user, {
      salesUserAlias: 'salesUser',
      operatorUserAlias: 'operatorUser',
    });

    const rows = await dataQb
      .select('dossier.id', 'dossierId')
      .addSelect('dossier.code', 'dossierCode')
      .addSelect('dossier.name', 'dossierTitle')
      .addSelect('dossier.start_date', 'departureDate')
      .addSelect('dossier.status', 'status')
      .addSelect(
        "COALESCE(NULLIF(operatorUser.full_name, ''), salesUser.full_name, '')",
        'operatorOrSalesName',
      )
      .addSelect('COUNT(line.id)', 'lineCount')
      .addSelect(
        `COALESCE(SUM(${VALUED_COST_NET_SQL('line')}), 0)`,
        'totalCost',
      )
      .groupBy('dossier.id')
      .addGroupBy('dossier.code')
      .addGroupBy('dossier.name')
      .addGroupBy('dossier.start_date')
      .addGroupBy('dossier.status')
      .addGroupBy('operatorUser.full_name')
      .addGroupBy('salesUser.full_name')
      .addGroupBy('dossier.created_at')
      .orderBy('dossier.start_date', 'DESC', 'NULLS LAST')
      .addOrderBy('dossier.created_at', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany();

    const data: SupplierDossierHistoryItem[] = rows.map((r) => ({
      dossierId: r.dossierId,
      dossierCode: r.dossierCode,
      dossierTitle: r.dossierTitle,
      departureDate: r.departureDate || undefined,
      status: r.status,
      operatorOrSalesName: r.operatorOrSalesName || undefined,
      lineCount: Number(r.lineCount || 0),
      totalCost: Math.round(Number(r.totalCost || 0)),
    }));

    return {
      data,
      meta: {
        page,
        pageSize: limit,
        total,
        totalPages,
      },
    };
  }

  private sanitizeSupplierAssignedSales(
    supplier: Supplier,
    organizationId: string,
  ): void {
    if (!supplier.assignedSales) {
      return;
    }
    if (
      supplier.assignedSales.organizationId &&
      supplier.assignedSales.organizationId !== organizationId
    ) {
      supplier.assignedSales = undefined;
      return;
    }
    supplier.assignedSales = toPublicUser(
      supplier.assignedSales,
    ) as typeof supplier.assignedSales;
  }

  private canAssignSupplierSales(user: CurrentUserPayload): boolean {
    const permissions = user.permissions || [];
    return Boolean(
      user.roles?.some((role) => ['SUPER_ADMIN', 'CEO_ADMIN'].includes(role)) ||
        hasPermission(permissions, '*') ||
        (hasPermission(permissions, 'kpi.manage') &&
          (hasPermission(permissions, 'kpi.view.all') ||
            hasPermission(permissions, 'kpi.view.team'))),
    );
  }

  private isSupplierManager(user: CurrentUserPayload): boolean {
    const permissions = user.permissions || [];
    return Boolean(
      this.canAssignSupplierSales(user) ||
        user.roles?.some((role) =>
          ['DIRECTOR', 'ADMIN', 'OPERATOR'].includes(role),
        ) ||
        hasPermission(permissions, 'supplier.manage.all') ||
        hasPermission(permissions, 'supplier.edit') ||
        hasPermission(permissions, 'dossier.manage.all'),
    );
  }

  private assertCanMutateSupplier(
    user: CurrentUserPayload,
    supplier: Supplier,
  ): void {
    if (this.isSupplierManager(user)) {
      return;
    }
    if (supplier.assignedSalesId !== user.id) {
      throw new ForbiddenException(
        'Bạn chỉ được chỉnh sửa hoặc xóa đối tác do mình phụ trách',
      );
    }
  }

  private async assertAssignedSalesInOrganization(
    organizationId: string,
    assignedSalesId?: string | null,
  ): Promise<void> {
    if (!assignedSalesId || !this.userRepository) {
      return;
    }
    const assignedUser = await this.userRepository.findOne({
      where: { id: assignedSalesId, organizationId },
      select: { id: true },
    });
    if (!assignedUser) {
      throw new BadRequestException(
        'Nhân sự Sales phụ trách không tồn tại hoặc không thuộc tổ chức của bạn',
      );
    }
  }

  private async assertAssignedSalesBatchInOrganization(
    organizationId: string,
    assignedSalesIds: string[],
  ): Promise<void> {
    if (assignedSalesIds.length === 0 || !this.userRepository) {
      return;
    }
    if (typeof this.userRepository.find !== 'function') {
      for (const salesId of assignedSalesIds) {
        await this.assertAssignedSalesInOrganization(organizationId, salesId);
      }
      return;
    }
    const matched = await this.userRepository.find({
      where: { id: In(assignedSalesIds), organizationId },
      select: { id: true },
    });
    const matchedIds = new Set(matched.map((u) => u.id));
    if (assignedSalesIds.some((id) => !matchedIds.has(id))) {
      throw new BadRequestException(
        'Nhân sự Sales phụ trách không tồn tại hoặc không thuộc tổ chức của bạn',
      );
    }
  }

  private async resolveCreateAssignedSalesId(
    user: CurrentUserPayload,
    organizationId: string,
    rawAssignedSalesId?: string | null,
  ): Promise<string | null | undefined> {
    if (rawAssignedSalesId !== undefined) {
      if (!this.canAssignSupplierSales(user)) {
        if (rawAssignedSalesId !== user.id) {
          throw new ForbiddenException(
            'Chỉ quản lý mới có quyền gán nhân sự phụ trách đối tác',
          );
        }
        return user.id;
      }
      if (!rawAssignedSalesId) {
        return null;
      }
      await this.assertAssignedSalesInOrganization(
        organizationId,
        rawAssignedSalesId,
      );
      return rawAssignedSalesId;
    }
    if (user.roles?.includes('SALES')) {
      return user.id;
    }
    return undefined;
  }
}
