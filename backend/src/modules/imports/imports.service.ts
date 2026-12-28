import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull, EntityManager } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import * as fs from 'fs';
import * as path from 'path';

import { ImportSession } from './entities/import-session.entity';
import { ImportRow } from './entities/import-row.entity';
import { ImportError } from './entities/import-error.entity';
import { ImportTemplate } from './entities/import-template.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { BusinessLine } from '../master-data/entities/business-line.entity';
import { MarketType } from '../master-data/entities/market-type.entity';
import { PassengerType } from '../master-data/entities/passenger-type.entity';
import { ServiceCategory } from '../master-data/entities/service-category.entity';
import { Unit } from '../master-data/entities/unit.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { SupplierType } from '../suppliers/entities/supplier-type.entity';

import { UploadImportDto } from './dto/upload-import.dto';
import { QueryImportDto } from './dto/query-import.dto';
import { UpdateImportRowDto } from './dto/update-import-row.dto';
import {
  CustomerType,
  DossierStatus,
  EstimateStatus,
  ImportSessionStatus,
} from '../../common/enums';
import { sanitizeFileName } from '../../common/utils/filename.util';
import { StorageService } from '../../shared/storage/storage.service';
import { validateUploadFile } from '../../shared/storage/file-validation.util';
import {
  CUSTOMER_BUDGET_FORMAT,
  CustomerBudgetLine,
} from './customer-budget.parser';
import {
  normalizeCustomerEmail,
  normalizeCustomerPhone,
} from './customer-contact-policy';
import { matchCustomerCodeName } from './customer-code-name-match';
import { CustomerIdentityIndex } from './queue/customer-identity-index';
import {
  ImportedBudgetPayload,
  ImportedNormalizedDossierPayload,
  ImportedRevenueLine,
  resolveReconciliationResolution,
} from './imported-budget-payload.types';
import { normalizeAndValidateStagingRowSync, resolveStagingMappingKeys } from './staging-row-validator';
import { evaluateImportRequirements, readImportMarketType } from './import-required-fields';
import { createDossierImportCodeAllocator } from './dossier-import-code.util';
import {
  findMatchingReturningCustomer,
  hasReturningCustomerLookupKey,
} from './queue/customer-identity-index';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  AuditAction,
  AuditEntityType,
} from '../audit-logs/audit-event.constants';
import { DossierWorkflowService } from '../approvals/dossier-workflow.service';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ImportAccessPolicyService } from './import-access-policy.service';
import { toPublicUser } from '../../common/utils/public-user';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import {
  computeLineAmounts,
  toFiniteNumber,
} from '../../common/utils/estimate-valuation.util';
import { formatVnd, toIsoDateOnly } from '../../common/utils/formatters.util';
import {
  buildInitialDisplayCode,
  resolveUniqueDisplayCodeInManager,
  rethrowIfDisplayCodeUniqueViolation,
} from '../../common/utils/display-code.util';

function calculateLinesGrossTotal(
  lines?: Array<ImportedRevenueLine | CustomerBudgetLine>,
): number {
  if (!lines || lines.length === 0) return 0;
  return lines.reduce(
    (sum: number, line) => sum + computeLineAmounts(line).grossAmount,
    0,
  );
}

function resolveDossierSummaryTotal(
  lines: Array<ImportedRevenueLine | CustomerBudgetLine>,
  sourceSummaryTotal?: number,
  fallbackDossierTotal?: number,
): number {
  const linesTotal = calculateLinesGrossTotal(lines);
  if (linesTotal) return linesTotal;
  if (sourceSummaryTotal !== undefined) {
    return toFiniteNumber(sourceSummaryTotal, 0);
  }
  if (fallbackDossierTotal !== undefined) {
    return toFiniteNumber(fallbackDossierTotal, 0);
  }
  return 0;
}

function normalizeCatalogName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function catalogCode(value: string, prefix: string, suffix = ''): string {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toUpperCase();
  return `${prefix}-${normalized || 'OTHER'}${suffix ? `-${suffix}` : ''}`.slice(
    0,
    50,
  );
}

export interface ConfirmedDossierSummary {
  dossierId: string;
  code: string;
  displayCode: string;
  status: string;
  customerName: string;
  totalRevenue: number;
  totalCost: number;
  hasDuplicateWarning: boolean;
}

@Injectable()
export class ImportsService {
  private readonly uploadDir = path.join(process.cwd(), 'uploads', 'imports');
  private readonly fallbackAccessPolicy = new ImportAccessPolicyService();

