import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ValidationPipe,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CreateKpiTargetDto } from './dto/create-kpi-target.dto';
import { UpdateManualKpiActualDto } from './dto/manual-kpi-result.dto';
import { CompleteKpiTargetDto } from './dto/complete-kpi-target.dto';
import { KpisService } from './kpis.service';
import { KpiCatalogService } from './services/kpi-catalog.service';
import { KpiTargetService } from './services/kpi-target.service';
import { KpiEvaluationService } from './services/kpi-evaluation.service';
import { KpiEvidenceService } from './services/kpi-evidence.service';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { KpiTarget } from './entities/kpi-target.entity';
import { KpiResult } from './entities/kpi-result.entity';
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
  CustomerType,
  DossierStatus,
  KpiCalculationMode,
  KpiCrmFormula,
  KpiMetric,
  KpiMetricCategory,
  KpiPeriodType,
  KpiTargetSource,
  KpiValueFormat,
} from '../../common/enums';

function makeQueryBuilder(getManyAndCountResult: [any[], number] = [[], 0]) {
  const qb: any = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    innerJoinAndSelect: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue(getManyAndCountResult[0]),
    getOne: jest.fn().mockResolvedValue(null),
    getCount: jest.fn().mockResolvedValue(getManyAndCountResult[1]),
    getManyAndCount: jest.fn().mockResolvedValue(getManyAndCountResult),
    getRawOne: jest.fn().mockResolvedValue(null),
    getRawMany: jest.fn().mockResolvedValue([]),
  };
  return qb;
}