  constructor(
    @InjectRepository(ImportSession)
    private readonly sessionRepository: Repository<ImportSession>,
    @InjectRepository(ImportRow)
    private readonly rowRepository: Repository<ImportRow>,
    @InjectRepository(ImportError)
    private readonly errorRepository: Repository<ImportError>,
    @InjectRepository(ImportTemplate)
    private readonly templateRepository: Repository<ImportTemplate>,
    @InjectRepository(Dossier)
    private readonly dossierRepository: Repository<Dossier>,
    @InjectQueue('import-queue')
    private readonly importQueue: Queue,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    @Optional()
    private readonly storageService?: StorageService,
    @Optional()
    private readonly dossierWorkflowService?: DossierWorkflowService,
    @Optional()
    private readonly importAccessPolicyService?: ImportAccessPolicyService,
    @Optional()
    @InjectRepository(Estimate)
    private readonly estimateRepository?: Repository<Estimate>,
    @Optional()
    private readonly dossierAccessPolicy?: DossierAccessPolicyService,
  ) {
    // Ensure upload directory exists
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  async getDossierOriginalFile(
    user: CurrentUserPayload,
    dossierId: string,
  ): Promise<{ buffer: Buffer; originalName: string; mimeType: string }> {
    if (!this.dossierAccessPolicy) {
      throw new NotFoundException('Không tìm thấy tệp gốc của hồ sơ');
    }
    await this.dossierAccessPolicy.assertCanView(user, dossierId);

    const sourceEstimate = this.estimateRepository
      ? await this.estimateRepository
          .createQueryBuilder('estimate')
          .where('estimate.organizationId = :organizationId', {
            organizationId: user.organizationId,
          })
          .andWhere('estimate.dossierId = :dossierId', { dossierId })
          .andWhere('estimate.sourceImportSessionId IS NOT NULL')
          .orderBy('estimate.versionNo', 'ASC')
          .addOrderBy('estimate.createdAt', 'ASC')
          .getOne()
      : null;

    if (!sourceEstimate?.sourceImportSessionId) {
      throw new NotFoundException('Hồ sơ này không có tệp Excel gốc');
    }

    const session = await this.sessionRepository.findOne({
      where: {
        id: sourceEstimate.sourceImportSessionId,
        organizationId: user.organizationId,
      },
    });
    if (!session) {
      throw new NotFoundException('Không tìm thấy phiên nhập của tệp gốc');
    }

    const expectedPrefix = `imports/${user.organizationId}/`;
    if (!session.fileUrl.startsWith(expectedPrefix)) {
      throw new NotFoundException('Không tìm thấy tệp gốc của hồ sơ');
    }

    const fileLeaf = path.posix.basename(session.fileUrl.replace(/\\/g, '/'));
    const organizationDirectory = path.resolve(
      this.uploadDir,
      user.organizationId,
    );
    const filePath = path.resolve(organizationDirectory, fileLeaf);
    if (
      !fileLeaf ||
      !filePath.startsWith(`${organizationDirectory}${path.sep}`)
    ) {
      throw new NotFoundException('Không tìm thấy tệp gốc của hồ sơ');
    }

    let buffer: Buffer;
    try {
      buffer = await fs.promises.readFile(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
        throw new NotFoundException('Tệp Excel gốc không còn trong bộ lưu trữ');
      }
      throw error;
    }

    const extension = path.extname(session.fileName).toLowerCase();
    const mimeTypeByExtension: Record<string, string> = {
      '.xlsx':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.xls': 'application/vnd.ms-excel',
      '.csv': 'text/csv; charset=utf-8',
    };

    return {
      buffer,
      originalName: session.fileName,
      mimeType: mimeTypeByExtension[extension] || 'application/octet-stream',
    };
  }

  async upload(
    organizationId: string,
    userId: string,
    file: any,
    uploadImportDto: UploadImportDto,
  ) {
    if (!file) {
      throw new BadRequestException('Vui lòng tải lên một tệp tin Excel');
    }

    const validated = this.storageService
      ? this.storageService.validateUpload(file, 'import')
      : validateUploadFile(file, 'import');

    // Check optional template validity if provided
    let template: ImportTemplate | null = null;
    if (uploadImportDto.templateId) {
      template = await this.templateRepository.findOne({
        where: { id: uploadImportDto.templateId, organizationId },
      });
      if (!template) {
        throw new NotFoundException(
          'Không tìm thấy template mẫu được chỉ định',
        );
      }
    }

    // Save Excel file to tenant-partitioned local disk for async worker processing
    const fileId = crypto.randomUUID();
    const cleanFileName = sanitizeFileName(file.originalname);
    const orgUploadDir = path.resolve(this.uploadDir, organizationId);
    const baseUploadDir = path.resolve(this.uploadDir);
    if (!orgUploadDir.startsWith(baseUploadDir + path.sep)) {
      throw new BadRequestException('Phân vùng lưu trữ tổ chức không hợp lệ');
    }
    if (!fs.existsSync(orgUploadDir)) {
      fs.mkdirSync(orgUploadDir, { recursive: true });
    }
    const filePath = path.join(orgUploadDir, `${fileId}${validated.extension}`);
    fs.writeFileSync(filePath, file.buffer);

    // Create session entity
    const session = this.sessionRepository.create({
      organizationId,
      templateId: template?.id,
      fileName: cleanFileName,
      fileUrl: `imports/${organizationId}/${fileId}${validated.extension}`,
      fileSize: file.size ?? file.buffer.length,
      status: ImportSessionStatus.UPLOADED,
      uploadedBy: userId,
      totalRows: 0,
      processedRows: 0,
      validRows: 0,
      errorRows: 0,
    });

    const savedSession = await this.sessionRepository.save(session);

    // Enqueue job to parse Excel file in background
    await this.importQueue.add('parse-excel', {
      sessionId: savedSession.id,
      filePath,
      templateType: uploadImportDto.templateType,
    });

    await this.auditLogsService.record({
      organizationId,
      actorUserId: userId,
      action: AuditAction.IMPORT_UPLOADED,
      entityType: AuditEntityType.IMPORT_SESSION,
      entityId: savedSession.id,
      afterData: {
        fileName: savedSession.fileName,
        fileSize: savedSession.fileSize,
        templateId: savedSession.templateId ?? null,
      },
    });

    return savedSession;
  }

  private getAccessPolicy(): ImportAccessPolicyService {
    return this.importAccessPolicyService ?? this.fallbackAccessPolicy;
  }

  async findOne(organizationIdOrUser: string | CurrentUserPayload, id: string) {
    const isUserContext = typeof organizationIdOrUser !== 'string';
    const organizationId = isUserContext
      ? organizationIdOrUser.organizationId
      : organizationIdOrUser;

    const session = await this.sessionRepository.findOne({
      where: { id, organizationId },
      relations: { template: true, uploader: true },
    });

    const authorizedSession = isUserContext
      ? this.getAccessPolicy().assertCanAccessSession(
          organizationIdOrUser,
          session,
          id,
        )
      : session;

    if (!authorizedSession) {
      throw new NotFoundException(
        `Không tìm thấy phiên nhập dữ liệu với ID: ${id}`,
      );
    }

    if (authorizedSession.uploader) {
      authorizedSession.uploader = toPublicUser(
        authorizedSession.uploader,
      ) as any;
    }

    if (authorizedSession.status === ImportSessionStatus.CONFIRMED) {
      const createdDossiers = await this.resolveConfirmedSessionDossiers(
        organizationId,
        id,
        authorizedSession.summary,
      );
      if (createdDossiers.length > 0) {
        return {
          ...authorizedSession,
          createdDossiers,
        };
      }
    }

    return authorizedSession;
  }

  private async resolveConfirmedSessionDossiers(
    organizationId: string,
    sessionId: string,
    sessionSummary?: Record<string, any> | null,
  ): Promise<ConfirmedDossierSummary[]> {
    const estimateRepo =
      this.estimateRepository ??
      (typeof this.dataSource?.getRepository === 'function'
        ? this.dataSource.getRepository(Estimate)
        : null);
    const estimates =
      estimateRepo && typeof estimateRepo.createQueryBuilder === 'function'
        ? await estimateRepo
            .createQueryBuilder('estimate')
            .withDeleted()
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
            .leftJoinAndSelect('estimate.revenueLines', 'revenueLines')
            .leftJoinAndSelect('estimate.costLines', 'costLines')
            .where('estimate.organizationId = :organizationId', {
              organizationId,
            })
            .andWhere('estimate.sourceImportSessionId = :sessionId', {
              sessionId,
            })
            .andWhere('estimate.deletedAt IS NULL')
            .orderBy('estimate.createdAt', 'ASC')
            .addOrderBy('estimate.versionNo', 'DESC')
            .getMany()
        : [];

    const fallbackDossierIds: string[] = Array.isArray(
      sessionSummary?.createdDossierIds,
    )
      ? sessionSummary.createdDossierIds.filter(
          (item: unknown): item is string =>
            typeof item === 'string' && item.length > 0,
        )
      : [];

    if (
      (!estimates || estimates.length === 0) &&
      fallbackDossierIds.length === 0
    ) {
      return [];
    }

    const duplicateCodes = new Set<string>();
    let anyRowDuplicate = false;
    if (typeof this.rowRepository?.find === 'function') {
      const rows = await this.rowRepository.find({
        where: { sessionId, status: 'IMPORTED' },
      });
      for (const row of rows || []) {
        const hasDup = Boolean(
          row.normalizedData?.warnings?.some(
            (w: { type?: string }) => w?.type === 'DUPLICATE_ACTIVE_DOSSIER',
          ),
        );
        if (hasDup) {
          anyRowDuplicate = true;
          const rowCode = String(row.normalizedData?.code ?? '')
            .trim()
            .toUpperCase();
          if (rowCode) {
            duplicateCodes.add(rowCode);
          }
        }
      }
    }

    const byDossierId = new Map<string, ConfirmedDossierSummary>();
    const pushDossierSummary = (
      dossier: Dossier,
      totalRevenue: number,
      totalCost: number,
      totalCountHint: number,
    ) => {
      if (byDossierId.has(dossier.id)) return;
      const normalizedCode = String(dossier.code ?? '')
        .trim()
        .toUpperCase();
      byDossierId.set(dossier.id, {
        dossierId: dossier.id,
        code: dossier.code,
        displayCode: dossier.displayCode ?? dossier.code,
        status: dossier.deletedAt ? 'DELETED' : dossier.status,
        customerName:
          dossier.customer?.displayName || 'Chưa liên kết khách hàng',
        totalRevenue: Math.round(totalRevenue),
        totalCost: Math.round(totalCost),
        hasDuplicateWarning:
          duplicateCodes.has(normalizedCode) ||
          (totalCountHint === 1 && anyRowDuplicate),
      });
    };

    for (const estimate of estimates || []) {
      const dossier = estimate.dossier;
      if (!dossier) continue;

      const revenueGross = (estimate.revenueLines || []).reduce(
        (sum, line) => sum + toFiniteNumber(line.grossAmount, 0),
        0,
      );
      const costGross = (estimate.costLines || []).reduce(
        (sum, line) => sum + toFiniteNumber(line.grossAmount, 0),
        0,
      );
      const resolvedRevenue =
        revenueGross ||
        toFiniteNumber(
          (estimate as { totalRevenue?: unknown }).totalRevenue,
          toFiniteNumber(
            (dossier as { totalRevenue?: unknown }).totalRevenue,
            0,
          ),
        );
      const resolvedCost =
        costGross ||
        toFiniteNumber(
          (estimate as { totalCost?: unknown }).totalCost,
          toFiniteNumber((dossier as { totalCost?: unknown }).totalCost, 0),
        );

      pushDossierSummary(
        dossier,
        resolvedRevenue,
        resolvedCost,
        estimates?.length ?? 0,
      );
    }

    if (byDossierId.size === 0 && fallbackDossierIds.length > 0) {
      const dossierRepo =
        this.dossierRepository ??
        (typeof this.dataSource?.getRepository === 'function'
          ? this.dataSource.getRepository(Dossier)
          : null);
      if (dossierRepo && typeof dossierRepo.createQueryBuilder === 'function') {
        const dossiers = await dossierRepo
          .createQueryBuilder('dossier')
          .withDeleted()
          .leftJoinAndSelect(
            'dossier.customer',
            'customer',
            'customer.organizationId = dossier.organizationId',
          )
          .where('dossier.organizationId = :organizationId', {
            organizationId,
          })
          .andWhere('dossier.id IN (:...dossierIds)', {
            dossierIds: fallbackDossierIds,
          })
          .getMany();

        const dossierMap = new Map<string, Dossier>(
          (dossiers || []).map((d: Dossier) => [d.id, d]),
        );
        for (const dossierId of fallbackDossierIds) {
          const dossier = dossierMap.get(dossierId);
          if (!dossier) continue;
          pushDossierSummary(
            dossier,
            toFiniteNumber(
              (dossier as { totalRevenue?: unknown }).totalRevenue,
              0,
            ),
            toFiniteNumber((dossier as { totalCost?: unknown }).totalCost, 0),
            fallbackDossierIds.length,
          );
        }
      }
    }

    return Array.from(byDossierId.values());
  }

  async preview(
    organizationIdOrUser: string | CurrentUserPayload,
    id: string,
    queryDto: QueryImportDto,
  ) {
    // Verify session ownership
    await this.findOne(organizationIdOrUser, id);

    const { page = 1, limit = 10, status } = queryDto;
    const skip = (page - 1) * limit;

    const where: any = { sessionId: id };
    if (status) {
      where.status = status;
    }

    const [items, total] = await this.rowRepository.findAndCount({
      where,
      order: { rowNumber: 'ASC' },
      skip,
      take: limit,
    });

    const data = items.map((row) => ({
      ...row,
      warnings: row.normalizedData?.warnings || [],
      hasWarning: Boolean(row.normalizedData?.hasWarning),
    }));

    return {
      data,
      meta: {
        page,
        pageSize: limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async errors(
    organizationIdOrUser: string | CurrentUserPayload,
    id: string,
    queryDto: QueryImportDto,
  ) {
    // Verify session ownership
    await this.findOne(organizationIdOrUser, id);

    const { page = 1, limit = 10 } = queryDto;
    const skip = (page - 1) * limit;

    const [items, total] = await this.errorRepository.findAndCount({
      where: { sessionId: id },
      order: { rowNumber: 'ASC', id: 'ASC' },
      skip,
      take: limit,
    });

    return {
      data: items,
      meta: {
        page,
        pageSize: limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updateRowStaging(
    organizationIdOrUser: string | CurrentUserPayload,
    id: string,
    rowId: string,
    updateRowDto: UpdateImportRowDto,
  ) {
    // Verify session ownership and load template mappingConfig
    const session = await this.findOne(organizationIdOrUser, id);

    if (session.status === ImportSessionStatus.CONFIRMED) {
      throw new ConflictException(
        'Phiên nhập dữ liệu đã được xác nhận, không thể chỉnh sửa dữ liệu tạm',
      );
    }

    const row = await this.rowRepository.findOne({
      where: { id: rowId, sessionId: id },
    });

    if (!row) {
      throw new NotFoundException(
        `Không tìm thấy dòng dữ liệu tạm với ID: ${rowId}`,
      );
    }

    let identityIndex: CustomerIdentityIndex | undefined;
    const isBudgetRow =
      updateRowDto.rawData?.__importFormat === CUSTOMER_BUDGET_FORMAT ||
      row.rawData?.__importFormat === CUSTOMER_BUDGET_FORMAT ||
      (row.normalizedData as Record<string, any>)?.importFormat ===
        CUSTOMER_BUDGET_FORMAT;
    if (isBudgetRow && typeof this.dataSource?.getRepository === 'function') {
      const candidates = await this.dataSource.getRepository(Customer).find({
        where: { organizationId: session.organizationId },
        select: { id: true, displayName: true, phone: true, email: true },
        order: { createdAt: 'ASC' },
      });
      identityIndex = new CustomerIdentityIndex(candidates);
    }

    const prevStatus = row.status;
    const prevHasWarning = Boolean(
      (row.normalizedData as Record<string, any> | null)?.hasWarning,
    );
    const syncResult = normalizeAndValidateStagingRowSync({
      incomingRawData: updateRowDto.rawData,
      existingNormalizedData: row.normalizedData,
      mappingConfig: session.template?.mappingConfig,
      identityIndex,
    });

    row.rawData = syncResult.rawData;
    if (syncResult.normalizedData !== null) {
      row.normalizedData = syncResult.normalizedData;
    }
    row.status = syncResult.status;

    const savedRow = await this.rowRepository.save(row);

    const nextHasWarning = Boolean(syncResult.normalizedData?.hasWarning);
    if (prevHasWarning !== nextHasWarning) {
      const currentWarningRows = Number(session.summary?.warningRows || 0);
      session.summary = {
        ...(session.summary || {}),
        warningRows: nextHasWarning
          ? currentWarningRows + 1
          : Math.max(0, currentWarningRows - 1),
      };
    }

    // Keep session row counters immediately consistent before background re-validation completes
    if (
      prevStatus !== syncResult.status &&
      (syncResult.status === 'VALID' || syncResult.status === 'ERROR')
    ) {
      if (prevStatus === 'ERROR' && syncResult.status === 'VALID') {
        session.errorRows = Math.max(0, Number(session.errorRows || 0) - 1);
        session.validRows = Number(session.validRows || 0) + 1;
      } else if (prevStatus === 'VALID' && syncResult.status === 'ERROR') {
        session.validRows = Math.max(0, Number(session.validRows || 0) - 1);
        session.errorRows = Number(session.errorRows || 0) + 1;
      }
    }

    // Re-trigger validation for this session asynchronously (full identity/supplier pass)
    session.status = ImportSessionStatus.PROCESSING;
    await this.sessionRepository.save(session);
    await this.importQueue.add('validate-rows', {
      sessionId: id,
    });

    return savedRow;
  }

  async validateSession(
    organizationIdOrUser: string | CurrentUserPayload,
    id: string,
  ) {
    // Verify session ownership
    const session = await this.findOne(organizationIdOrUser, id);

    if (session.status === ImportSessionStatus.CONFIRMED) {
      throw new ConflictException(
        'Phiên nhập dữ liệu đã được xác nhận, không thể chạy lại kiểm duyệt',
      );
    }

    // Update status to PROCESSING in DB
    session.status = ImportSessionStatus.PROCESSING;
    await this.sessionRepository.save(session);

    // Enqueue validation job
    await this.importQueue.add('validate-rows', {
      sessionId: id,
    });

    return { message: 'Tiến trình kiểm duyệt đang được chạy lại dưới nền' };
  }

  private async persistCustomerMaster(
    manager: EntityManager,
    organizationId: string,
    code: string,
    displayName: string,
    phone?: string,
    email?: string,
    dateOfBirth?: string,
    assignedSalesId?: string,
  ): Promise<Customer> {
    const normalizedPhone = normalizeCustomerPhone(phone) || undefined;
    const normalizedEmail = normalizeCustomerEmail(email) || undefined;
    const resolvedDisplayCode = await resolveUniqueDisplayCodeInManager(
      manager,
      Customer,
      organizationId,
      buildInitialDisplayCode(code),
    );
    const customer = manager.create(Customer, {
      organizationId,
      code,
      displayCode: resolvedDisplayCode,
      displayName,
      customerType: CustomerType.INDIVIDUAL,
      phone: normalizedPhone,
      email: normalizedEmail,
      dateOfBirth: toIsoDateOnly(dateOfBirth) ?? undefined,
      ...(assignedSalesId ? { assignedSalesId } : {}),
      status: 'ACTIVE',
    });
    try {
      return await manager.save(Customer, customer);
    } catch (err) {
      rethrowIfDisplayCodeUniqueViolation(
        err,
        resolvedDisplayCode,
        'Khách hàng',
      );
      throw err;
    }
  }

  async confirm(
    organizationIdOrUser: string | CurrentUserPayload,
    id: string,
    actorUserId?: string,
    userOrStatus: CurrentUserPayload | DossierStatus = DossierStatus.DRAFT,
  ) {
    const isUserContext = typeof organizationIdOrUser !== 'string';
    const organizationId = isUserContext
      ? organizationIdOrUser.organizationId
      : organizationIdOrUser;
    const sessionTarget =
      !isUserContext &&
      typeof userOrStatus === 'object' &&
      userOrStatus !== null
        ? userOrStatus
        : organizationIdOrUser;
    const session = await this.findOne(sessionTarget, id);

    const SYSTEM_IMPORT_ACTOR_ID = 'system-import';
    const effectiveActorUserId =
      actorUserId ?? (isUserContext ? organizationIdOrUser.id : undefined);
    const effectiveUserOrStatus =
      typeof userOrStatus === 'object' && userOrStatus !== null
        ? userOrStatus
        : isUserContext
          ? organizationIdOrUser
          : userOrStatus;

    const userPayload: CurrentUserPayload =
      typeof effectiveUserOrStatus === 'object' &&
      effectiveUserOrStatus !== null
        ? effectiveUserOrStatus
        : {
            id:
              effectiveActorUserId ??
              session.uploadedBy ??
              SYSTEM_IMPORT_ACTOR_ID,
            organizationId,
            employeeCode: '',
            fullName: 'Import Actor',
            email: '',
            roles:
              effectiveUserOrStatus === DossierStatus.IN_REVIEW
                ? ['CEO_ADMIN']
                : effectiveUserOrStatus === DossierStatus.SUBMITTED
                  ? ['OPERATOR']
                  : ['SALES'],
            permissions: [],
          };

    const legacyTargetStatus: DossierStatus =
      typeof effectiveUserOrStatus === 'string'
        ? effectiveUserOrStatus
        : userPayload.roles.includes('CEO_ADMIN') ||
            userPayload.roles.includes('SUPER_ADMIN')
          ? DossierStatus.IN_REVIEW
          : userPayload.roles.includes('OPERATOR')
            ? DossierStatus.SUBMITTED
            : DossierStatus.DRAFT;

    let activeImportStatus: DossierStatus = legacyTargetStatus;

    const validActorId =
      userPayload.id &&
      userPayload.id !== SYSTEM_IMPORT_ACTOR_ID &&
      (!userPayload.organizationId ||
        userPayload.organizationId === organizationId)
        ? userPayload.id
        : undefined;
    const validUploadedBy =
      session.uploadedBy &&
      session.uploadedBy !== SYSTEM_IMPORT_ACTOR_ID &&
      (!session.uploader?.organizationId ||
        session.uploader.organizationId === organizationId)
        ? session.uploadedBy
        : undefined;
    const assignedSalesId = validUploadedBy ?? validActorId;
    const importingUserId = validUploadedBy ?? validActorId;

    // Reject if session is not in READY_FOR_REVIEW state or has error rows
    this.assertSessionConfirmable(session);

    const createdDossiers: ConfirmedDossierSummary[] = [];
    let importedRowsCount = 0;

    // Execute bulk migration in a database transaction with pessimistic_write lock on ImportSession
    await this.dataSource.transaction(async (transactionalEntityManager) => {
      let lockedSession = session;
      if (typeof transactionalEntityManager.createQueryBuilder === 'function') {
        const qbSession = await transactionalEntityManager
          .createQueryBuilder(ImportSession, 'session')
          .setLock('pessimistic_write')
          .where('session.id = :id', { id })
          .andWhere('session.organizationId = :organizationId', {
            organizationId,
          })
          .getOne();
        if (!qbSession) {
          throw new NotFoundException(
            `Không tìm thấy phiên nhập dữ liệu với ID: ${id}`,
          );
        }
        lockedSession = qbSession;
      }

      this.assertSessionConfirmable(lockedSession);

      // Re-fetch valid rows AFTER acquiring pessimistic_write session lock
      const validRows = await this.rowRepository.find({
        where: { sessionId: id, status: 'VALID' },
        order: { rowNumber: 'ASC' },
      });

      if (validRows.length === 0) {
        throw new BadRequestException(
          'Không có dòng dữ liệu hợp lệ nào để import.',
        );
      }
      const nextDossierCode = await createDossierImportCodeAllocator(
        transactionalEntityManager,
        organizationId,
        importingUserId,
      );
      const keys = resolveStagingMappingKeys(session.template?.mappingConfig);
      for (const row of validRows) {
        const raw = row.rawData || {};
        const requirements = evaluateImportRequirements({
          customerName: raw[keys.customerNameKey] ?? raw['Tên khách hàng'] ?? raw.customerName,
          phone: raw[keys.phoneKey] ?? raw['Số điện thoại'] ?? raw['Số ĐT'] ?? raw.phone,
          email: raw[keys.emailKey] ?? raw.Email ?? raw.email,
          marketType: readImportMarketType(raw, session.template?.mappingConfig),
        });
        if (requirements.warnings.length) {
          throw new BadRequestException(
            `Dòng ${row.rowNumber}: ${requirements.warnings.map((warning) => warning.message).join(' ')}`,
          );
        }
      }
      importedRowsCount = validRows.length;

      for (const row of validRows) {
        if (!row.normalizedData) continue;

        const normalizedData =
          row.normalizedData as ImportedNormalizedDossierPayload;
        const rawPayload = (row.rawData ||
          {}) as Partial<ImportedBudgetPayload>;

        const {
          customerName,
          phone,
          email,
          dateOfBirth,
          customerId,
          customerCode,
          importFormat,
          businessLineCode,
          businessLineName,
          marketTypeCode,
          marketTypeName,
          revenueLines = [],
          costLines = [],
          sourceSummary,
          financialReconciliation,
          reconciliationResolution: _stagedResolution,
          ...dossierFields
        } = normalizedData;

        const effectiveReconciliationResolution =
          resolveReconciliationResolution(normalizedData, rawPayload);

        // Customer-budget imports create one dossier per workbook row while
        // reusing a returning customer only when normalized name AND phone/email
        // match (Method A). Otherwise a new customer master is created.
        let resolvedCustomerId =
          importFormat === CUSTOMER_BUDGET_FORMAT ? undefined : customerId;

        // Resolve or atomically create regular customer if staged as new
        if (
          !resolvedCustomerId &&
          importFormat !== CUSTOMER_BUDGET_FORMAT &&
          customerCode
        ) {
          const existingCustomer = await transactionalEntityManager.findOne(
            Customer,
            {
              where: { code: customerCode, organizationId },
            },
          );
          if (existingCustomer) {
            resolvedCustomerId = existingCustomer.id;
          } else {
            const nameToUse = customerName || `Khách hàng ${customerCode}`;
            const savedCustomer = await this.persistCustomerMaster(
              transactionalEntityManager,
              organizationId,
              customerCode,
              nameToUse,
              phone,
              email,
              dateOfBirth,
              assignedSalesId,
            );
            resolvedCustomerId = savedCustomer.id;
          }
        }

        if (!resolvedCustomerId && importFormat === CUSTOMER_BUDGET_FORMAT) {
          const identityQuery = {
            name: customerName,
            phone: normalizeCustomerPhone(phone) || phone,
            email: normalizeCustomerEmail(email) || email,
          };
          const existingCustomers = !customerCode && hasReturningCustomerLookupKey(identityQuery)
            ? await transactionalEntityManager.find(Customer, {
                where: { organizationId },
                order: { createdAt: 'ASC' },
              })
            : [];
          const existingCustomer = customerCode
            ? await transactionalEntityManager.findOne(Customer, {
                where: { organizationId, code: customerCode },
              })
            : findMatchingReturningCustomer(existingCustomers, identityQuery);

          if (existingCustomer) {
            if (customerCode) {
              const match = matchCustomerCodeName(
                { code: customerCode, displayName: existingCustomer.displayName },
                customerName,
              );
              if (match === 'CONFLICT') {
                throw new BadRequestException(
                  `Mã khách hàng ${customerCode} đang thuộc “${existingCustomer.displayName}”, khác tên trong Excel “${customerName}”. Vui lòng kiểm tra lại mã hoặc tên khách hàng.`,
                );
              }
              if (match === 'PLACEHOLDER' && customerName?.trim()) {
                const updated = await transactionalEntityManager.update(
                  Customer,
                  { id: existingCustomer.id, organizationId, displayName: existingCustomer.displayName },
                  { displayName: customerName.trim() },
                );
                if (updated.affected === 0) {
                  throw new BadRequestException(`Thông tin khách hàng ${customerCode} đã thay đổi. Vui lòng kiểm tra lại.`);
                }
              }
            }
            resolvedCustomerId = existingCustomer.id;
          } else {
            let generatedCode = customerCode || `IMP-${id.slice(0, 8).toUpperCase()}`;
            let suffix = 1;
            while (
              !customerCode &&
              await transactionalEntityManager.findOne(Customer, {
                where: { organizationId, code: generatedCode },
              })
            ) {
              generatedCode = `IMP-${id.slice(0, 8).toUpperCase()}-${suffix++}`;
            }
            const savedCustomer = await this.persistCustomerMaster(
              transactionalEntityManager,
              organizationId,
              generatedCode,
              customerName || generatedCode,
              phone,
              email,
              dateOfBirth,
              assignedSalesId,
            );
            resolvedCustomerId = savedCustomer.id;
          }
        }

        if (!resolvedCustomerId && importFormat === CUSTOMER_BUDGET_FORMAT) {
          throw new BadRequestException(
            `Không thể xác định khách hàng cho dòng ${row.rowNumber}`,
          );
        }

        const businessLine =
          (businessLineCode
            ? await transactionalEntityManager.findOne(BusinessLine, {
                where: { code: businessLineCode },
              })
            : null) ||
          (businessLineName
            ? await transactionalEntityManager.findOne(BusinessLine, {
                where: { name: businessLineName },
              })
            : null);
        const marketType = marketTypeCode
          ? await transactionalEntityManager.findOne(MarketType, {
              where: { code: marketTypeCode },
            })
          : null;

        const defaultRevenueRecognitionDate =
          dossierFields.revenueRecognitionDate ||
          dossierFields.endDate ||
          dossierFields.startDate;

        const { code: generatedDossierCode, ...importNumber } = nextDossierCode();
        const resolvedDossierDisplayCode = generatedDossierCode;

        // Map normalizedData directly to Dossier properties
        const dossierData = {
          ...dossierFields,
          ...(defaultRevenueRecognitionDate
            ? { revenueRecognitionDate: defaultRevenueRecognitionDate }
            : {}),
          code: generatedDossierCode,
          displayCode: resolvedDossierDisplayCode,
          ...importNumber,
          organizationId,
          status: legacyTargetStatus,
          customerId: resolvedCustomerId,
          ...(businessLine ? { businessLineId: businessLine.id } : {}),
          ...(marketType ? { marketTypeId: marketType.id } : {}),
          ...(businessLineName ? { businessLineName } : {}),
          ...(marketTypeName ? { marketTypeName } : {}),
          // Imported dossiers belong to the user who uploaded/imported the file unless
          // an explicit assignment workflow is introduced later.
          ...(importingUserId ? { salesUserId: importingUserId } : {}),
          createdBy: importingUserId,
        };

        const dossier = this.dossierRepository.create(dossierData);
        let savedDossier: Dossier;
        try {
          savedDossier = await transactionalEntityManager.save(
            Dossier,
            dossier,
          );
        } catch (err) {
          rethrowIfDisplayCodeUniqueViolation(
            err,
            resolvedDossierDisplayCode,
            'Hồ sơ',
          );
          throw err;
        }

        let estimate: Estimate | undefined;
        if (importFormat === CUSTOMER_BUDGET_FORMAT) {
          const passengerTypes = new Map<string, string>();
          const units = new Map<string, string>();
          const serviceCategories = new Map<string, string>();
          const supplierByName = new Map<string, Supplier>();
          const supplierTypeByName = new Map<string, SupplierType>();
          const supplierLines = costLines.filter((line) =>
            Boolean(line.supplierName?.trim()),
          );
          const categoryNames: string[] = [];
          const categoryNameKeys = new Set<string>();
          for (const line of costLines) {
            const categoryName = line.categoryName?.trim();
            const categoryKey = categoryName
              ? normalizeCatalogName(categoryName)
              : '';
            if (categoryName && !categoryNameKeys.has(categoryKey)) {
              categoryNameKeys.add(categoryKey);
              categoryNames.push(categoryName);
            }
          }

          // Read existing catalog records once per imported dossier so a
          // repeated workbook reuses the same supplier and supplier type.
          if (supplierLines.length > 0 || categoryNames.length > 0) {
            const [existingSuppliers, existingSupplierTypes] =
              await Promise.all([
                transactionalEntityManager.find(Supplier, {
                  where: { organizationId },
                }),
                transactionalEntityManager.find(SupplierType, {
                  where: [
                    { organizationId },
                    { organizationId: IsNull(), isSystem: true },
                  ],
                }),
              ]);
            existingSuppliers.forEach((supplier) => {
              supplierByName.set(normalizeCatalogName(supplier.name), supplier);
            });
            existingSupplierTypes
              .sort(
                (a, b) =>
                  Number(Boolean(a.organizationId)) -
                  Number(Boolean(b.organizationId)),
              )
              .forEach((supplierType) => {
                supplierTypeByName.set(
                  normalizeCatalogName(supplierType.name),
                  supplierType,
                );
              });
          }

          // Every numbered section in the workbook becomes a supplier type,
          // even when that section has no supplier on one particular file.
          for (const [sortOrder, categoryName] of categoryNames.entries()) {
            const categoryKey = normalizeCatalogName(categoryName);
            if (!supplierTypeByName.has(categoryKey)) {
              const baseCode = catalogCode(categoryName, 'IMPORT-TYPE');
              let code = baseCode;
              let suffix = 1;
              while (
                await transactionalEntityManager.findOne(SupplierType, {
                  where: { organizationId, code },
                })
              ) {
                code = catalogCode(
                  categoryName,
                  'IMPORT-TYPE',
                  String(suffix++),
                );
              }
              const supplierType = await transactionalEntityManager.save(
                SupplierType,
                transactionalEntityManager.create(SupplierType, {
                  code,
                  name: categoryName,
                  status: 'ACTIVE',
                  sortOrder,
                  organizationId,
                }),
              );
              supplierTypeByName.set(categoryKey, supplierType);
            }
          }

          for (const line of revenueLines) {
            if (
              line.passengerTypeCode &&
              !passengerTypes.has(line.passengerTypeCode)
            ) {
              const passengerType = await transactionalEntityManager.findOne(
                PassengerType,
                { where: { code: line.passengerTypeCode } },
              );
              if (passengerType)
                passengerTypes.set(line.passengerTypeCode, passengerType.id);
            }
            if (line.unitCode && !units.has(line.unitCode)) {
              const unit = await transactionalEntityManager.findOne(Unit, {
                where: { code: line.unitCode },
              });
              if (unit) units.set(line.unitCode, unit.id);
            }
          }

          const supplierIdByIndex = new Map<number, string>();
          for (const [index, line] of costLines.entries()) {
            if (
              line.serviceCategoryCode &&
              !serviceCategories.has(line.serviceCategoryCode)
            ) {
              const serviceCategory = await transactionalEntityManager.findOne(
                ServiceCategory,
                { where: { code: line.serviceCategoryCode } },
              );
              if (serviceCategory) {
                serviceCategories.set(
                  line.serviceCategoryCode,
                  serviceCategory.id,
                );
              }
            }

            if (line.supplierName?.trim()) {
              const supplierName = line.supplierName.trim();
              const supplierKey = normalizeCatalogName(supplierName);
              let supplierTypeId: string | undefined;

              if (line.categoryName?.trim()) {
                const categoryName = line.categoryName.trim();
                const categoryKey = normalizeCatalogName(categoryName);
                const supplierType = supplierTypeByName.get(categoryKey);
                supplierTypeId = supplierType?.id;
              }

              let supplier = supplierByName.get(supplierKey);
              if (!supplier) {
                supplier = await transactionalEntityManager.save(
                  Supplier,
                  transactionalEntityManager.create(Supplier, {
                    organizationId,
                    code: catalogCode(
                      supplierName,
                      'IMPORT-NCC',
                      id.slice(0, 6).toUpperCase(),
                    ),
                    name: supplierName,
                    supplierTypeId,
                    status: 'ACTIVE',
                  }),
                );
                supplierByName.set(supplierKey, supplier);
              } else if (!supplier.supplierTypeId && supplierTypeId) {
                supplier.supplierTypeId = supplierTypeId;
                supplier = await transactionalEntityManager.save(
                  Supplier,
                  supplier,
                );
                supplierByName.set(supplierKey, supplier);
              }

              supplierIdByIndex.set(index, supplier.id);
            }
          }

          const resolvedCostLines: CustomerBudgetLine[] = costLines.map(
            (line, index) => ({
              ...line,
              supplierId: supplierIdByIndex.get(index) ?? line.supplierId,
            }),
          );

          const resolvedCustomer = resolvedCustomerId
            ? await transactionalEntityManager.findOne(Customer, {
                where: { id: resolvedCustomerId, organizationId },
              })
            : null;
          const snapshotPhone =
            normalizeCustomerPhone(resolvedCustomer?.phone ?? phone) || null;
          const snapshotEmail =
            normalizeCustomerEmail(resolvedCustomer?.email ?? email) || null;

          estimate = await transactionalEntityManager.save(
            Estimate,
            transactionalEntityManager.create(Estimate, {
              organizationId,
              dossierId: savedDossier.id,
              versionNo: 1,
              status:
                activeImportStatus === DossierStatus.IN_REVIEW
                  ? EstimateStatus.IN_REVIEW
                  : activeImportStatus === DossierStatus.SUBMITTED
                    ? EstimateStatus.SUBMITTED
                    : EstimateStatus.DRAFT,
              sourceImportSessionId: id,
              currency: 'VND',
              createdBy: session.uploadedBy,
              customerPhoneSnapshot: snapshotPhone,
              customerEmailSnapshot: snapshotEmail,
              contactSnapshotAt: new Date(),
              note: [
                `Import từ: ${session.fileName}`,
                sourceSummary?.totalRevenue !== undefined &&
                  `Doanh thu nguồn: ${formatVnd(sourceSummary.totalRevenue)}`,
                sourceSummary?.totalCost !== undefined &&
                  `Chi phí nguồn: ${formatVnd(sourceSummary.totalCost)}`,
                sourceSummary?.totalProfit !== undefined &&
                  `Lợi nhuận nguồn: ${formatVnd(sourceSummary.totalProfit)}`,
                financialReconciliation &&
                  `Đối soát tài chính: ${financialReconciliation.status} (Delta DT: ${formatVnd(financialReconciliation.revenueDelta || 0)}, Delta CP: ${formatVnd(financialReconciliation.costDelta || 0)}, Delta LN: ${formatVnd(financialReconciliation.profitDelta || 0)})`,
                effectiveReconciliationResolution &&
                  `Lựa chọn đối soát: ${effectiveReconciliationResolution === 'PRESERVE_EXCEL_SUMMARY' ? 'Giữ nguyên số tổng Excel' : 'Lấy theo tổng từng dòng thực tế'}`,
              ]
                .filter(Boolean)
                .join('\n'),
            }),
          );

          for (const line of revenueLines) {
            const { multiplier, vatRate, netAmount, grossAmount } =
              computeLineAmounts(line);
            await transactionalEntityManager.save(
              EstimateRevenueLine,
              transactionalEntityManager.create(EstimateRevenueLine, {
                organizationId,
                estimateId: estimate.id,
                passengerTypeId: line.passengerTypeCode
                  ? passengerTypes.get(line.passengerTypeCode)
                  : undefined,
                description: line.description,
                quantity: line.quantity,
                unitId: line.unitCode ? units.get(line.unitCode) : undefined,
                multiplier,
                unitPrice: line.unitPrice,
                vatRate,
                netAmount,
                grossAmount,
                sortOrder: line.sortOrder,
              }),
            );
          }

          for (const line of resolvedCostLines) {
            const { multiplier, vatRate, netAmount, grossAmount } =
              computeLineAmounts(line);
            await transactionalEntityManager.save(
              EstimateCostLine,
              transactionalEntityManager.create(EstimateCostLine, {
                organizationId,
                estimateId: estimate.id,
                serviceCategoryId: line.serviceCategoryCode
                  ? serviceCategories.get(line.serviceCategoryCode)
                  : undefined,
                categoryTitle: line.categoryName,
                supplierId: line.supplierId,
                description: line.description,
                quantity: line.quantity,
                multiplier,
                unitPrice: line.unitPrice,
                vatRate,
                sourceAmount: line.sourceAmount,
                netAmount,
                grossAmount,
                note: line.note,
                sortOrder: line.sortOrder,
              }),
            );
          }
        }

        if (this.dossierWorkflowService) {
          const initResult =
            await this.dossierWorkflowService.initializeImportedDossierInTx(
              transactionalEntityManager,
              {
                user: userPayload,
                dossier: savedDossier,
                estimate,
              },
            );
          activeImportStatus = initResult.initialStatus;
        }

        const rowRevenue = resolveDossierSummaryTotal(
          revenueLines,
          sourceSummary?.totalRevenue,
          dossierFields.totalRevenue,
        );
        const rowCost = resolveDossierSummaryTotal(
          costLines,
          sourceSummary?.totalCost,
          dossierFields.totalCost,
        );

        const hasDuplicateWarning = Boolean(
          row.normalizedData?.warnings?.some(
            (w: { type?: string }) => w?.type === 'DUPLICATE_ACTIVE_DOSSIER',
          ),
        );

        const finalDossierId = savedDossier.id;
        const finalCode = savedDossier.code || generatedDossierCode;
        const linkedCustomer = resolvedCustomerId
          ? await transactionalEntityManager.findOne(Customer, {
              where: { id: resolvedCustomerId, organizationId },
            })
          : null;

        createdDossiers.push({
          dossierId: finalDossierId,
          code: finalCode,
          displayCode: savedDossier.displayCode ?? finalCode,
          status: savedDossier.status,
          customerName:
            linkedCustomer?.displayName || 'Chưa liên kết khách hàng',
          totalRevenue: Math.round(rowRevenue),
          totalCost: Math.round(rowCost),
          hasDuplicateWarning,
        });

        // Mark row as IMPORTED
        row.status = 'IMPORTED';
        await transactionalEntityManager.save(ImportRow, row);
      }

      // Update locked session status to CONFIRMED and persist createdDossierIds for non-budget hydration fallback
      lockedSession.status = ImportSessionStatus.CONFIRMED;
      lockedSession.summary = {
        ...(lockedSession.summary ?? {}),
        createdDossierIds: createdDossiers.map((d) => d.dossierId),
      };
      await transactionalEntityManager.save(ImportSession, lockedSession);
    });

    await this.auditLogsService.record({
      organizationId,
      actorUserId: effectiveActorUserId ?? session.uploadedBy,
      action: AuditAction.IMPORT_CONFIRMED,
      entityType: AuditEntityType.IMPORT_SESSION,
      entityId: id,
      afterData: {
        status: ImportSessionStatus.CONFIRMED,
        importedRowsCount,
        createdDossierCodes: createdDossiers.map((d) => d.code),
      },
    });

    return {
      message: 'Nhập dữ liệu thành công',
      importedRowsCount,
      createdDossiers,
      ...(activeImportStatus === DossierStatus.SUBMITTED
        ? { sentToOperations: true }
        : {}),
      ...(activeImportStatus === DossierStatus.IN_REVIEW
        ? { underReview: true }
        : {}),
    };
  }

  private assertSessionConfirmable(session: ImportSession): void {
    if (session.status === ImportSessionStatus.CONFIRMED) {
      throw new ConflictException(
        'Phiên nhập dữ liệu này đã được xác nhận trước đó',
      );
    }
    if (session.status !== ImportSessionStatus.READY_FOR_REVIEW) {
      throw new BadRequestException(
        'Chỉ có thể xác nhận phiên nhập dữ liệu ở trạng thái sẵn sàng duyệt (READY_FOR_REVIEW)',
      );
    }
    if (session.errorRows > 0) {
      throw new BadRequestException(
        'Không thể import phiên nhập dữ liệu có chứa lỗi. Vui lòng chỉnh sửa các dòng lỗi trước.',
      );
    }
  }
}