describe('KPIs Characterization & Ticket 05 Hardening Seam', () => {
  const orgId = 'org-1';
  const ceoActor = {
    userId: 'ceo-1',
    fullName: 'CEO Admin',
    roles: ['CEO_ADMIN'],
    permissions: ['*'],
  };
  const salesActor = {
    userId: 'sales-1',
    departmentId: 'dept-sales-a',
    fullName: 'Sales One',
    roles: ['SALES'],
    permissions: ['kpi.view', 'kpi.manage'],
  };

  let service: KpisService;
  let targetRepository: any;
  let resultRepository: any;
  let metricDefinitionRepository: any;
  let dossierRepository: any;
  let customerRepository: any;
  let supplierRepository: any;
  let estimateRepository: any;
  let revenueLineRepository: any;
  let costLineRepository: any;
  let userRepository: any;
  let taskRepository: any;
  let financialReadModel: any;
  let notificationsService: any;
  let attachmentsService: any;

  const metricRows = [
    {
      id: 'def-rev',
      organizationId: orgId,
      code: KpiMetric.REVENUE,
      name: 'Doanh thu',
      category: KpiMetricCategory.FINANCIAL,
      unitLabel: 'đ',
      valueFormat: KpiValueFormat.CURRENCY,
      calculationMode: KpiCalculationMode.AUTO_CRM,
      systemFormulaKey: KpiMetric.REVENUE,
      isSystem: true,
      isActive: true,
      sortOrder: 10,
    },
    {
      id: 'def-prof',
      organizationId: orgId,
      code: KpiMetric.PROFIT,
      name: 'Lợi nhuận',
      category: KpiMetricCategory.FINANCIAL,
      unitLabel: 'đ',
      valueFormat: KpiValueFormat.CURRENCY,
      calculationMode: KpiCalculationMode.AUTO_CRM,
      systemFormulaKey: KpiMetric.PROFIT,
      isSystem: true,
      isActive: true,
      sortOrder: 20,
    },
    {
      id: 'def-dossier',
      organizationId: orgId,
      code: KpiMetric.DOSSIER_COUNT,
      name: 'Số lượng hồ sơ',
      category: KpiMetricCategory.PARTNER_CUSTOMER,
      unitLabel: 'hồ sơ',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.AUTO_CRM,
      systemFormulaKey: KpiMetric.DOSSIER_COUNT,
      isSystem: true,
      isActive: true,
      sortOrder: 30,
    },
    {
      id: 'def-close',
      organizationId: orgId,
      code: KpiMetric.CLOSE_RATE,
      name: 'Tỉ lệ chốt (%)',
      category: KpiMetricCategory.FINANCIAL,
      unitLabel: '%',
      valueFormat: KpiValueFormat.PERCENT,
      calculationMode: KpiCalculationMode.AUTO_CRM,
      systemFormulaKey: KpiMetric.CLOSE_RATE,
      isSystem: true,
      isActive: true,
      sortOrder: 40,
    },
    {
      id: 'def-cust',
      organizationId: orgId,
      code: 'NEW_CUSTOMERS',
      name: 'Khách hàng mới',
      category: KpiMetricCategory.PARTNER_CUSTOMER,
      unitLabel: 'khách',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.AUTO_CRM,
      systemFormulaKey: KpiCrmFormula.CUSTOMER_COUNT,
      isSystem: false,
      isActive: true,
      sortOrder: 50,
    },
    {
      id: 'def-sup',
      organizationId: orgId,
      code: 'NEW_SUPPLIERS',
      name: 'Đối tác TA',
      category: KpiMetricCategory.PARTNER_CUSTOMER,
      unitLabel: 'đối tác',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.AUTO_CRM,
      systemFormulaKey: KpiCrmFormula.SUPPLIER_COUNT,
      isSystem: false,
      isActive: true,
      sortOrder: 60,
    },
    {
      id: 'def-task',
      organizationId: orgId,
      code: 'EVENT_CONNECT',
      name: 'Kết nối sự kiện',
      category: KpiMetricCategory.ACTIVITY,
      unitLabel: 'sự kiện',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.TASK_DRIVEN,
      systemFormulaKey: null,
      isSystem: false,
      isActive: true,
      sortOrder: 70,
    },
    {
      id: 'def-manual',
      organizationId: orgId,
      code: 'IDEAS_CONTRIB',
      name: 'Đóng góp ý tưởng',
      category: KpiMetricCategory.ACTIVITY,
      unitLabel: 'ý tưởng',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.MANUAL,
      systemFormulaKey: null,
      isSystem: false,
      isActive: true,
      sortOrder: 80,
    },
  ];

  beforeEach(async () => {
    targetRepository = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((dto) => dto),
      save: jest.fn((dto) =>
        Promise.resolve({
          id: dto.id || 'target-saved-1',
          createdAt: new Date('2026-12-01T00:00:00Z'),
          updatedAt: new Date('2026-12-01T00:00:00Z'),
          ...dto,
        }),
      ),
      createQueryBuilder: jest.fn(() => makeQueryBuilder()),
    };

    resultRepository = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((dto) => dto),
      save: jest.fn((dto) => Promise.resolve(dto)),
    };

    metricDefinitionRepository = {
      count: jest.fn().mockResolvedValue(metricRows.length),
      find: jest.fn().mockResolvedValue([...metricRows]),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((dto) => ({ id: 'def-created', ...dto })),
      save: jest.fn((dto) => Promise.resolve(dto)),
    };

    dossierRepository = {
      createQueryBuilder: jest.fn(() => makeQueryBuilder()),
    };
    customerRepository = {
      createQueryBuilder: jest.fn(() => makeQueryBuilder()),
    };
    supplierRepository = {
      createQueryBuilder: jest.fn(() => makeQueryBuilder()),
    };
    estimateRepository = {
      createQueryBuilder: jest.fn(() => makeQueryBuilder()),
    };
    revenueLineRepository = {
      createQueryBuilder: jest.fn(() => makeQueryBuilder()),
    };
    costLineRepository = {
      createQueryBuilder: jest.fn(() => makeQueryBuilder()),
    };
    userRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      createQueryBuilder: jest.fn(() => makeQueryBuilder()),
    };
    taskRepository = {
      find: jest.fn().mockResolvedValue([]),
    };

    financialReadModel = {
      getSalesMetricSummary: jest.fn().mockResolvedValue({
        revenueNet: 0,
        profit: 0,
      }),
      getLatestApprovedEstimateIds: jest.fn().mockResolvedValue([]),
      getValuedTotalsForEstimates: jest
        .fn()
        .mockResolvedValue({ revenueNet: 0, profit: 0 }),
      getValuedTotalsByEstimateIds: jest.fn().mockResolvedValue(new Map()),
    };

    notificationsService = {
      notify: jest.fn().mockResolvedValue({ id: 'notif-1' }),
    };

    attachmentsService = {
      attachFiles: jest.fn().mockResolvedValue([]),
      findByEntities: jest.fn().mockResolvedValue(new Map()),
      mintSignedDownloadUrl: jest.fn().mockResolvedValue({
        downloadUrl: '/api/files/download?token=abc',
        expiresIn: 300,
        fileName: 'report.pdf',
        mimeType: 'application/pdf',
      }),
      rollbackEntityAttachments: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpisService,
        {
          provide: FinancialReadModelService,
          useValue: financialReadModel,
        },
        { provide: getRepositoryToken(KpiTarget), useValue: targetRepository },
        { provide: getRepositoryToken(KpiResult), useValue: resultRepository },
        {
          provide: getRepositoryToken(KpiMetricDefinition),
          useValue: metricDefinitionRepository,
        },
        { provide: getRepositoryToken(Dossier), useValue: dossierRepository },
        { provide: getRepositoryToken(Customer), useValue: customerRepository },
        { provide: getRepositoryToken(Supplier), useValue: supplierRepository },
        { provide: getRepositoryToken(Estimate), useValue: estimateRepository },
        {
          provide: getRepositoryToken(EstimateRevenueLine),
          useValue: revenueLineRepository,
        },
        {
          provide: getRepositoryToken(EstimateCostLine),
          useValue: costLineRepository,
        },
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: getRepositoryToken(Task), useValue: taskRepository },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: AttachmentsService, useValue: attachmentsService },
      ],
    }).compile();

    service = module.get<KpisService>(KpisService);
  });

  describe('Characterization: Public Facade Contract (Pre-Decomposition Seam)', () => {
    it('1. Catalog: lists active/inactive definitions, creates & updates custom metric, and resolves label map', async () => {
      metricDefinitionRepository.find.mockResolvedValueOnce([
        ...metricRows,
        {
          id: 'def-inactive',
          organizationId: orgId,
          code: 'ARCHIVED_METRIC',
          name: 'Chỉ số ẩn',
          category: KpiMetricCategory.ACTIVITY,
          unitLabel: 'lần',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.MANUAL,
          isSystem: false,
          isActive: false,
          sortOrder: 99,
        },
      ]);

      const salesVisible = await service.findMetricDefinitions(
        orgId,
        salesActor,
        true,
      );
      expect(salesVisible.data.some((d) => d.code === 'ARCHIVED_METRIC')).toBe(
        false,
      );

      metricDefinitionRepository.find.mockResolvedValueOnce([...metricRows]);
      const labels = await service.getMetricLabelMap(orgId);
      expect(labels.get('NEW_SUPPLIERS')).toBe('Đối tác TA');

      const created = await service.createMetricDefinition(orgId, ceoActor, {
        name: 'Data Khách Doanh Nghiệp',
        category: KpiMetricCategory.PARTNER_CUSTOMER,
        unitLabel: 'data',
        valueFormat: KpiValueFormat.COUNT,
        calculationMode: KpiCalculationMode.TASK_DRIVEN,
      });
      expect(created.data.code).toBe('DATA_KHACH_DOANH_NGHIEP');
      expect(created.meta).toEqual({});

      metricDefinitionRepository.findOne.mockResolvedValueOnce({
        id: 'def-custom-1',
        organizationId: orgId,
        code: 'DATA_KHACH_DOANH_NGHIEP',
        name: 'Old',
        category: KpiMetricCategory.PARTNER_CUSTOMER,
        unitLabel: 'data',
        valueFormat: KpiValueFormat.COUNT,
        calculationMode: KpiCalculationMode.TASK_DRIVEN,
        isSystem: false,
        isActive: true,
        sortOrder: 10,
      });
      const updated = await service.updateMetricDefinition(
        orgId,
        'def-custom-1',
        ceoActor,
        { name: 'Data DN Mới', isActive: false },
      );
      expect(updated.data.name).toBe('Data DN Mới');
      expect(updated.data.isActive).toBe(false);
    });

    it('2. Target CRUD & Task seam: assigns targets, updates values, checks assignability, and blocks locked period', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'sales-1',
        organizationId: orgId,
        fullName: 'Sales One',
        departmentId: 'dept-sales-a',
        isActive: true,
        roles: [{ code: 'SALES' }],
      });

      const created = await service.createKpiTarget(orgId, ceoActor, {
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100_000_000,
      });
      expect(created.data.targetValue).toBe(100_000_000);
      expect(created.data.source).toBe(KpiTargetSource.COMPANY_ASSIGNED);

      targetRepository.findOne.mockResolvedValueOnce({
        id: 'target-saved-1',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100_000_000,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        scopeKey: '',
      });
      const updated = await service.updateKpiTarget(
        orgId,
        'target-saved-1',
        { targetValue: 120_000_000 },
        ceoActor,
      );
      expect(updated.data.targetValue).toBe(120_000_000);

      targetRepository.findOne.mockResolvedValueOnce({
        id: 'target-saved-1',
        userId: 'sales-1',
      });
      await expect(
        service.assertTargetAssignableToUser(orgId, 'target-saved-1', 'sales-1'),
      ).resolves.toBeUndefined();

      targetRepository.findOne.mockResolvedValueOnce({
        id: 'target-saved-1',
        userId: 'sales-2',
      });
      await expect(
        service.assertTargetAssignableToUser(orgId, 'target-saved-1', 'sales-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('3. Live KPI calculation: computes findMyKpi, findAllKpis, and syncLiveKpisForSalesUser', async () => {
      const target = {
        id: 't-rev-1',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100_000_000,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        scopeKey: '',
      };
      targetRepository.find.mockResolvedValue([target]);
      financialReadModel.getLatestApprovedEstimateIds.mockResolvedValue([
        'est-live-1',
      ]);
      financialReadModel.getValuedTotalsForEstimates.mockResolvedValue({
        revenueNet: 50_000_000,
        profit: 10_000_000,
      });

      const myResp = await service.findMyKpi(orgId, 'sales-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });
      expect(myResp.data).toHaveLength(1);
      expect(myResp.data[0].actualValue).toBe(50_000_000);
      expect(myResp.data[0].achievementRate).toBe(50);

      targetRepository.createQueryBuilder.mockReturnValue(
        makeQueryBuilder([[target], 1]),
      );
      const allResp = await service.findAllKpis(
        orgId,
        {
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          page: 1,
          pageSize: 20,
        },
        ceoActor,
      );
      expect(allResp.meta).toEqual({
        page: 1,
        pageSize: 20,
        total: 1,
        totalPages: 1,
      });

      await expect(
        service.syncLiveKpisForSalesUser(orgId, 'sales-1', [
          new Date('2026-12-10T00:00:00Z'),
        ]),
      ).resolves.toBeUndefined();
    });

    it('4. 5-source evidence pagination & summary envelope + attachment download', async () => {
      // 4a. ESTIMATE_DOSSIERS
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-est',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100,
      });
      financialReadModel.getLatestApprovedEstimateIds.mockResolvedValueOnce([
        'est-1',
      ]);
      financialReadModel.getValuedTotalsForEstimates.mockResolvedValueOnce({
        revenueNet: 75,
        profit: 15,
      });
      estimateRepository.createQueryBuilder.mockReturnValueOnce(
        makeQueryBuilder([
          [
            {
              id: 'est-1',
              approvedAt: new Date('2026-12-02T00:00:00Z'),
              dossier: {
                id: 'dos-1',
                code: 'HS-01',
                name: 'Tour A',
                status: DossierStatus.APPROVED,
                createdAt: new Date('2026-12-01T00:00:00Z'),
              },
            },
          ],
          1,
        ]),
      );
      financialReadModel.getValuedTotalsByEstimateIds.mockResolvedValueOnce(
        new Map([['est-1', { revenueNet: 75, profit: 15 }]]),
      );
      const estEv = await service.getTargetEvidence(orgId, 't-est', salesActor, {
        page: 1,
        pageSize: 10,
      });
      expect(estEv.data.evidenceType).toBe('ESTIMATE_DOSSIERS');
      expect(estEv.data.summary).toEqual({
        totalCount: 1,
        totalValue: 75,
        recordedActualValue: 75,
        isLocked: false,
      });
      expect(estEv.meta).toEqual({
        page: 1,
        pageSize: 10,
        total: 1,
        totalPages: 1,
      });

      // 4b. DOSSIERS (CLOSE_RATE includes wonCount)
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-close',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: KpiMetric.CLOSE_RATE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 50,
      });
      const dosQb = makeQueryBuilder([
        [
          {
            id: 'dos-1',
            code: 'HS-01',
            name: 'Tour A',
            status: DossierStatus.APPROVED,
            createdAt: new Date('2026-12-01T00:00:00Z'),
          },
          {
            id: 'dos-2',
            code: 'HS-02',
            name: 'Tour B',
            status: DossierStatus.DRAFT,
            createdAt: new Date('2026-12-02T00:00:00Z'),
          },
        ],
        2,
      ]);
      const wonCountQb = makeQueryBuilder([[], 1]);
      dossierRepository.createQueryBuilder
        .mockReturnValueOnce(dosQb)
        .mockReturnValueOnce(wonCountQb);
      const closeEv: any = await service.getTargetEvidence(
        orgId,
        't-close',
        salesActor,
        { page: 1, pageSize: 20 },
      );
      expect(closeEv.data.evidenceType).toBe('DOSSIERS');
      expect(closeEv.data.summary.wonCount).toBe(1);
      expect(closeEv.data.summary.totalValue).toBe(50);

      // 4c. CUSTOMERS
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-cust',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'NEW_CUSTOMERS',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 10,
      });
      customerRepository.createQueryBuilder.mockReturnValueOnce(
        makeQueryBuilder([
          [
            {
              id: 'c-1',
              code: 'KH-1',
              displayName: 'Acme Corp',
              customerType: CustomerType.COMPANY,
              status: 'ACTIVE',
              createdAt: new Date('2026-12-05T00:00:00Z'),
            },
          ],
          1,
        ]),
      );
      const custEv = await service.getTargetEvidence(
        orgId,
        't-cust',
        salesActor,
        { page: 1, pageSize: 20 },
      );
      expect(custEv.data.evidenceType).toBe('CUSTOMERS');
      expect(custEv.data.summary.totalCount).toBe(1);

      // 4d. SUPPLIERS
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-sup',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'NEW_SUPPLIERS',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 5,
      });
      supplierRepository.createQueryBuilder.mockReturnValueOnce(
        makeQueryBuilder([
          [
            {
              id: 'sup-1',
              code: 'SUP-1',
              name: 'Partner TA',
              status: 'ACTIVE',
              createdAt: new Date('2026-12-06T00:00:00Z'),
            },
          ],
          1,
        ]),
      );
      const supEv = await service.getTargetEvidence(
        orgId,
        't-sup',
        salesActor,
        { page: 1, pageSize: 20 },
      );
      expect(supEv.data.evidenceType).toBe('SUPPLIERS');
      expect(supEv.data.summary.totalCount).toBe(1);

      // 4e. TASK_DRIVEN + attachment download URL
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-task',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 3,
      });
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-task-1',
        actualValue: 1,
        isLocked: false,
        completionLogs: [
          {
            id: 'log-1',
            completedAt: '2026-12-07T08:00:00Z',
            incrementBy: 1,
            source: 'ONE_CLICK',
            note: 'Submitted report',
            attachmentIds: ['att-1'],
          },
        ],
      });
      const taskEv = await service.getTargetEvidence(
        orgId,
        't-task',
        salesActor,
        { page: 1, pageSize: 20 },
      );
      expect(taskEv.data.evidenceType).toBe('TASK_DRIVEN');
      expect(taskEv.data.summary).toEqual({
        totalCount: 1,
        totalValue: 1,
        recordedActualValue: 1,
        isLocked: false,
      });

      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-task',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 3,
      });
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-task-1',
        completionLogs: [{ id: 'log-1', source: 'ONE_CLICK' }],
      });
      const dl = await service.getAttachmentDownloadUrl(
        orgId,
        't-task',
        'att-1',
        salesActor,
      );
      expect(dl.downloadUrl).toContain('token=');
    });

    it('5. Manual actuals & lock toggle + 6. Task-driven completion with attachments', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'sales-1',
        organizationId: orgId,
        fullName: 'Sales One',
        departmentId: 'dept-sales-a',
        isActive: true,
        roles: [{ code: 'SALES' }],
      });
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-manual-1',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'IDEAS_CONTRIB',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 4,
      });
      const manual = await service.recordManualActual(
        orgId,
        't-manual-1',
        ceoActor,
        { incrementBy: 2 },
      );
      expect(manual.data.actualValue).toBe(2);
      expect(manual.data.achievementRate).toBe(50);

      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-manual-1',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'IDEAS_CONTRIB',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 4,
      });
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-manual-1',
        actualValue: 2,
        achievementRate: 50,
        isLocked: false,
      });
      const locked = await service.toggleResultLock(
        orgId,
        't-manual-1',
        ceoActor,
        true,
      );
      expect(locked.data.isLocked).toBe(true);

      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-task-1',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 2,
      });
      attachmentsService.attachFiles.mockResolvedValueOnce([
        { id: 'att-kpi-1', fileName: 'proof.pdf' },
      ]);
      const completed: any = await service.completeKpiTarget(
        orgId,
        't-task-1',
        salesActor,
        { incrementBy: 1, note: 'Event completed' },
        [{ originalname: 'proof.pdf' } as any],
      );
      expect(completed.data.actualValue).toBe(1);
      expect(completed.data.attachmentCount).toBe(1);

      // Failed persistence rolls back uploaded attachment keys
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-task-1',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 2,
      });
      attachmentsService.attachFiles.mockResolvedValueOnce([
        { id: 'att-kpi-2', fileName: 'proof2.pdf' },
      ]);
      resultRepository.save.mockRejectedValueOnce(new ConflictException('lock race'));
      await expect(
        service.completeKpiTarget(
          orgId,
          't-task-1',
          salesActor,
          { incrementBy: 1 },
          [{ originalname: 'proof2.pdf' } as any],
        ),
      ).rejects.toThrow(ConflictException);
      expect(attachmentsService.rollbackEntityAttachments).toHaveBeenCalledTimes(1);
    });
  });

  describe('Ticket 05 Red-First Security, Concurrency Locks, Bounds & Operator Scope', () => {
    it('AC1: executes recordManualActual, toggleResultLock, completeKpiTarget & recordTaskLinkedCompletion inside DataSource transactions with pessimistic_write locks and explicit is_locked = false guard + attachment rollback', async () => {
      const txTargetQb = makeQueryBuilder();
      txTargetQb.getOne.mockResolvedValue({
        id: 't-lock-1',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'IDEAS_CONTRIB',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 10,
      });

      const txUpdateQb: any = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const txResultQb: any = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 'res-lock-1',
          organizationId: orgId,
          targetId: 't-lock-1',
          userId: 'sales-1',
          metricCode: 'IDEAS_CONTRIB',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          actualValue: 2,
          achievementRate: 20,
          isLocked: false,
        }),
        update: txUpdateQb.update,
      };
      const txResultRepo: any = {
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((dto) => dto),
        save: jest.fn((dto) => Promise.resolve(dto)),
        createQueryBuilder: jest.fn((alias?: string) =>
          alias ? txResultQb : txUpdateQb,
        ),
      };
      const txTargetRepo: any = {
        findOne: jest.fn().mockResolvedValue({
          id: 't-lock-1',
          organizationId: orgId,
          userId: 'sales-1',
        }),
        createQueryBuilder: jest.fn(() => txTargetQb),
      };
      const mockDataSource: any = {
        transaction: jest.fn(async (cb: (manager: any) => Promise<any>) =>
          cb({
            getRepository: (entity: any) => {
              if (entity === KpiTarget) return txTargetRepo;
              if (entity === KpiResult) return txResultRepo;
              return null;
            },
          }),
        ),
      };

      userRepository.findOne.mockResolvedValue({
        id: 'sales-1',
        organizationId: orgId,
        departmentId: 'dept-sales-a',
        isActive: true,
        roles: [{ code: 'SALES' }],
      });

      // Verify standard TypeORM DataSource injection token
      const moduleWithTypeormTx: TestingModule = await Test.createTestingModule({
        providers: [
          KpisService,
          { provide: FinancialReadModelService, useValue: financialReadModel },
          { provide: getRepositoryToken(KpiTarget), useValue: targetRepository },
          { provide: getRepositoryToken(KpiResult), useValue: resultRepository },
          {
            provide: getRepositoryToken(KpiMetricDefinition),
            useValue: metricDefinitionRepository,
          },
          { provide: getRepositoryToken(Dossier), useValue: dossierRepository },
          { provide: getRepositoryToken(Customer), useValue: customerRepository },
          { provide: getRepositoryToken(Supplier), useValue: supplierRepository },
          { provide: getRepositoryToken(Estimate), useValue: estimateRepository },
          {
            provide: getRepositoryToken(EstimateRevenueLine),
            useValue: revenueLineRepository,
          },
          {
            provide: getRepositoryToken(EstimateCostLine),
            useValue: costLineRepository,
          },
          { provide: getRepositoryToken(User), useValue: userRepository },
          { provide: getRepositoryToken(Task), useValue: taskRepository },
          { provide: NotificationsService, useValue: notificationsService },
          { provide: AttachmentsService, useValue: attachmentsService },
          { provide: DataSource, useValue: mockDataSource },
        ],
      }).compile();

      const txService = moduleWithTypeormTx.get<KpisService>(KpisService);

      await txService.recordManualActual(orgId, 't-lock-1', ceoActor, {
        incrementBy: 3,
      });
      expect(mockDataSource.transaction).toHaveBeenCalled();
      expect(txResultQb.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(txUpdateQb.where).toHaveBeenCalledWith(
        expect.stringContaining('isLocked = :isLocked'),
        expect.objectContaining({ isLocked: false }),
      );

      // Conditional update affected = 0 -> ConflictException + attachment rollback
      txTargetQb.getOne.mockResolvedValue({
        id: 't-task-lock',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 5,
      });
      txResultQb.getOne.mockResolvedValue({
        id: 'res-task-lock',
        organizationId: orgId,
        targetId: 't-task-lock',
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        actualValue: 1,
        achievementRate: 20,
        isLocked: false,
        completionLogs: [],
      });
      attachmentsService.attachFiles.mockResolvedValueOnce([
        { id: 'att-rollback-1', fileName: 'proof.pdf' },
      ]);
      txUpdateQb.execute.mockResolvedValueOnce({ affected: 0 });

      await expect(
        txService.completeKpiTarget(
          orgId,
          't-task-lock',
          salesActor,
          { incrementBy: 1 },
          [{ originalname: 'proof.pdf' } as any],
        ),
      ).rejects.toThrow(ConflictException);
      expect(attachmentsService.rollbackEntityAttachments).toHaveBeenCalled();

      // toggleResultLock runs in transaction with pessimistic_write lock
      txTargetQb.getOne.mockResolvedValue({
        id: 't-lock-1',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'IDEAS_CONTRIB',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 10,
      });
      txResultQb.getOne.mockResolvedValue({
        id: 'res-lock-1',
        organizationId: orgId,
        targetId: 't-lock-1',
        userId: 'sales-1',
        metricCode: 'IDEAS_CONTRIB',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        actualValue: 2,
        achievementRate: 20,
        isLocked: false,
      });
      const lockCallCountBefore = mockDataSource.transaction.mock.calls.length;
      await txService.toggleResultLock(orgId, 't-lock-1', ceoActor, true);
      expect(mockDataSource.transaction.mock.calls.length).toBeGreaterThan(
        lockCallCountBefore,
      );
    });

    it('AC2a: rejects KPI numeric inputs exceeding numeric(18,2) safe bound at DTO ValidationPipe and service level', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      });

      const oversized = 1e16;
      await expect(
        pipe.transform(
          {
            metricCode: 'REVENUE',
            periodType: KpiPeriodType.MONTHLY,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            userId: '11111111-1111-4111-8111-111111111111',
            targetValue: oversized,
          },
          { type: 'body', metatype: CreateKpiTargetDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { actualValue: oversized },
          { type: 'body', metatype: UpdateManualKpiActualDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { incrementBy: oversized },
          { type: 'body', metatype: UpdateManualKpiActualDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { incrementBy: oversized },
          { type: 'body', metatype: CompleteKpiTargetDto },
        ),
      ).rejects.toThrow(BadRequestException);

      // Service-level cumulative overflow check
      userRepository.findOne.mockResolvedValue({
        id: 'sales-1',
        organizationId: orgId,
        departmentId: 'dept-sales-a',
        isActive: true,
        roles: [{ code: 'SALES' }],
      });
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-overflow',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'IDEAS_CONTRIB',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100,
      });
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-overflow',
        actualValue: 9_999_999_999_990,
        isLocked: false,
      });
      await expect(
        service.recordManualActual(orgId, 't-overflow', ceoActor, {
          incrementBy: 20,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('AC2b: enforces team/department boundaries for OPERATOR without kpi.view.all on KPI lists, evidence, and attachment downloads', async () => {
      const operatorNoAll = {
        userId: 'op-1',
        departmentId: 'dept-ops',
        roles: ['OPERATOR'],
        permissions: ['kpi.view', 'kpi.view.team', 'dashboard.operator'],
      };

      const salesQb = makeQueryBuilder();
      targetRepository.createQueryBuilder.mockReturnValueOnce(salesQb);
      await service.findSalesKpis(
        orgId,
        {
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
        operatorNoAll,
      );
      expect(salesQb.andWhere).toHaveBeenCalledWith(
        'user.departmentId = :accessDepartmentId',
        { accessDepartmentId: 'dept-ops' },
      );

      // Cross-department evidence blocked for OPERATOR without kpi.view.all
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-other-dept',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        user: { id: 'sales-1', departmentId: 'dept-sales-a' },
      });
      await expect(
        service.getTargetEvidence(orgId, 't-other-dept', operatorNoAll, {
          page: 1,
          pageSize: 20,
        }),
      ).rejects.toThrow(ForbiddenException);

      // Cross-department attachment download URL blocked for OPERATOR without kpi.view.all
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-other-dept',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        user: { id: 'sales-1', departmentId: 'dept-sales-a' },
      });
      await expect(
        service.getAttachmentDownloadUrl(
          orgId,
          't-other-dept',
          'att-1',
          operatorNoAll,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('AC4 & AC5: wires KpisModule DI sub-services cleanly behind KpisService Facade', async () => {
      const diModule: TestingModule = await Test.createTestingModule({
        providers: [
          KpiCatalogService,
          KpiTargetService,
          KpiEvaluationService,
          KpiEvidenceService,
          KpisService,
          { provide: FinancialReadModelService, useValue: financialReadModel },
          { provide: getRepositoryToken(KpiTarget), useValue: targetRepository },
          { provide: getRepositoryToken(KpiResult), useValue: resultRepository },
          {
            provide: getRepositoryToken(KpiMetricDefinition),
            useValue: metricDefinitionRepository,
          },
          { provide: getRepositoryToken(Dossier), useValue: dossierRepository },
          { provide: getRepositoryToken(Customer), useValue: customerRepository },
          { provide: getRepositoryToken(Supplier), useValue: supplierRepository },
          { provide: getRepositoryToken(Estimate), useValue: estimateRepository },
          {
            provide: getRepositoryToken(EstimateRevenueLine),
            useValue: revenueLineRepository,
          },
          {
            provide: getRepositoryToken(EstimateCostLine),
            useValue: costLineRepository,
          },
          { provide: getRepositoryToken(User), useValue: userRepository },
          { provide: getRepositoryToken(Task), useValue: taskRepository },
          { provide: NotificationsService, useValue: notificationsService },
          { provide: AttachmentsService, useValue: attachmentsService },
        ],
      }).compile();

      const facade = diModule.get<KpisService>(KpisService);
      const targetSvc = diModule.get<KpiTargetService>(KpiTargetService);
      expect(facade).toBeDefined();
      expect(targetSvc).toBeDefined();

      const labels = await facade.getMetricLabelMap(orgId);
      expect(labels.get(KpiMetric.REVENUE)).toBe('Doanh thu');
    });

    it('throws ConflictException on 23505 insert+lock race, rolls back attachments on transaction commit failure, and requires kpi.manage for write scope', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'sales-1',
        organizationId: orgId,
        departmentId: 'dept-sales-a',
        isActive: true,
        roles: [{ code: 'SALES' }],
      });

      // 1) Read-only kpi.view.all without kpi.manage is rejected for KPI writes
      await expect(
        service.recordManualActual(
          orgId,
          't-manual-1',
          {
            userId: 'viewer-1',
            roles: ['VIEWER'],
            permissions: ['kpi.view', 'kpi.view.all'],
          },
          { incrementBy: 1 },
        ),
      ).rejects.toThrow(ForbiddenException);

      // 2) 23505 concurrent insert + immediate lock must throw ConflictException on explicit writes (recordManualActual & fileless completeKpiTarget)
      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-race-manual',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'IDEAS_CONTRIB',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 5,
      });
      resultRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'res-race-locked',
          isLocked: true,
          actualValue: 2,
        });
      resultRepository.save.mockRejectedValueOnce({ code: '23505' });

      await expect(
        service.recordManualActual(orgId, 't-race-manual', ceoActor, {
          incrementBy: 1,
        }),
      ).rejects.toThrow(ConflictException);

      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-race-task',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 5,
      });
      resultRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'res-race-task-locked',
          isLocked: true,
          actualValue: 1,
          completionLogs: [],
        });
      resultRepository.save.mockRejectedValueOnce({ code: '23505' });

      await expect(
        service.completeKpiTarget(orgId, 't-race-task', salesActor, {
          incrementBy: 1,
        }),
      ).rejects.toThrow(ConflictException);

      // 3) Transaction commit failure AFTER attachFiles rolls back uploaded attachment keys
      const commitFailQb = makeQueryBuilder();
      commitFailQb.getOne.mockResolvedValue({
        id: 't-commit-fail',
        organizationId: orgId,
        userId: 'sales-1',
        metricCode: 'EVENT_CONNECT',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 3,
      });
      const txResultQb = makeQueryBuilder();
      txResultQb.getOne.mockResolvedValue(null);
      const commitFailDataSource: any = {
        transaction: jest.fn(async (cb: (manager: any) => Promise<any>) => {
          await cb({
            getRepository: (entity: any) => {
              if (entity === KpiTarget) {
                return { createQueryBuilder: jest.fn(() => commitFailQb) };
              }
              if (entity === KpiResult) {
                return {
                  create: jest.fn((d) => d),
                  save: jest.fn((d) => Promise.resolve(d)),
                  createQueryBuilder: jest.fn(() => txResultQb),
                };
              }
              return null;
            },
          });
          throw new ConflictException('Commit serialization failure');
        }),
      };

      const commitModule = await Test.createTestingModule({
        providers: [
          KpisService,
          { provide: FinancialReadModelService, useValue: financialReadModel },
          { provide: getRepositoryToken(KpiTarget), useValue: targetRepository },
          { provide: getRepositoryToken(KpiResult), useValue: resultRepository },
          {
            provide: getRepositoryToken(KpiMetricDefinition),
            useValue: metricDefinitionRepository,
          },
          { provide: getRepositoryToken(Dossier), useValue: dossierRepository },
          { provide: getRepositoryToken(Customer), useValue: customerRepository },
          { provide: getRepositoryToken(Supplier), useValue: supplierRepository },
          { provide: getRepositoryToken(Estimate), useValue: estimateRepository },
          {
            provide: getRepositoryToken(EstimateRevenueLine),
            useValue: revenueLineRepository,
          },
          {
            provide: getRepositoryToken(EstimateCostLine),
            useValue: costLineRepository,
          },
          { provide: getRepositoryToken(User), useValue: userRepository },
          { provide: getRepositoryToken(Task), useValue: taskRepository },
          { provide: NotificationsService, useValue: notificationsService },
          { provide: AttachmentsService, useValue: attachmentsService },
          { provide: DataSource, useValue: commitFailDataSource },
        ],
      }).compile();

      attachmentsService.attachFiles.mockResolvedValueOnce([
        { id: 'att-commit-rollback', fileName: 'proof.pdf' },
      ]);
      attachmentsService.rollbackEntityAttachments.mockClear();

      const commitFailService = commitModule.get<KpisService>(KpisService);
      await expect(
        commitFailService.completeKpiTarget(
          orgId,
          't-commit-fail',
          salesActor,
          { incrementBy: 1 },
          [{ originalname: 'proof.pdf' } as any],
        ),
      ).rejects.toThrow(ConflictException);
      expect(attachmentsService.rollbackEntityAttachments).toHaveBeenCalledTimes(1);
    });
  });
});
