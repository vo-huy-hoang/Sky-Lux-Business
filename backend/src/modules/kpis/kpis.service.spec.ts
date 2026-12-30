import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { KpisService } from './kpis.service';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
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
import {
  CustomerType,
  KpiCalculationMode,
  KpiCrmFormula,
  KpiMetric,
  KpiMetricCategory,
  KpiPeriodType,
  KpiTargetSource,
  KpiValueFormat,
} from '../../common/enums';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { NotificationsService } from '../notifications/notifications.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { ATTACHMENT_ENTITY_TYPES } from '../attachments/attachments.constants';
import { Task } from '../tasks/entities/task.entity';

describe('KpisService', () => {
  let service: KpisService;
  let targetRepository: any;
  let resultRepository: any;
  let metricDefinitionRepository: any;
  let customerRepository: any;
  let supplierRepository: any;
  let dossierRepository: any;
  let estimateRepository: any;
  let revenueLineRepository: any;
  let costLineRepository: any;
  let userRepository: any;
  let notificationsService: any;
  let attachmentsService: any;
  let taskRepository: any;

  beforeEach(async () => {
    targetRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn((dto) =>
        Promise.resolve({
          id: 'target-saved-1',
          createdAt: new Date('2026-12-01T00:00:00Z'),
          updatedAt: new Date('2026-12-01T00:00:00Z'),
          ...dto,
        }),
      ),
      createQueryBuilder: jest.fn(),
    };

    notificationsService = {
      notify: jest.fn().mockResolvedValue({ id: 'notif-1' }),
    };

    attachmentsService = {
      attachFiles: jest.fn().mockResolvedValue([]),
      findByEntities: jest.fn().mockResolvedValue(new Map()),
      mintSignedDownloadUrl: jest.fn(),
      rollbackEntityAttachments: jest.fn().mockResolvedValue(undefined),
    };

    taskRepository = {
      find: jest.fn().mockResolvedValue([]),
    };

    resultRepository = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn((dto) => Promise.resolve(dto)),
    };

    const defaultMetricRows = [
      {
        id: 'def-rev',
        organizationId: 'org-1',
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
        organizationId: 'org-1',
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
        organizationId: 'org-1',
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
        organizationId: 'org-1',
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
    ];

    metricDefinitionRepository = {
      count: jest.fn().mockResolvedValue(defaultMetricRows.length),
      find: jest.fn().mockResolvedValue(defaultMetricRows),
      findOne: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn((dto) =>
        Array.isArray(dto)
          ? Promise.resolve(
              dto.map((item, idx) => ({ id: `def-new-${idx}`, ...item })),
            )
          : Promise.resolve({ id: 'def-saved-1', ...dto }),
      ),
    };

    dossierRepository = {
      createQueryBuilder: jest.fn(),
    };

    customerRepository = {
      createQueryBuilder: jest.fn(),
    };

    supplierRepository = {
      createQueryBuilder: jest.fn(),
    };

    estimateRepository = {
      createQueryBuilder: jest.fn(),
    };

    revenueLineRepository = {
      createQueryBuilder: jest.fn(),
    };

    costLineRepository = {
      createQueryBuilder: jest.fn(),
    };

    userRepository = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpisService,
        FinancialReadModelService,
        {
          provide: getRepositoryToken(KpiTarget),
          useValue: targetRepository,
        },
        {
          provide: getRepositoryToken(KpiResult),
          useValue: resultRepository,
        },
        {
          provide: getRepositoryToken(KpiMetricDefinition),
          useValue: metricDefinitionRepository,
        },
        {
          provide: getRepositoryToken(Dossier),
          useValue: dossierRepository,
        },
        {
          provide: getRepositoryToken(Customer),
          useValue: customerRepository,
        },
        {
          provide: getRepositoryToken(Supplier),
          useValue: supplierRepository,
        },
        {
          provide: getRepositoryToken(Estimate),
          useValue: estimateRepository,
        },
        {
          provide: getRepositoryToken(EstimateRevenueLine),
          useValue: revenueLineRepository,
        },
        {
          provide: getRepositoryToken(EstimateCostLine),
          useValue: costLineRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: userRepository,
        },
        {
          provide: NotificationsService,
          useValue: notificationsService,
        },
        {
          provide: AttachmentsService,
          useValue: attachmentsService,
        },
        {
          provide: getRepositoryToken(Task),
          useValue: taskRepository,
        },
      ],
    }).compile();

    service = module.get<KpisService>(KpisService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findMyKpi dynamic calculations', () => {
    it('should find targets and map results correctly', async () => {
      const mockTargets = [
        {
          id: 'target-1',
          metricCode: KpiMetric.DOSSIER_COUNT,
          targetValue: 10,
        },
      ];
      targetRepository.find.mockResolvedValue(mockTargets);
      resultRepository.findOne.mockResolvedValue(null);

      const mockQueryBuilder = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(5),
      };
      dossierRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder);

      const result = await service.findMyKpi('org-id', 'user-id', {
        periodType: KpiPeriodType.MONTHLY,
      });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].actualValue).toBe(5);
      expect(result.data[0].achievementRate).toBe(50);
    });

    it('computes REVENUE and PROFIT KPI metrics via FinancialReadModel with UTC+7 bounds', async () => {
      targetRepository.find.mockResolvedValue([
        {
          id: 't-rev',
          metricCode: KpiMetric.REVENUE,
          targetValue: 200_000_000,
        },
        { id: 't-prf', metricCode: KpiMetric.PROFIT, targetValue: 30_000_000 },
      ]);
      resultRepository.findOne.mockResolvedValue(null);

      const estQb = {
        innerJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([{ id: 'est-v2' }]),
      };
      estimateRepository.createQueryBuilder.mockReturnValue(estQb);

      const revQb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({
          revenueGross: '108000000',
          revenueNet: '100000000',
        }),
      };
      revenueLineRepository.createQueryBuilder.mockReturnValue(revQb);

      const costQb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest
          .fn()
          .mockResolvedValue({ costGross: '91400000', costNet: '85000000' }),
      };
      costLineRepository.createQueryBuilder.mockReturnValue(costQb);

      const result = await service.findMyKpi('org-id', 'user-id', {
        periodType: KpiPeriodType.MONTHLY,
        date: '2026-11-01T00:00:00+07:00',
      });

      expect(result.data[0].actualValue).toBe(100_000_000);
      expect(result.data[0].achievementRate).toBe(50);
      expect(result.data[1].actualValue).toBe(15_000_000);
      expect(result.data[1].achievementRate).toBe(50);
      expect(estQb.andWhere).toHaveBeenCalledWith(
        'dossier.status IN (:...countableDossierStatuses)',
        {
          countableDossierStatuses: ['APPROVED', 'COMPLETED', 'LOCKED'],
        },
      );
      expect(estQb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining(
          'estimate.approvedAt BETWEEN :startUtc AND :endUtc',
        ),
        expect.objectContaining({
          startUtc: new Date('2026-10-31T17:00:00.000Z'),
          endUtc: new Date('2026-11-30T16:59:59.999Z'),
        }),
      );
    });
  });

  describe('createKpiTarget & updateKpiTarget ownership and notifications', () => {
    const ceoActor = {
      userId: 'ceo-user-1',
      fullName: 'Nguyễn Viết Trãi',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };

    const salesActor = {
      userId: 'sales-user-1',
      departmentId: 'dept-1',
      fullName: 'Phan Thị Thu',
      roles: ['SALES'],
      permissions: ['kpi.view', 'kpi.manage'],
    };

    const salesTargetUser = {
      id: 'sales-user-1',
      departmentId: 'dept-1',
      roles: [{ code: 'SALES' }],
    };

    it('CEO creating KPI for Sales persists COMPANY_ASSIGNED target and notifies only the target recipient', async () => {
      userRepository.findOne.mockResolvedValue(salesTargetUser);
      targetRepository.findOne.mockResolvedValue(null);

      const response = await service.createKpiTarget('org-1', ceoActor, {
        userId: 'sales-user-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100_000_000,
      });

      expect(response.data.source).toBe(KpiTargetSource.COMPANY_ASSIGNED);
      expect(response.data.createdBy).toBe('ceo-user-1');
      expect(notificationsService.notify).toHaveBeenCalledTimes(1);
      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-1',
          userId: 'sales-user-1',
          type: 'KPI',
          linkUrl: '/kpi',
          metadata: expect.objectContaining({
            metricCode: KpiMetric.REVENUE,
            source: KpiTargetSource.COMPANY_ASSIGNED,
          }),
        }),
      );
    });

    it('CEO updating KPI for Sales notifies the assigned Sales user and tolerates notification failure', async () => {
      targetRepository.findOne
        .mockResolvedValueOnce({
          id: 'target-ceo-1',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.PROFIT,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 12_000_000,
          source: KpiTargetSource.COMPANY_ASSIGNED,
          createdBy: 'ceo-user-1',
        })
        .mockResolvedValueOnce(null);
      userRepository.findOne.mockResolvedValue(salesTargetUser);
      resultRepository.findOne.mockResolvedValue(null);
      notificationsService.notify.mockRejectedValueOnce(new Error('SSE down'));

      const response = await service.updateKpiTarget(
        'org-1',
        'target-ceo-1',
        { targetValue: 15_000_000 },
        ceoActor,
      );

      expect(response.data.targetValue).toBe(15_000_000);
      expect(notificationsService.notify).toHaveBeenCalledTimes(1);
      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'sales-user-1',
          type: 'KPI',
        }),
      );
    });

    it('Sales can create SELF_SET personal KPI alongside an existing COMPANY_ASSIGNED target without notifying self', async () => {
      userRepository.findOne.mockResolvedValue(salesTargetUser);
      targetRepository.findOne.mockResolvedValue(null);

      const response = await service.createKpiTarget('org-1', salesActor, {
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 120_000_000,
      });

      expect(targetRepository.findOne).toHaveBeenCalledWith({
        where: expect.objectContaining({
          organizationId: 'org-1',
          userId: 'sales-user-1',
          source: KpiTargetSource.SELF_SET,
        }),
      });
      expect(response.data.userId).toBe('sales-user-1');
      expect(response.data.source).toBe(KpiTargetSource.SELF_SET);
      expect(notificationsService.notify).not.toHaveBeenCalled();
    });

    it('rejects duplicate SELF_SET target for same Sales user, metric, and period', async () => {
      userRepository.findOne.mockResolvedValue(salesTargetUser);
      targetRepository.findOne.mockResolvedValue({
        id: 'existing-self-1',
        source: KpiTargetSource.SELF_SET,
      });

      await expect(
        service.createKpiTarget('org-1', salesActor, {
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 120_000_000,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('forbids Sales from assigning KPI to another Sales user or setting COMPANY_ASSIGNED source', async () => {
      await expect(
        service.createKpiTarget('org-1', salesActor, {
          userId: 'sales-user-2',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 50_000_000,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.createKpiTarget('org-1', salesActor, {
          userId: 'sales-user-1',
          source: KpiTargetSource.COMPANY_ASSIGNED,
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 50_000_000,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forbids Sales from editing a COMPANY_ASSIGNED target while allowing edits to own unlocked SELF_SET target', async () => {
      targetRepository.findOne.mockResolvedValueOnce({
        id: 'target-ceo-1',
        organizationId: 'org-1',
        userId: 'sales-user-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100_000_000,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        createdBy: 'ceo-user-1',
      });

      await expect(
        service.updateKpiTarget(
          'org-1',
          'target-ceo-1',
          { targetValue: 10_000_000 },
          salesActor,
        ),
      ).rejects.toThrow(ForbiddenException);

      targetRepository.findOne
        .mockResolvedValueOnce({
          id: 'target-self-1',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 120_000_000,
          source: KpiTargetSource.SELF_SET,
          createdBy: 'sales-user-1',
        })
        .mockResolvedValueOnce(null);
      userRepository.findOne.mockResolvedValue(salesTargetUser);
      resultRepository.findOne.mockResolvedValue(null);

      const updated = await service.updateKpiTarget(
        'org-1',
        'target-self-1',
        { targetValue: 135_000_000 },
        salesActor,
      );

      expect(updated.data.targetValue).toBe(135_000_000);
      expect(updated.data.source).toBe(KpiTargetSource.SELF_SET);
      expect(notificationsService.notify).not.toHaveBeenCalled();
    });

    it('forbids team manager from assigning KPI to a Sales user in another department', async () => {
      const teamManager = {
        userId: 'team-lead-1',
        departmentId: 'dept-1',
        roles: ['MANAGER'],
        permissions: ['kpi.view.team', 'kpi.manage'],
      };
      userRepository.findOne.mockResolvedValue({
        id: 'sales-other-dept',
        departmentId: 'dept-2',
        roles: [{ code: 'SALES' }],
      });

      await expect(
        service.createKpiTarget('org-1', teamManager, {
          userId: 'sales-other-dept',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 80_000_000,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forbids team manager without departmentId, and forbids manager updating Sales SELF_SET target', async () => {
      const deptlessManager = {
        userId: 'team-lead-no-dept',
        roles: ['MANAGER'],
        permissions: ['kpi.view.team', 'kpi.manage'],
      };
      userRepository.findOne.mockResolvedValue(salesTargetUser);

      await expect(
        service.createKpiTarget('org-1', deptlessManager, {
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 80_000_000,
        }),
      ).rejects.toThrow(ForbiddenException);

      targetRepository.findOne.mockResolvedValueOnce({
        id: 'target-self-1',
        organizationId: 'org-1',
        userId: 'sales-user-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 120_000_000,
        source: KpiTargetSource.SELF_SET,
        createdBy: 'sales-user-1',
      });

      await expect(
        service.updateKpiTarget(
          'org-1',
          'target-self-1',
          { source: KpiTargetSource.COMPANY_ASSIGNED, targetValue: 90_000_000 },
          ceoActor,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects missing actor userId, manager without userId, locked KPI update, and Sales changing userId/source on update', async () => {
      await expect(
        service.createKpiTarget(
          'org-1',
          { userId: '' },
          {
            metricCode: KpiMetric.REVENUE,
            periodType: KpiPeriodType.MONTHLY,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            targetValue: 10_000_000,
          },
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.createKpiTarget('org-1', ceoActor, {
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 10_000_000,
        }),
      ).rejects.toThrow(BadRequestException);

      const existingSelfTarget = {
        id: 'target-self-1',
        organizationId: 'org-1',
        userId: 'sales-user-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 120_000_000,
        source: KpiTargetSource.SELF_SET,
        createdBy: 'sales-user-1',
      };

      targetRepository.findOne.mockResolvedValueOnce(existingSelfTarget);
      await expect(
        service.updateKpiTarget(
          'org-1',
          'target-self-1',
          { userId: 'sales-user-2' },
          salesActor,
        ),
      ).rejects.toThrow(ForbiddenException);

      targetRepository.findOne.mockResolvedValueOnce(existingSelfTarget);
      await expect(
        service.updateKpiTarget(
          'org-1',
          'target-self-1',
          { source: KpiTargetSource.COMPANY_ASSIGNED },
          salesActor,
        ),
      ).rejects.toThrow(ForbiddenException);

      targetRepository.findOne.mockResolvedValueOnce(existingSelfTarget);
      userRepository.findOne.mockResolvedValue(salesTargetUser);
      resultRepository.findOne.mockResolvedValueOnce({ isLocked: true });
      await expect(
        service.updateKpiTarget(
          'org-1',
          'target-self-1',
          { targetValue: 140_000_000 },
          salesActor,
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('Live KPI parity & locked result immutability across findAllKpis / findSalesKpis / findMyKpi', () => {
    const setupFinancialMocks = (revNet: string, costNet: string) => {
      const estQb = {
        innerJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([{ id: 'est-1' }]),
      };
      estimateRepository.createQueryBuilder.mockReturnValue(estQb);

      const revQb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest
          .fn()
          .mockResolvedValue({ revenueGross: revNet, revenueNet: revNet }),
      };
      revenueLineRepository.createQueryBuilder.mockReturnValue(revQb);

      const costQb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ costGross: costNet, costNet }),
      };
      costLineRepository.createQueryBuilder.mockReturnValue(costQb);
    };

    const makeTargetsQueryBuilder = (targets: any[]) => ({
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([targets, targets.length]),
    });

    it('findAllKpis refreshes missing/stale kpi_results from live FinancialReadModel and returns parity with findMyKpi', async () => {
      const targets = [
        {
          id: 't-rev-ceo',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 100_000_000,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
        {
          id: 't-prf-ceo',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.PROFIT,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 12_000_000,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
      ];

      setupFinancialMocks('3468568', '2783457'); // live revenue=3,468,568; live profit=685,111
      targetRepository.createQueryBuilder.mockReturnValue(
        makeTargetsQueryBuilder(targets),
      );
      resultRepository.find.mockResolvedValue([
        {
          id: 'stale-rev-row',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          actualValue: 0,
          achievementRate: 0,
          isLocked: false,
        },
      ]);

      const ceoView = await service.findAllKpis(
        'org-1',
        {
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
        { userId: 'ceo-user-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
      );

      expect(ceoView.data[0].actualValue).toBe(3_468_568);
      expect(ceoView.data[0].achievementRate).toBe(3.47);
      expect(ceoView.data[1].actualValue).toBe(685_111);
      expect(ceoView.data[1].achievementRate).toBe(5.71);
      expect(resultRepository.save).toHaveBeenCalledTimes(2);

      resultRepository.save.mockClear();
      targetRepository.find.mockResolvedValue(targets);
      resultRepository.find.mockResolvedValue([]);
      resultRepository.findOne.mockResolvedValue(null);
      const salesView = await service.findMyKpi('org-1', 'sales-user-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });

      expect(salesView.data.map((d) => d.actualValue)).toEqual(
        ceoView.data.map((d) => d.actualValue),
      );
      expect(salesView.data.map((d) => d.achievementRate)).toEqual(
        ceoView.data.map((d) => d.achievementRate),
      );

      // Verify findSalesKpis shares identical live evaluation path
      targetRepository.createQueryBuilder.mockReturnValue(
        makeTargetsQueryBuilder(targets),
      );
      resultRepository.find.mockResolvedValue([]);
      resultRepository.findOne.mockResolvedValue(null);
      const salesTabView = await service.findSalesKpis(
        'org-1',
        {
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
        { userId: 'ceo-user-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
      );
      expect(salesTabView.data.map((d) => d.actualValue)).toEqual(
        ceoView.data.map((d) => d.actualValue),
      );
    });

    it('computes distinct achievementRate for COMPANY_ASSIGNED vs SELF_SET without clobbering company rate in DB', async () => {
      const dualTargets = [
        {
          id: 't-rev-company',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 100_000_000,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
        {
          id: 't-rev-self',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 200_000_000,
          source: KpiTargetSource.SELF_SET,
        },
      ];

      setupFinancialMocks('50000000', '40000000');
      targetRepository.find.mockResolvedValue(dualTargets);
      resultRepository.find.mockResolvedValue([]);
      resultRepository.findOne.mockResolvedValue(null);

      const res = await service.findMyKpi('org-1', 'sales-user-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });

      expect(res.data[0].actualValue).toBe(50_000_000);
      expect(res.data[0].achievementRate).toBe(50);
      expect(res.data[1].actualValue).toBe(50_000_000);
      expect(res.data[1].achievementRate).toBe(25);
      // Only saved once using primary (COMPANY_ASSIGNED) rate = 50, NOT overwritten with 25
      expect(resultRepository.save).toHaveBeenCalledTimes(1);
      expect(resultRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          actualValue: 50_000_000,
          achievementRate: 50,
        }),
      );
    });

    it('preserves locked kpi_results snapshot immutability in both findMyKpi and findAllKpis without overwriting', async () => {
      const targets = [
        {
          id: 't-rev-locked',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 100_000_000,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
      ];

      const lockedRow = {
        id: 'locked-result-1',
        organizationId: 'org-1',
        userId: 'sales-user-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        actualValue: 88_000_000,
        achievementRate: 88,
        isLocked: true,
      };

      targetRepository.find.mockResolvedValue(targets);
      resultRepository.find.mockResolvedValue([lockedRow]);
      resultRepository.findOne.mockResolvedValue(lockedRow);
      setupFinancialMocks('99000000', '70000000');

      const myRes = await service.findMyKpi('org-1', 'sales-user-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });
      expect(myRes.data[0].actualValue).toBe(88_000_000);
      expect(myRes.data[0].achievementRate).toBe(88);
      expect(myRes.data[0].isLocked).toBe(true);
      expect(resultRepository.save).not.toHaveBeenCalled();

      targetRepository.createQueryBuilder.mockReturnValue(
        makeTargetsQueryBuilder(targets),
      );
      const allRes = await service.findAllKpis(
        'org-1',
        {
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
        { userId: 'ceo-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
      );
      expect(allRes.data[0].actualValue).toBe(88_000_000);
      expect(allRes.data[0].isLocked).toBe(true);
      expect(resultRepository.save).not.toHaveBeenCalled();
    });

    it('handles achievementRate >= 1000 and targetValue = 0 without overflow or NaN', async () => {
      const targets = [
        {
          id: 't-high-rate',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 1_000_000,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
        {
          id: 't-zero-target',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.PROFIT,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 0,
          source: KpiTargetSource.SELF_SET,
        },
      ];

      setupFinancialMocks('12000000', '2000000'); // revenue=12,000,000 (1200%); profit=10,000,000
      targetRepository.find.mockResolvedValue(targets);
      resultRepository.find.mockResolvedValue([]);

      const res = await service.findMyKpi('org-1', 'sales-user-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });

      expect(res.data[0].achievementRate).toBe(1200);
      expect(res.data[1].achievementRate).toBe(0);
    });

    it('recovers from concurrent 23505 unique violation when persisting kpi_results on read', async () => {
      const targets = [
        {
          id: 't-race',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 100_000_000,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
      ];

      setupFinancialMocks('50000000', '30000000');
      targetRepository.find.mockResolvedValue(targets);
      resultRepository.find.mockResolvedValue([]);
      resultRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'winner-row-1',
          organizationId: 'org-1',
          userId: 'sales-user-1',
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          actualValue: 50_000_000,
          achievementRate: 50,
          isLocked: false,
        });
      resultRepository.save.mockRejectedValueOnce({
        driverError: { code: '23505' },
      });

      const res = await service.findMyKpi('org-1', 'sales-user-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });

      expect(res.data[0].actualValue).toBe(50_000_000);
      expect(res.data[0].achievementRate).toBe(50);
    });

    it('rejects creating a new KPI target into a locked period', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'sales-user-1',
        organizationId: 'org-1',
        departmentId: 'dept-1',
        isActive: true,
        roles: [{ code: 'SALES' }],
      });
      resultRepository.findOne.mockResolvedValueOnce({ isLocked: true });

      await expect(
        service.createKpiTarget(
          'org-1',
          { userId: 'ceo-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
          {
            userId: 'sales-user-1',
            metricCode: KpiMetric.REVENUE,
            periodType: KpiPeriodType.MONTHLY,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            targetValue: 150_000_000,
          },
        ),
      ).rejects.toThrow(ConflictException);
      expect(targetRepository.save).not.toHaveBeenCalled();
    });

    it('fails closed to own userId in findAllKpis when team manager lacks departmentId', async () => {
      const qb = makeTargetsQueryBuilder([]);
      targetRepository.createQueryBuilder.mockReturnValue(qb);

      await service.findAllKpis(
        'org-1',
        {
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
        {
          userId: 'team-lead-no-dept',
          roles: ['TEAM_LEAD'],
          permissions: ['kpi.view.team'],
        },
      );

      expect(qb.andWhere).toHaveBeenCalledWith(
        'target.userId = :accessUserId',
        { accessUserId: 'team-lead-no-dept' },
      );
    });

    it('enforces manager & department scope in findAssignableUsers and restricts OPERATOR without kpi.view.all to department scope', async () => {
      await expect(
        service.findAssignableUsers('org-1', {
          userId: 'sales-1',
          roles: ['SALES'],
          permissions: ['kpi.manage'],
        }),
      ).rejects.toThrow(ForbiddenException);

      const userQb = {
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
      };
      userRepository.createQueryBuilder.mockReturnValue(userQb);

      await service.findAssignableUsers('org-1', {
        userId: 'lead-1',
        departmentId: 'sales-dept-a',
        roles: ['TEAM_LEAD'],
        permissions: ['kpi.view.team', 'kpi.manage'],
      });
      expect(userQb.andWhere).toHaveBeenCalledWith(
        'user.departmentId = :departmentId',
        { departmentId: 'sales-dept-a' },
      );

      userQb.andWhere.mockClear();
      await service.findAssignableUsers('org-1', {
        userId: 'lead-no-dept',
        roles: ['TEAM_LEAD'],
        permissions: ['kpi.view.team', 'kpi.manage'],
      });
      expect(userQb.andWhere).toHaveBeenCalledWith('1 = 0');

      const salesQb = makeTargetsQueryBuilder([]);
      targetRepository.createQueryBuilder.mockReturnValue(salesQb);
      await service.findSalesKpis(
        'org-1',
        {
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
        {
          userId: 'op-1',
          departmentId: 'ops-dept',
          roles: ['OPERATOR'],
          permissions: ['kpi.view', 'kpi.view.team', 'dashboard.operator'],
        },
      );
      expect(salesQb.andWhere).toHaveBeenCalledWith(
        'user.departmentId = :accessDepartmentId',
        { accessDepartmentId: 'ops-dept' },
      );

      const salesAllQb = makeTargetsQueryBuilder([]);
      targetRepository.createQueryBuilder.mockReturnValueOnce(salesAllQb);
      await service.findSalesKpis(
        'org-1',
        {
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
        {
          userId: 'op-1',
          departmentId: 'ops-dept',
          roles: ['OPERATOR'],
          permissions: ['kpi.view', 'kpi.view.team', 'kpi.view.all', 'dashboard.operator'],
        },
      );
      expect(salesAllQb.andWhere).not.toHaveBeenCalledWith(
        'user.departmentId = :accessDepartmentId',
        expect.anything(),
      );
    });

    it('rejects impossible calendar dates such as 2026-02-31 in validatePeriodRange', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'sales-user-1',
        organizationId: 'org-1',
        isActive: true,
        roles: [{ code: 'SALES' }],
      });

      await expect(
        service.createKpiTarget(
          'org-1',
          { userId: 'ceo-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
          {
            userId: 'sales-user-1',
            metricCode: KpiMetric.REVENUE,
            periodType: KpiPeriodType.MONTHLY,
            periodStart: '2026-02-01',
            periodEnd: '2026-02-31',
            targetValue: 100_000_000,
          },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('syncLiveKpisForSalesUser recalculates multiple reference periods (approval date + prior dossier createdAt) without emitting KPI_ACHIEVED notifications', async () => {
      const decTarget = {
        id: 't-achieve-dec',
        organizationId: 'org-1',
        userId: 'sales-user-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 10_000_000,
        source: KpiTargetSource.COMPANY_ASSIGNED,
      };
      const novTarget = {
        id: 't-achieve-nov',
        organizationId: 'org-1',
        userId: 'sales-user-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        targetValue: 10_000_000,
        source: KpiTargetSource.COMPANY_ASSIGNED,
      };

      targetRepository.find.mockResolvedValueOnce([decTarget, novTarget]);
      resultRepository.find.mockResolvedValue([]);
      setupFinancialMocks('12000000', '8000000');

      await service.syncLiveKpisForSalesUser('org-1', 'sales-user-1', [
        new Date('2026-12-08T10:00:00Z'),
        new Date('2026-11-28T10:00:00Z'),
      ]);

      expect(targetRepository.find).toHaveBeenCalledTimes(1);
      expect(resultRepository.save).toHaveBeenCalledTimes(2);
      expect(resultRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          actualValue: 12_000_000,
          achievementRate: 120,
        }),
      );
      expect(resultRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          periodStart: '2026-11-01',
          periodEnd: '2026-11-30',
          actualValue: 12_000_000,
          achievementRate: 120,
        }),
      );
      expect(notificationsService.notify).not.toHaveBeenCalled();
    });
  });

  describe('Dynamic Per-Org KPI Catalog & Non-Overwrite Guard (Direction B - Ticket 01)', () => {
    const ceoActor = {
      userId: 'ceo-1',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };

    const salesActor = {
      userId: 'sales-1',
      roles: ['SALES'],
      permissions: ['kpi.view', 'kpi.manage'],
    };

    it('lazy-seeds 4 default AUTO_CRM definitions when an organization catalog is empty', async () => {
      metricDefinitionRepository.count.mockResolvedValueOnce(0);
      metricDefinitionRepository.find.mockResolvedValueOnce([]);

      const resp = await service.findMetricDefinitions('org-empty', ceoActor);

      expect(metricDefinitionRepository.save).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            organizationId: 'org-empty',
            code: 'REVENUE',
            calculationMode: KpiCalculationMode.AUTO_CRM,
            isSystem: true,
          }),
          expect.objectContaining({ code: 'PROFIT', isSystem: true }),
          expect.objectContaining({ code: 'DOSSIER_COUNT', isSystem: true }),
          expect.objectContaining({ code: 'CLOSE_RATE', isSystem: true }),
        ]),
      );
      expect(resp.data.length).toBeGreaterThanOrEqual(4);
    });

    it('forbids Sales from creating or editing catalog metrics while CEO can create, rename, and deactivate', async () => {
      await expect(
        service.createMetricDefinition('org-1', salesActor, {
          name: 'ĐỐI TÁC TA',
          category: KpiMetricCategory.PARTNER_CUSTOMER,
          unitLabel: 'đối tác',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.MANUAL,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateMetricDefinition('org-1', 'def-rev', salesActor, {
          name: 'Hack',
        }),
      ).rejects.toThrow(ForbiddenException);

      metricDefinitionRepository.findOne.mockResolvedValueOnce(null);
      const created = await service.createMetricDefinition('org-1', ceoActor, {
        name: 'ĐỐI TÁC TA',
        category: KpiMetricCategory.PARTNER_CUSTOMER,
        unitLabel: 'đối tác',
        valueFormat: KpiValueFormat.COUNT,
        calculationMode: KpiCalculationMode.TASK_DRIVEN,
      });

      expect(created.data.code).toBe('DOI_TAC_TA');
      expect(created.data.calculationMode).toBe(KpiCalculationMode.TASK_DRIVEN);
      expect(created.data.sortOrder).toBe(0);
      expect(metricDefinitionRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          order: { sortOrder: 'ASC', createdAt: 'DESC' },
        }),
      );
    });

    it('accepts active custom metric in createKpiTarget, rejects inactive/unknown metrics, and never overwrites MANUAL/TASK_DRIVEN actualValue back to 0', async () => {
      const customTaskDef = {
        id: 'def-ta',
        organizationId: 'org-1',
        code: 'DOI_TAC_TA',
        name: 'ĐỐI TÁC TA',
        category: KpiMetricCategory.PARTNER_CUSTOMER,
        unitLabel: 'đối tác',
        valueFormat: KpiValueFormat.COUNT,
        calculationMode: KpiCalculationMode.TASK_DRIVEN,
        systemFormulaKey: null,
        isSystem: false,
        isActive: true,
        sortOrder: 50,
      };
      const inactiveDef = {
        id: 'def-old',
        organizationId: 'org-1',
        code: 'OLD_METRIC',
        name: 'Chỉ số cũ',
        category: KpiMetricCategory.ACTIVITY,
        unitLabel: 'lần',
        valueFormat: KpiValueFormat.COUNT,
        calculationMode: KpiCalculationMode.MANUAL,
        isSystem: false,
        isActive: false,
        sortOrder: 90,
      };

      metricDefinitionRepository.find.mockResolvedValue([
        customTaskDef,
        inactiveDef,
      ]);

      userRepository.findOne.mockResolvedValue({
        id: 'sales-1',
        organizationId: 'org-1',
        roles: [{ code: 'SALES' }],
      });
      targetRepository.findOne.mockResolvedValue(null);

      const createdTarget = await service.createKpiTarget('org-1', ceoActor, {
        userId: 'sales-1',
        metricCode: 'DOI_TAC_TA',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 10,
      });
      expect(createdTarget.data.metricCode).toBe('DOI_TAC_TA');
      expect(createdTarget.data.metricMeta?.unitLabel).toBe('đối tác');

      await expect(
        service.createKpiTarget('org-1', ceoActor, {
          userId: 'sales-1',
          metricCode: 'OLD_METRIC',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 5,
        }),
      ).rejects.toThrow(BadRequestException);

      // Historical / active non-AUTO_CRM target must retain persisted actualValue = 7 on read
      targetRepository.find.mockResolvedValueOnce([
        {
          id: 't-ta-1',
          organizationId: 'org-1',
          userId: 'sales-1',
          metricCode: 'DOI_TAC_TA',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 10,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
        {
          id: 't-old-hist',
          organizationId: 'org-1',
          userId: 'sales-1',
          metricCode: 'OLD_METRIC',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 5,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
      ]);
      resultRepository.find.mockResolvedValueOnce([
        {
          id: 'res-ta-1',
          organizationId: 'org-1',
          userId: 'sales-1',
          metricCode: 'DOI_TAC_TA',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          actualValue: 7,
          achievementRate: 70,
          isLocked: false,
        },
      ]);

      const myKpis = await service.findMyKpi('org-1', 'sales-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });

      expect(resultRepository.save).not.toHaveBeenCalled();
      expect(myKpis.data[0].actualValue).toBe(7);
      expect(myKpis.data[0].achievementRate).toBe(70);
      expect(myKpis.data[0].target.metricMeta).toEqual(
        expect.objectContaining({ name: 'ĐỐI TÁC TA', unitLabel: 'đối tác' }),
      );
      expect(myKpis.data[1].target.metricMeta).toEqual(
        expect.objectContaining({ name: 'Chỉ số cũ', isActive: false }),
      );

      // Allows updating targetValue on a historical target even after its metric was deactivated,
      // while still protecting isSystem systemFormulaKey and restricting catalog edits to global managers.
      const teamLead = {
        userId: 'lead-1',
        departmentId: 'dept-1',
        roles: ['MANAGER'],
        permissions: ['kpi.view.team', 'kpi.manage'],
      };
      await expect(
        service.createMetricDefinition('org-1', teamLead, {
          name: 'Team Own Metric',
          category: KpiMetricCategory.ACTIVITY,
          unitLabel: 'lần',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.MANUAL,
        }),
      ).rejects.toThrow(ForbiddenException);

      metricDefinitionRepository.findOne.mockResolvedValueOnce({
        id: 'def-rev',
        organizationId: 'org-1',
        code: 'REVENUE',
        name: 'Doanh thu',
        category: KpiMetricCategory.FINANCIAL,
        unitLabel: 'đ',
        valueFormat: KpiValueFormat.CURRENCY,
        calculationMode: KpiCalculationMode.AUTO_CRM,
        systemFormulaKey: KpiMetric.REVENUE,
        isSystem: true,
        isActive: true,
        sortOrder: 10,
      });
      const updatedSys = await service.updateMetricDefinition(
        'org-1',
        'def-rev',
        ceoActor,
        { calculationMode: KpiCalculationMode.MANUAL },
      );
      expect(updatedSys.data.systemFormulaKey).toBe(KpiMetric.REVENUE);

      targetRepository.findOne
        .mockResolvedValueOnce({
          id: 't-old-hist',
          organizationId: 'org-1',
          userId: 'sales-1',
          metricCode: 'OLD_METRIC',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 5,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        })
        .mockResolvedValueOnce(null);
      resultRepository.findOne.mockResolvedValueOnce(null);
      const updatedHist = await service.updateKpiTarget(
        'org-1',
        't-old-hist',
        { metricCode: 'OLD_METRIC', targetValue: 8 },
        ceoActor,
      );
      expect(updatedHist.data.targetValue).toBe(8);
    });
  });

  describe('Target-Bound Results & Scoped CRM Filtering (Direction B - Ticket 02)', () => {
    const ceoActor = {
      userId: 'ceo-1',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };

    it('persists scopeFilters and scopeKey on metric definitions and distinct targets of the same metricCode', async () => {
      metricDefinitionRepository.findOne.mockResolvedValueOnce(null);
      const createdDef = await service.createMetricDefinition(
        'org-1',
        ceoActor,
        {
          name: 'Khách hàng Doanh nghiệp mới',
          category: KpiMetricCategory.PARTNER_CUSTOMER,
          unitLabel: 'khách',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.AUTO_CRM,
          systemFormulaKey: KpiCrmFormula.CUSTOMER_COUNT,
          scopeFilters: {
            customerTypes: [CustomerType.ORGANIZATION, CustomerType.COMPANY],
          },
        },
      );

      expect(createdDef.data.systemFormulaKey).toBe(
        KpiCrmFormula.CUSTOMER_COUNT,
      );
      expect(createdDef.data.scopeFilters).toEqual({
        customerTypes: [CustomerType.COMPANY, CustomerType.ORGANIZATION],
      });

      userRepository.findOne.mockResolvedValue({
        id: 'sales-1',
        organizationId: 'org-1',
        roles: [{ code: 'SALES' }],
      });
      targetRepository.findOne.mockResolvedValue(null);

      const revCorp = await service.createKpiTarget('org-1', ceoActor, {
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 300_000_000,
        scopeFilters: { customerTypes: [CustomerType.COMPANY] },
      });

      const revInd = await service.createKpiTarget('org-1', ceoActor, {
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100_000_000,
        scopeFilters: { customerTypes: [CustomerType.INDIVIDUAL] },
      });

      expect(revCorp.data.scopeKey).toBeTruthy();
      expect(revInd.data.scopeKey).toBeTruthy();
      expect(revCorp.data.scopeKey).not.toBe(revInd.data.scopeKey);

      const unscoped = await service.createKpiTarget('org-1', ceoActor, {
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 500_000_000,
      });
      expect(unscoped.data.scopeKey).toBe('');
      expect(targetRepository.findOne).toHaveBeenLastCalledWith({
        where: expect.objectContaining({ scopeKey: '' }),
      });
    });

    it('calculates independent scoped REVENUE actuals for corporate vs individual targets without colliding in kpi_results', async () => {
      const revCorpTarget = {
        id: 'target-rev-corp',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100_000_000,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        scopeFilters: { customerTypes: [CustomerType.COMPANY] },
        scopeKey: 'corp-hash',
      };
      const revIndTarget = {
        id: 'target-rev-ind',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 50_000_000,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        scopeFilters: { customerTypes: [CustomerType.INDIVIDUAL] },
        scopeKey: 'ind-hash',
      };

      targetRepository.find.mockResolvedValueOnce([
        revCorpTarget,
        revIndTarget,
      ]);
      resultRepository.find.mockResolvedValueOnce([]);

      // Estimate ID query builder called twice with different segment joins
      const corpEstQb = {
        innerJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([{ id: 'est-corp-1' }]),
      };
      const indEstQb = {
        innerJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([{ id: 'est-ind-1' }]),
      };
      estimateRepository.createQueryBuilder
        .mockReturnValueOnce(corpEstQb)
        .mockReturnValueOnce(indEstQb);

      revenueLineRepository.createQueryBuilder
        .mockReturnValueOnce({
          select: jest.fn().mockReturnThis(),
          addSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getRawOne: jest.fn().mockResolvedValue({ revenueNet: '80000000' }),
        })
        .mockReturnValueOnce({
          select: jest.fn().mockReturnThis(),
          addSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getRawOne: jest.fn().mockResolvedValue({ revenueNet: '25000000' }),
        });

      costLineRepository.createQueryBuilder.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ costNet: '0' }),
      });

      const res = await service.findMyKpi('org-1', 'sales-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });

      expect(res.data[0].actualValue).toBe(80_000_000);
      expect(res.data[0].achievementRate).toBe(80);
      expect(res.data[1].actualValue).toBe(25_000_000);
      expect(res.data[1].achievementRate).toBe(50);
      expect(resultRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          targetId: 'target-rev-corp',
          actualValue: 80_000_000,
        }),
      );
      expect(resultRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          targetId: 'target-rev-ind',
          actualValue: 25_000_000,
        }),
      );
    });

    it('evaluates CUSTOMER_COUNT and SUPPLIER_COUNT AUTO_CRM formulas with scopeFilters', async () => {
      metricDefinitionRepository.find.mockResolvedValue([
        {
          id: 'def-cust',
          organizationId: 'org-1',
          code: 'NEW_CORP_CUSTOMER',
          name: 'Khách DN mới',
          category: KpiMetricCategory.PARTNER_CUSTOMER,
          unitLabel: 'khách',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.AUTO_CRM,
          systemFormulaKey: KpiCrmFormula.CUSTOMER_COUNT,
          scopeFilters: { customerTypes: [CustomerType.COMPANY] },
          isSystem: false,
          isActive: true,
          sortOrder: 50,
        },
        {
          id: 'def-sup',
          organizationId: 'org-1',
          code: 'NEW_TA_SUPPLIER',
          name: 'Đối tác TA mới',
          category: KpiMetricCategory.PARTNER_CUSTOMER,
          unitLabel: 'đối tác',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.AUTO_CRM,
          systemFormulaKey: KpiCrmFormula.SUPPLIER_COUNT,
          scopeFilters: {
            supplierTypeIds: ['11111111-1111-4111-8111-111111111111'],
          },
          isSystem: false,
          isActive: true,
          sortOrder: 60,
        },
      ]);

      targetRepository.find.mockResolvedValueOnce([
        {
          id: 't-cust-1',
          organizationId: 'org-1',
          userId: 'sales-1',
          metricCode: 'NEW_CORP_CUSTOMER',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 10,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
        {
          id: 't-sup-1',
          organizationId: 'org-1',
          userId: 'sales-1',
          metricCode: 'NEW_TA_SUPPLIER',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 5,
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
      ]);
      resultRepository.find.mockResolvedValueOnce([]);

      customerRepository.createQueryBuilder.mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(4),
      });
      const supQb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(3),
      };
      supplierRepository.createQueryBuilder.mockReturnValue(supQb);

      const res = await service.findMyKpi('org-1', 'sales-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });

      expect(res.data[0].actualValue).toBe(4);
      expect(res.data[0].achievementRate).toBe(40);
      expect(res.data[1].actualValue).toBe(3);
      expect(res.data[1].achievementRate).toBe(60);
      expect(supQb.andWhere).toHaveBeenCalledWith(
        'supplier.assignedSalesId = :userId',
        { userId: 'sales-1' },
      );
    });

    it('allows creating an individual scoped target when another segment target of the same metric is locked', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 'sales-1',
        organizationId: 'org-1',
        isActive: true,
        roles: [{ code: 'SALES' }],
      });
      metricDefinitionRepository.findOne.mockResolvedValue({
        id: 'def-rev',
        organizationId: 'org-1',
        code: KpiMetric.REVENUE,
        name: 'Doanh thu',
        category: KpiMetricCategory.FINANCIAL,
        unitLabel: 'VNĐ',
        valueFormat: KpiValueFormat.CURRENCY,
        calculationMode: KpiCalculationMode.AUTO_CRM,
        systemFormulaKey: KpiCrmFormula.REVENUE,
        isSystem: true,
        isActive: true,
        sortOrder: 10,
      });
      // No target exists yet for the INDIVIDUAL scopeKey (even if COMPANY scopeKey has a locked result)
      targetRepository.find.mockResolvedValueOnce([]);
      targetRepository.findOne.mockResolvedValueOnce(null);

      const created = await service.createKpiTarget('org-1', ceoActor, {
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 50_000_000,
        scopeFilters: { customerTypes: [CustomerType.INDIVIDUAL] },
      });

      expect(created.data.scopeKey).toBeTruthy();
      expect(resultRepository.findOne).not.toHaveBeenCalled();
    });
  });

  describe('Ticket 03 & 04: Evidence Drill-Down Drawer & Manager Manual Input / Period Lock', () => {
    const ceoActor = {
      userId: 'ceo-1',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };
    const dept1ManagerActor = {
      userId: 'mgr-1',
      departmentId: 'dept-1',
      roles: ['DEPARTMENT_MANAGER'],
      permissions: ['kpi.view', 'kpi.view.team', 'kpi.manage'],
    };
    const sales1Actor = {
      userId: 'sales-1',
      departmentId: 'dept-1',
      roles: ['SALES'],
      permissions: ['kpi.view'],
    };

    it('enforces ownership and department read isolation in getTargetEvidence', async () => {
      targetRepository.findOne.mockResolvedValue({
        id: 't-other-dept',
        organizationId: 'org-1',
        userId: 'sales-2',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 100_000_000,
        user: {
          id: 'sales-2',
          fullName: 'Sales Dept 2',
          departmentId: 'dept-2',
        },
      });

      await expect(
        service.getTargetEvidence('org-1', 't-other-dept', sales1Actor, {}),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.getTargetEvidence(
          'org-1',
          't-other-dept',
          dept1ManagerActor,
          {},
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('returns paginated scoped ESTIMATE_DOSSIERS items with exact revenueNet matching live REVENUE actual', async () => {
      const corpRevenueTarget = {
        id: 't-rev-corp',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: KpiMetric.REVENUE,
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 200_000_000,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        scopeFilters: { customerTypes: [CustomerType.COMPANY] },
        scopeKey: 'corp-hash',
        user: {
          id: 'sales-1',
          fullName: 'Phan Thị Thu',
          departmentId: 'dept-1',
        },
      };
      targetRepository.findOne.mockResolvedValue(corpRevenueTarget);
      resultRepository.findOne.mockResolvedValue(null);

      const idQb = {
        innerJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([{ id: 'est-1' }]),
      };
      const pageQb = {
        innerJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([
          [
            {
              id: 'est-1',
              approvedAt: new Date('2026-12-05T10:00:00Z'),
              dossier: {
                id: 'dos-1',
                code: 'HS-2026-001',
                name: 'Đoàn FPT Japan',
                customerName: 'FPT Software',
                businessLineName: 'Tour Doanh nghiệp',
                marketTypeName: 'Nhật Bản',
                status: 'APPROVED',
                createdAt: new Date('2026-12-02T08:00:00Z'),
                customer: {
                  customerType: CustomerType.COMPANY,
                  displayName: 'Công ty TNHH FPT Software',
                },
              },
            },
          ],
          1,
        ]),
      };
      estimateRepository.createQueryBuilder
        .mockReturnValueOnce(idQb)
        .mockReturnValueOnce(pageQb);

      revenueLineRepository.createQueryBuilder.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({
          revenueGross: '120000000',
          revenueNet: '120000000',
        }),
        getRawMany: jest.fn().mockResolvedValue([
          {
            estimateId: 'est-1',
            revenueGross: '120000000',
            revenueNet: '120000000',
          },
        ]),
      });
      costLineRepository.createQueryBuilder.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({
          costGross: '90000000',
          costNet: '90000000',
        }),
        getRawMany: jest.fn().mockResolvedValue([
          {
            estimateId: 'est-1',
            costGross: '90000000',
            costNet: '90000000',
          },
        ]),
      });

      const res = await service.getTargetEvidence(
        'org-1',
        't-rev-corp',
        sales1Actor,
        { page: 1, pageSize: 20 },
      );

      expect(res.data.evidenceType).toBe('ESTIMATE_DOSSIERS');
      expect(res.data.summary.totalCount).toBe(1);
      expect(res.data.summary.totalValue).toBe(120_000_000);
      expect(res.data.items).toEqual([
        expect.objectContaining({
          kind: 'DOSSIER',
          id: 'dos-1',
          code: 'HS-2026-001',
          customerType: CustomerType.COMPANY,
          contributedValue: 120_000_000,
          revenueNet: 120_000_000,
          profit: 30_000_000,
        }),
      ]);
      expect(res.meta).toEqual({
        page: 1,
        pageSize: 20,
        total: 1,
        totalPages: 1,
      });
    });

    it('returns CUSTOMER_COUNT and SUPPLIER_COUNT scoped evidence items', async () => {
      metricDefinitionRepository.find.mockResolvedValue([
        {
          id: 'def-cust',
          organizationId: 'org-1',
          code: 'NEW_CORP_CUSTOMER',
          name: 'Khách DN mới',
          category: KpiMetricCategory.PARTNER_CUSTOMER,
          unitLabel: 'khách',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.AUTO_CRM,
          systemFormulaKey: KpiCrmFormula.CUSTOMER_COUNT,
          scopeFilters: { customerTypes: [CustomerType.COMPANY] },
          isSystem: false,
          isActive: true,
          sortOrder: 50,
        },
        {
          id: 'def-sup',
          organizationId: 'org-1',
          code: 'NEW_TA_SUPPLIER',
          name: 'Đối tác TA',
          category: KpiMetricCategory.PARTNER_CUSTOMER,
          unitLabel: 'đối tác',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.AUTO_CRM,
          systemFormulaKey: KpiCrmFormula.SUPPLIER_COUNT,
          scopeFilters: {
            supplierTypeIds: ['11111111-1111-4111-8111-111111111111'],
          },
          isSystem: false,
          isActive: true,
          sortOrder: 60,
        },
      ]);

      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-cust',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: 'NEW_CORP_CUSTOMER',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 5,
        user: { id: 'sales-1', departmentId: 'dept-1' },
      });
      resultRepository.findOne.mockResolvedValue(null);
      customerRepository.createQueryBuilder.mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([
          [
            {
              id: 'cust-1',
              code: 'KH-001',
              displayName: 'Viettel Enterprise',
              customerType: CustomerType.COMPANY,
              phone: '0901234567',
              status: 'ACTIVE',
              createdAt: new Date('2026-12-04T09:00:00Z'),
            },
          ],
          1,
        ]),
      });

      const custRes = await service.getTargetEvidence(
        'org-1',
        't-cust',
        sales1Actor,
        {},
      );
      expect(custRes.data.evidenceType).toBe('CUSTOMERS');
      expect(custRes.data.items[0]).toEqual(
        expect.objectContaining({
          kind: 'CUSTOMER',
          id: 'cust-1',
          code: 'KH-001',
          customerType: CustomerType.COMPANY,
        }),
      );

      targetRepository.findOne.mockResolvedValueOnce({
        id: 't-sup',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: 'NEW_TA_SUPPLIER',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 3,
        user: { id: 'sales-1', departmentId: 'dept-1' },
      });
      const supEvidenceQb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([
          [
            {
              id: 'sup-1',
              code: 'NCC-TA01',
              name: 'JTB Japan Partner',
              supplierType: { name: 'Đối tác TA' },
              status: 'ACTIVE',
              createdAt: new Date('2026-12-03T08:00:00Z'),
            },
          ],
          1,
        ]),
      };
      supplierRepository.createQueryBuilder.mockReturnValue(supEvidenceQb);

      const supRes = await service.getTargetEvidence(
        'org-1',
        't-sup',
        sales1Actor,
        {},
      );
      expect(supEvidenceQb.andWhere).toHaveBeenCalledWith(
        'supplier.assignedSalesId = :userId',
        { userId: 'sales-1' },
      );
      expect(supRes.data.evidenceType).toBe('SUPPLIERS');
      expect(supRes.data.items[0]).toEqual(
        expect.objectContaining({
          kind: 'SUPPLIER',
          id: 'sup-1',
          supplierTypeName: 'Đối tác TA',
        }),
      );
    });

    it('records manual actual (+incrementBy and direct actualValue), locks/unlocks period, and enforces ConflictException when locked', async () => {
      metricDefinitionRepository.find.mockResolvedValue([
        {
          id: 'def-idea',
          organizationId: 'org-1',
          code: 'DONG_GOP_Y_TUONG',
          name: 'ĐÓNG GÓP Ý TƯỞNG',
          category: KpiMetricCategory.ACTIVITY,
          unitLabel: 'ý tưởng',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.MANUAL,
          isSystem: false,
          isActive: true,
          sortOrder: 80,
        },
        {
          id: 'def-rev',
          organizationId: 'org-1',
          code: KpiMetric.REVENUE,
          name: 'DOANH THU',
          category: KpiMetricCategory.FINANCIAL,
          unitLabel: 'đ',
          valueFormat: KpiValueFormat.CURRENCY,
          calculationMode: KpiCalculationMode.AUTO_CRM,
          systemFormulaKey: KpiCrmFormula.REVENUE,
          isSystem: true,
          isActive: true,
          sortOrder: 10,
        },
      ]);

      const manualTarget = {
        id: 't-manual-1',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: 'DONG_GOP_Y_TUONG',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 4,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        user: { id: 'sales-1', departmentId: 'dept-1' },
      };

      // 1) Reject manual update on AUTO_CRM metric
      targetRepository.findOne.mockResolvedValueOnce({
        ...manualTarget,
        id: 't-rev-1',
        metricCode: KpiMetric.REVENUE,
      });
      await expect(
        service.recordManualActual('org-1', 't-rev-1', ceoActor, {
          actualValue: 999,
        }),
      ).rejects.toThrow(BadRequestException);

      // 2) Quick +1 on MANUAL metric when no result row exists yet
      targetRepository.findOne.mockResolvedValueOnce(manualTarget);
      resultRepository.findOne.mockResolvedValueOnce(null);
      const incremented = await service.recordManualActual(
        'org-1',
        't-manual-1',
        dept1ManagerActor,
        { incrementBy: 1 },
      );
      expect(incremented.data.actualValue).toBe(1);
      expect(incremented.data.achievementRate).toBe(25);
      expect(incremented.data.isLocked).toBe(false);

      // 3) Direct set actualValue on existing unlocked result
      const existingRow = {
        id: 'res-m-1',
        organizationId: 'org-1',
        targetId: 't-manual-1',
        userId: 'sales-1',
        metricCode: 'DONG_GOP_Y_TUONG',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        actualValue: 1,
        achievementRate: 25,
        isLocked: false,
      };
      targetRepository.findOne.mockResolvedValueOnce(manualTarget);
      resultRepository.findOne.mockResolvedValueOnce(existingRow);
      const updatedDirect = await service.recordManualActual(
        'org-1',
        't-manual-1',
        ceoActor,
        { actualValue: 3 },
      );
      expect(updatedDirect.data.actualValue).toBe(3);
      expect(updatedDirect.data.achievementRate).toBe(75);
      expect(notificationsService.notify).toHaveBeenCalledTimes(2);
      expect(notificationsService.notify).toHaveBeenLastCalledWith(
        expect.objectContaining({
          organizationId: 'org-1',
          userId: 'sales-1',
          type: 'KPI',
          linkUrl: '/kpi',
          metadata: expect.objectContaining({
            targetId: 't-manual-1',
            actualValue: 3,
            achievementRate: 75,
            action: 'MANUAL_ACTUAL_UPDATED',
          }),
        }),
      );

      // 4) Lock KPI period
      targetRepository.findOne.mockResolvedValueOnce(manualTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        ...existingRow,
        actualValue: 3,
        achievementRate: 75,
        isLocked: false,
      });
      const lockedRes = await service.toggleResultLock(
        'org-1',
        't-manual-1',
        ceoActor,
        true,
      );
      expect(lockedRes.data.isLocked).toBe(true);

      // 5) Subsequent manual actual mutation fails with ConflictException
      targetRepository.findOne.mockResolvedValueOnce(manualTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        ...existingRow,
        actualValue: 3,
        achievementRate: 75,
        isLocked: true,
      });
      await expect(
        service.recordManualActual('org-1', 't-manual-1', ceoActor, {
          incrementBy: 1,
        }),
      ).rejects.toThrow(ConflictException);

      // 6) Department isolation check on toggleResultLock
      targetRepository.findOne.mockResolvedValueOnce({
        ...manualTarget,
        userId: 'sales-2',
        user: { id: 'sales-2', departmentId: 'dept-2' },
      });
      await expect(
        service.toggleResultLock(
          'org-1',
          't-manual-1',
          dept1ManagerActor,
          true,
        ),
      ).rejects.toThrow(ForbiddenException);

      // 7) Reject ambiguous payload containing both actualValue and incrementBy
      await expect(
        service.recordManualActual('org-1', 't-manual-1', ceoActor, {
          actualValue: 5,
          incrementBy: 1,
        }),
      ).rejects.toThrow(BadRequestException);

      // 8) Keep COMPANY_ASSIGNED vs SELF_SET MANUAL targets isolated in findMyKpi
      targetRepository.find.mockResolvedValueOnce([
        {
          ...manualTarget,
          id: 't-manual-company',
          source: KpiTargetSource.COMPANY_ASSIGNED,
        },
        {
          ...manualTarget,
          id: 't-manual-self',
          source: KpiTargetSource.SELF_SET,
          targetValue: 2,
        },
      ]);
      resultRepository.find.mockResolvedValueOnce([
        {
          ...existingRow,
          targetId: 't-manual-company',
          actualValue: 3,
          achievementRate: 75,
          isLocked: true,
        },
        {
          ...existingRow,
          id: 'res-m-2',
          targetId: 't-manual-self',
          actualValue: 1,
          achievementRate: 50,
          isLocked: false,
        },
      ]);

      const isolatedRes = await service.findMyKpi('org-1', 'sales-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });
      expect(isolatedRes.data[0].actualValue).toBe(3);
      expect(isolatedRes.data[0].isLocked).toBe(true);
      expect(isolatedRes.data[1].actualValue).toBe(1);
      expect(isolatedRes.data[1].isLocked).toBe(false);
    });
  });

  describe('Ticket 05: One-Click Hoàn tất & CEO Notification on TASK_DRIVEN KPIs', () => {
    const ceoActor = {
      userId: 'ceo-1',
      fullName: 'Nguyễn Viết Trãi',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };
    const sales1Actor = {
      userId: 'sales-1',
      fullName: 'Phan Thị Thu',
      departmentId: 'dept-1',
      roles: ['SALES'],
      permissions: ['kpi.view'],
    };
    const sales2Actor = {
      userId: 'sales-2',
      fullName: 'Nguyễn Văn B',
      departmentId: 'dept-1',
      roles: ['SALES'],
      permissions: ['kpi.view'],
    };

    const taskDrivenMetricDef = {
      id: 'def-event',
      organizationId: 'org-1',
      code: 'KET_NOI_SU_KIEN',
      name: 'KẾT NỐI SỰ KIỆN',
      category: KpiMetricCategory.ACTIVITY,
      unitLabel: 'sự kiện',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.TASK_DRIVEN,
      isSystem: false,
      isActive: true,
      sortOrder: 70,
    };

    const manualMetricDef = {
      id: 'def-manual',
      organizationId: 'org-1',
      code: 'Y_TUONG_MOI',
      name: 'Ý TƯỞNG MỚI',
      category: KpiMetricCategory.ACTIVITY,
      unitLabel: 'ý tưởng',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.MANUAL,
      isSystem: false,
      isActive: true,
      sortOrder: 75,
    };

    it('increments TASK_DRIVEN progress, appends completion log, and notifies createdBy CEO/Manager with note and linkUrl /kpi', async () => {
      metricDefinitionRepository.find.mockResolvedValue([
        taskDrivenMetricDef,
        manualMetricDef,
      ]);

      const taskTarget = {
        id: 't-event-1',
        organizationId: 'org-1',
        userId: 'sales-1',
        createdBy: 'ceo-1',
        metricCode: 'KET_NOI_SU_KIEN',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 2,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        user: {
          id: 'sales-1',
          fullName: 'Phan Thị Thu',
          departmentId: 'dept-1',
        },
      };

      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      resultRepository.findOne.mockResolvedValueOnce(null);

      const completed = await service.completeKpiTarget(
        'org-1',
        't-event-1',
        sales1Actor,
        { note: 'Đã kết nối đối tác tại hội chợ ITB Asia' },
      );

      expect(completed.data.actualValue).toBe(1);
      expect(completed.data.achievementRate).toBe(50);
      expect(completed.data.isLocked).toBe(false);
      expect(resultRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          targetId: 't-event-1',
          actualValue: 1,
          achievementRate: 50,
          completionLogs: [
            expect.objectContaining({
              incrementBy: 1,
              note: 'Đã kết nối đối tác tại hội chợ ITB Asia',
              source: 'ONE_CLICK',
              actorId: 'sales-1',
            }),
          ],
        }),
      );
      expect(notificationsService.notify).toHaveBeenCalledTimes(1);
      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-1',
          userId: 'ceo-1',
          type: 'KPI',
          linkUrl: '/kpi',
          content: expect.stringContaining(
            'Đã kết nối đối tác tại hội chợ ITB Asia',
          ),
          metadata: expect.objectContaining({
            targetId: 't-event-1',
            action: 'COMPLETED',
            actualValue: 1,
          }),
        }),
      );

      // Returns recorded ONE_CLICK logs cleanly in TASK_DRIVEN evidence drawer
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        targetId: 't-event-1',
        actualValue: 1,
        isLocked: false,
        completionLogs: [
          {
            id: 'log-1',
            completedAt: '2026-12-10T09:00:00Z',
            incrementBy: 1,
            note: 'Đã kết nối đối tác tại hội chợ ITB Asia',
            source: 'ONE_CLICK',
            actorId: 'sales-1',
            actorName: 'Phan Thị Thu',
          },
        ],
      });
      const evidenceRes = await service.getTargetEvidence(
        'org-1',
        't-event-1',
        ceoActor,
        {},
      );
      expect(evidenceRes.data.evidenceType).toBe('TASK_DRIVEN');
      expect(evidenceRes.data.items).toEqual([
        expect.objectContaining({
          kind: 'COMPLETION',
          note: 'Đã kết nối đối tác tại hội chợ ITB Asia',
          source: 'ONE_CLICK',
        }),
      ]);
    });

    it('falls back to org CEO_ADMIN when createdBy is absent/self-set, and rejects unauthorized, wrong-mode, or locked targets', async () => {
      metricDefinitionRepository.find.mockResolvedValue([
        taskDrivenMetricDef,
        manualMetricDef,
      ]);

      const selfTaskTarget = {
        id: 't-event-self',
        organizationId: 'org-1',
        userId: 'sales-1',
        createdBy: 'sales-1',
        metricCode: 'KET_NOI_SU_KIEN',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 1,
        source: KpiTargetSource.SELF_SET,
        user: {
          id: 'sales-1',
          fullName: 'Phan Thị Thu',
          departmentId: 'dept-1',
        },
      };

      // 1) Wrong assignee blocked
      targetRepository.findOne.mockResolvedValueOnce(selfTaskTarget);
      await expect(
        service.completeKpiTarget('org-1', 't-event-self', sales2Actor, {}),
      ).rejects.toThrow(ForbiddenException);

      // 2) Wrong calculationMode (MANUAL) blocked
      targetRepository.findOne.mockResolvedValueOnce({
        ...selfTaskTarget,
        id: 't-manual-bad',
        metricCode: 'Y_TUONG_MOI',
      });
      await expect(
        service.completeKpiTarget('org-1', 't-manual-bad', sales1Actor, {}),
      ).rejects.toThrow(BadRequestException);

      // 3) Locked target blocked
      targetRepository.findOne.mockResolvedValueOnce(selfTaskTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        targetId: 't-event-self',
        actualValue: 1,
        isLocked: true,
      });
      await expect(
        service.completeKpiTarget('org-1', 't-event-self', sales1Actor, {}),
      ).rejects.toThrow(ConflictException);

      // 4) Fallback CEO notification when createdBy === assignee
      targetRepository.findOne.mockResolvedValueOnce(selfTaskTarget);
      resultRepository.findOne.mockResolvedValueOnce(null);
      userRepository.createQueryBuilder.mockReturnValue({
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([{ id: 'ceo-fallback-1' }]),
      });

      const selfDone = await service.completeKpiTarget(
        'org-1',
        't-event-self',
        sales1Actor,
        {},
      );
      expect(selfDone.data.actualValue).toBe(1);
      expect(selfDone.data.achievementRate).toBe(100);
      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'ceo-fallback-1',
          type: 'KPI',
          linkUrl: '/kpi',
        }),
      );
    });

    it('records TASK-linked completion logs with deduplication by taskId (Ticket 06 seam)', async () => {
      metricDefinitionRepository.find.mockResolvedValue([taskDrivenMetricDef]);
      const taskTarget = {
        id: 't-event-1',
        organizationId: 'org-1',
        userId: 'sales-1',
        createdBy: 'ceo-1',
        metricCode: 'KET_NOI_SU_KIEN',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 3,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        user: {
          id: 'sales-1',
          fullName: 'Phan Thị Thu',
          departmentId: 'dept-1',
        },
      };

      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      resultRepository.findOne.mockResolvedValueOnce(null);

      const firstSync = await service.recordTaskLinkedCompletion(
        'org-1',
        't-event-1',
        sales1Actor,
        { taskId: 'task-1', taskTitle: 'Kết nối JTB', note: 'Xong buổi gặp' },
      );
      expect(firstSync?.data.actualValue).toBe(1);
      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'ceo-1',
          type: 'KPI',
          content: expect.stringContaining('Kết nối JTB'),
        }),
      );

      // Re-completing same taskId must deduplicate cleanly
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        targetId: 't-event-1',
        actualValue: 1,
        achievementRate: 33.33,
        isLocked: false,
        completionLogs: [
          {
            id: 'log-1',
            completedAt: '2026-12-10T09:00:00Z',
            incrementBy: 1,
            source: 'TASK',
            taskId: 'task-1',
            taskTitle: 'Kết nối JTB',
          },
        ],
      });
      const dupSync = await service.recordTaskLinkedCompletion(
        'org-1',
        't-event-1',
        sales1Actor,
        { taskId: 'task-1', taskTitle: 'Kết nối JTB' },
      );
      expect(dupSync?.meta).toEqual({ deduplicated: true });
      expect(dupSync?.data.actualValue).toBe(1);

      // Colleague Sales user must NOT be able to credit another employee's KpiTarget via recordTaskLinkedCompletion
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      await expect(
        service.recordTaskLinkedCompletion(
          'org-1',
          't-event-1',
          {
            userId: 'sales-colleague-2',
            departmentId: 'dept-1',
            roles: ['SALES'],
            permissions: ['task.manage', 'kpi.view'],
          },
          { taskId: 'task-hijack', taskTitle: 'Hijack KPI' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('keeps SELF_SET AUTO_CRM target live & unlocked when COMPANY_ASSIGNED is locked or SELF_SET has stale unlocked row', async () => {
      metricDefinitionRepository.find.mockResolvedValue([
        {
          id: 'def-cust-cnt',
          organizationId: 'org-1',
          code: 'NEW_CORP_CUSTOMER',
          name: 'Khách DN mới',
          category: KpiMetricCategory.PARTNER_CUSTOMER,
          unitLabel: 'khách',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.AUTO_CRM,
          systemFormulaKey: KpiCrmFormula.CUSTOMER_COUNT,
          isSystem: false,
          isActive: true,
          sortOrder: 50,
        },
      ]);
      const companyTarget = {
        id: 't-company-locked',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: 'NEW_CORP_CUSTOMER',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 10,
        source: KpiTargetSource.COMPANY_ASSIGNED,
      };
      const selfTarget = {
        id: 't-self-live',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: 'NEW_CORP_CUSTOMER',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 15,
        source: KpiTargetSource.SELF_SET,
      };

      targetRepository.find.mockResolvedValueOnce([companyTarget, selfTarget]);
      resultRepository.find.mockResolvedValueOnce([
        {
          id: 'res-company-locked',
          organizationId: 'org-1',
          targetId: 't-company-locked',
          userId: 'sales-1',
          metricCode: 'NEW_CORP_CUSTOMER',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          actualValue: 3,
          achievementRate: 30,
          isLocked: true,
        },
        {
          id: 'res-self-stale',
          organizationId: 'org-1',
          targetId: 't-self-live',
          userId: 'sales-1',
          metricCode: 'NEW_CORP_CUSTOMER',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          actualValue: 1,
          achievementRate: 6.67,
          isLocked: false,
        },
      ]);
      customerRepository.createQueryBuilder.mockReturnValueOnce({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(6),
      });

      const res = await service.findMyKpi('org-1', 'sales-1', {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });

      expect(res.data[0].actualValue).toBe(3);
      expect(res.data[0].isLocked).toBe(true);
      expect(res.data[1].actualValue).toBe(6);
      expect(res.data[1].isLocked).toBe(false);
    });

    it('re-evaluates live AUTO_CRM actual when locking an existing unlocked result row', async () => {
      metricDefinitionRepository.find.mockResolvedValue([
        {
          id: 'def-cust-cnt',
          organizationId: 'org-1',
          code: 'NEW_CORP_CUSTOMER',
          name: 'Khách DN mới',
          category: KpiMetricCategory.PARTNER_CUSTOMER,
          unitLabel: 'khách',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.AUTO_CRM,
          systemFormulaKey: KpiCrmFormula.CUSTOMER_COUNT,
          isSystem: false,
          isActive: true,
          sortOrder: 50,
        },
      ]);
      const ceoActor = {
        userId: 'ceo-1',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      };
      const customerTarget = {
        id: 't-cust-lock',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: 'NEW_CORP_CUSTOMER',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 10,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        user: {
          id: 'sales-1',
          fullName: 'Phan Thị Thu',
          departmentId: 'dept-1',
        },
      };

      targetRepository.findOne.mockResolvedValueOnce(customerTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-cust-1',
        organizationId: 'org-1',
        targetId: 't-cust-lock',
        userId: 'sales-1',
        metricCode: 'NEW_CORP_CUSTOMER',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        actualValue: 1,
        isLocked: false,
      });
      customerRepository.createQueryBuilder.mockReturnValueOnce({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(5),
      });

      const locked = await service.toggleResultLock(
        'org-1',
        't-cust-lock',
        ceoActor,
        true,
      );

      expect(locked.data.actualValue).toBe(5);
      expect(locked.data.isLocked).toBe(true);
    });
  });

  describe('Ticket 02 (Shared Attachments): Atomic KPI completion upload, evidence hydration & signed download', () => {
    const ceoActor = {
      userId: 'ceo-1',
      departmentId: 'dept-hq',
      fullName: 'Nguyễn Viết Trãi',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };
    const sales1Actor = {
      userId: 'sales-1',
      departmentId: 'dept-1',
      fullName: 'Phan Thị Thu',
      roles: ['SALES'],
      permissions: ['kpi.view'],
    };
    const sales2Actor = {
      userId: 'sales-2',
      departmentId: 'dept-2',
      fullName: 'Sale Khác',
      roles: ['SALES'],
      permissions: ['kpi.view'],
    };
    const taskMetricDef = {
      id: 'def-event',
      organizationId: 'org-1',
      code: 'KET_NOI_SU_KIEN',
      name: 'KẾT NỐI SỰ KIỆN',
      category: KpiMetricCategory.ACTIVITY,
      unitLabel: 'sự kiện',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.TASK_DRIVEN,
      isSystem: false,
      isActive: true,
      sortOrder: 80,
    };
    const taskTarget = {
      id: 't-att-1',
      organizationId: 'org-1',
      userId: 'sales-1',
      createdBy: 'ceo-1',
      metricCode: 'KET_NOI_SU_KIEN',
      periodType: KpiPeriodType.MONTHLY,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      targetValue: 3,
      source: KpiTargetSource.COMPANY_ASSIGNED,
      user: { id: 'sales-1', fullName: 'Phan Thị Thu', departmentId: 'dept-1' },
    };

    it('attaches files atomically on completeKpiTarget, stores attachmentIds, and batch-hydrates attachments in getTargetEvidence', async () => {
      metricDefinitionRepository.find.mockResolvedValue([taskMetricDef]);
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      resultRepository.findOne.mockResolvedValueOnce(null);

      const sampleAttachment = {
        id: 'att-1',
        entityType: ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
        entityId: 'log-generated-id',
        originalName: 'bao-cao-su-kien.pdf',
        mimeType: 'application/pdf',
        fileSize: 2048,
        uploadedBy: 'sales-1',
        createdAt: new Date('2026-12-14T00:00:00Z'),
      };
      attachmentsService.attachFiles.mockResolvedValueOnce([sampleAttachment]);

      const mockFiles = [
        {
          buffer: Buffer.from('%PDF-1.4\nreport'),
          originalname: 'bao-cao-su-kien.pdf',
          mimetype: 'application/pdf',
          size: 2048,
        },
      ] as any;

      const completeRes = await service.completeKpiTarget(
        'org-1',
        't-att-1',
        sales1Actor,
        { incrementBy: 1, note: 'Đã gửi báo cáo tổng kết' },
        mockFiles,
      );

      expect(
        (completeRes.data as { attachmentCount?: number }).attachmentCount,
      ).toBe(1);
      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'ceo-1',
          type: 'KPI',
          content: expect.stringContaining('Đính kèm 1 tệp'),
        }),
      );
      expect(attachmentsService.attachFiles).toHaveBeenCalledTimes(1);
      expect(attachmentsService.attachFiles).toHaveBeenCalledWith(
        'org-1',
        'sales-1',
        ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
        expect.any(String),
        mockFiles,
      );
      const savedLog = resultRepository.save.mock.calls[0][0].completionLogs[0];
      expect(savedLog.attachmentIds).toEqual(['att-1']);

      // Batch-hydrates attachments inside getTargetEvidence
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-1',
        organizationId: 'org-1',
        targetId: 't-att-1',
        actualValue: 1,
        isLocked: false,
        completionLogs: [savedLog],
      });
      attachmentsService.findByEntities.mockResolvedValueOnce(
        new Map([[savedLog.id, [sampleAttachment]]]),
      );

      const evidence = await service.getTargetEvidence(
        'org-1',
        't-att-1',
        ceoActor,
        {},
      );
      expect(attachmentsService.findByEntities).toHaveBeenCalledWith(
        'org-1',
        ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
        [savedLog.id],
      );
      expect((evidence.data.items[0] as any).attachments).toEqual([
        sampleAttachment,
      ]);
    });

    it('rejects locked targets and rolls back uploaded attachments if saving KpiResult throws', async () => {
      metricDefinitionRepository.find.mockResolvedValue([taskMetricDef]);

      // 1) Locked period must reject BEFORE calling attachFiles
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-locked',
        isLocked: true,
        actualValue: 1,
      });

      await expect(
        service.completeKpiTarget(
          'org-1',
          't-att-1',
          sales1Actor,
          { incrementBy: 1 },
          [
            {
              buffer: Buffer.from('%PDF-1.4'),
              originalname: 'report.pdf',
              mimetype: 'application/pdf',
            } as any,
          ],
        ),
      ).rejects.toThrow(ConflictException);
      expect(attachmentsService.attachFiles).not.toHaveBeenCalled();

      // 2) Non-owner must reject BEFORE calling attachFiles
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      await expect(
        service.completeKpiTarget(
          'org-1',
          't-att-1',
          sales2Actor,
          { incrementBy: 1 },
          [
            {
              buffer: Buffer.from('%PDF-1.4'),
              originalname: 'report.pdf',
              mimetype: 'application/pdf',
            } as any,
          ],
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(attachmentsService.attachFiles).not.toHaveBeenCalled();

      // 3) DB persistence error rolls back newly attached files cleanly
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      resultRepository.findOne.mockResolvedValueOnce(null);
      attachmentsService.attachFiles.mockResolvedValueOnce([
        { id: 'att-rollback-1' },
      ]);
      resultRepository.save.mockRejectedValueOnce(new Error('DB write error'));

      await expect(
        service.completeKpiTarget(
          'org-1',
          't-att-1',
          sales1Actor,
          { incrementBy: 1 },
          [
            {
              buffer: Buffer.from('%PDF-1.4'),
              originalname: 'report.pdf',
              mimetype: 'application/pdf',
            } as any,
          ],
        ),
      ).rejects.toThrow('DB write error');

      expect(attachmentsService.rollbackEntityAttachments).toHaveBeenCalledWith(
        'org-1',
        ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
        expect.any(String),
      );
    });

    it('enforces target read access and log ownership when minting signed attachment download URLs', async () => {
      metricDefinitionRepository.find.mockResolvedValue([taskMetricDef]);

      // Cross-department / peer Sales cannot download
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      await expect(
        service.getAttachmentDownloadUrl(
          'org-1',
          't-att-1',
          'att-1',
          sales2Actor,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(attachmentsService.mintSignedDownloadUrl).not.toHaveBeenCalled();

      // Authorized CEO passes allowedTargets scoped strictly to this target's completion logs
      targetRepository.findOne.mockResolvedValueOnce(taskTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-1',
        completionLogs: [
          {
            id: 'log-111',
            completedAt: '2026-12-14T00:00:00Z',
            incrementBy: 1,
            source: 'ONE_CLICK',
            attachmentIds: ['att-1'],
          },
        ],
      });
      attachmentsService.mintSignedDownloadUrl.mockResolvedValueOnce({
        downloadUrl: '/api/files/download?token=signed',
        expiresIn: 600,
        fileName: 'bao-cao.pdf',
        mimeType: 'application/pdf',
      });

      const signed = await service.getAttachmentDownloadUrl(
        'org-1',
        't-att-1',
        'att-1',
        ceoActor,
      );
      expect(attachmentsService.mintSignedDownloadUrl).toHaveBeenCalledWith(
        'org-1',
        'att-1',
        [{ entityType: ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG, entityId: 'log-111' }],
      );
      expect(signed).toEqual({
        downloadUrl: '/api/files/download?token=signed',
        expiresIn: 600,
        fileName: 'bao-cao.pdf',
        mimeType: 'application/pdf',
      });

      // Cross-target isolation: another target's logs do not authorize att-1 (404)
      const otherTarget = { ...taskTarget, id: 't-att-other' };
      targetRepository.findOne.mockResolvedValueOnce(otherTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-other',
        completionLogs: [
          {
            id: 'log-other-target',
            completedAt: '2026-12-14T00:00:00Z',
            incrementBy: 1,
            source: 'ONE_CLICK',
          },
        ],
      });
      attachmentsService.mintSignedDownloadUrl.mockRejectedValueOnce(
        new NotFoundException('Không tìm thấy tệp đính kèm'),
      );

      await expect(
        service.getAttachmentDownloadUrl(
          'org-1',
          't-att-other',
          'att-1',
          ceoActor,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(attachmentsService.mintSignedDownloadUrl).toHaveBeenLastCalledWith(
        'org-1',
        'att-1',
        [
          {
            entityType: ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
            entityId: 'log-other-target',
          },
        ],
      );
    });
  });

  describe('Ticket 03: KPI evidence inheritance from linked Tasks & unlink revocation', () => {
    const ceoActor = {
      userId: 'ceo-1',
      departmentId: 'dept-hq',
      fullName: 'Nguyễn Viết Trãi',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };
    const taskMetricDef = {
      id: 'def-ta',
      organizationId: 'org-1',
      code: 'DOI_TAC_TA',
      name: 'ĐỐI TÁC TA',
      category: KpiMetricCategory.PARTNER_CUSTOMER,
      unitLabel: 'đối tác',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.TASK_DRIVEN,
      isSystem: false,
      isActive: true,
      sortOrder: 50,
    };
    const kpiTarget = {
      id: 't-inherit-1',
      organizationId: 'org-1',
      userId: 'sales-1',
      createdBy: 'ceo-1',
      metricCode: 'DOI_TAC_TA',
      periodType: KpiPeriodType.MONTHLY,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      targetValue: 5,
      source: KpiTargetSource.COMPANY_ASSIGNED,
      user: { id: 'sales-1', fullName: 'Phan Thị Thu', departmentId: 'dept-1' },
    };

    it('hydrates Task attachments onto TASK completion logs and authorizes download while task remains linked, revoking once unlinked', async () => {
      metricDefinitionRepository.find.mockResolvedValue([taskMetricDef]);

      const taskAtt = {
        id: 'att-from-task-1',
        entityType: ATTACHMENT_ENTITY_TYPES.TASK,
        entityId: 'task-linked-1',
        originalName: 'hop-dong-ta.pdf',
        mimeType: 'application/pdf',
        fileSize: 8192,
        uploadedBy: 'sales-1',
        createdAt: new Date('2026-12-14T00:00:00Z'),
      };

      targetRepository.findOne.mockResolvedValueOnce(kpiTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-inherit-1',
        actualValue: 1,
        isLocked: false,
        completionLogs: [
          {
            id: 'log-task-1',
            completedAt: '2026-12-14T08:00:00Z',
            incrementBy: 1,
            source: 'TASK',
            taskId: 'task-linked-1',
            taskTitle: 'Gửi đề xuất hợp tác TA',
          },
        ],
      });
      taskRepository.find.mockResolvedValueOnce([{ id: 'task-linked-1' }]);
      attachmentsService.findByEntities.mockImplementation(
        (_orgId: string, entityType: string) => {
          if (entityType === ATTACHMENT_ENTITY_TYPES.TASK) {
            return Promise.resolve(new Map([['task-linked-1', [taskAtt]]]));
          }
          return Promise.resolve(new Map());
        },
      );

      const evidence = await service.getTargetEvidence(
        'org-1',
        't-inherit-1',
        ceoActor,
        {},
      );
      expect((evidence.data.items[0] as any).attachments).toEqual([taskAtt]);

      // While task is linked (task.kpiTargetId === 't-inherit-1'), download is authorized
      targetRepository.findOne.mockResolvedValueOnce(kpiTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-inherit-1',
        completionLogs: [],
      });
      taskRepository.find.mockResolvedValueOnce([{ id: 'task-linked-1' }]);
      attachmentsService.mintSignedDownloadUrl.mockResolvedValueOnce({
        downloadUrl: '/api/files/download?token=inherited',
        expiresIn: 600,
        fileName: 'hop-dong-ta.pdf',
        mimeType: 'application/pdf',
      });

      const signed = await service.getAttachmentDownloadUrl(
        'org-1',
        't-inherit-1',
        'att-from-task-1',
        ceoActor,
      );
      expect(signed.downloadUrl).toBe('/api/files/download?token=inherited');
      expect(attachmentsService.mintSignedDownloadUrl).toHaveBeenLastCalledWith(
        'org-1',
        'att-from-task-1',
        [{ entityType: ATTACHMENT_ENTITY_TYPES.TASK, entityId: 'task-linked-1' }],
      );

      // Once task is unlinked (taskRepository.find returns []), both evidence chips & download are revoked
      targetRepository.findOne.mockResolvedValueOnce(kpiTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-inherit-1',
        actualValue: 1,
        isLocked: false,
        completionLogs: [
          {
            id: 'log-task-1',
            completedAt: '2026-12-14T08:00:00Z',
            incrementBy: 1,
            source: 'TASK',
            taskId: 'task-linked-1',
            taskTitle: 'Gửi đề xuất hợp tác TA',
          },
        ],
      });
      taskRepository.find.mockResolvedValueOnce([]);
      const evidenceAfterUnlink = await service.getTargetEvidence(
        'org-1',
        't-inherit-1',
        ceoActor,
        {},
      );
      expect((evidenceAfterUnlink.data.items[0] as any).attachments).toEqual([]);

      targetRepository.findOne.mockResolvedValueOnce(kpiTarget);
      resultRepository.findOne.mockResolvedValueOnce({
        id: 'res-inherit-1',
        completionLogs: [],
      });
      taskRepository.find.mockResolvedValueOnce([]);
      attachmentsService.mintSignedDownloadUrl.mockRejectedValueOnce(
        new NotFoundException('Không tìm thấy tệp đính kèm'),
      );

      await expect(
        service.getAttachmentDownloadUrl(
          'org-1',
          't-inherit-1',
          'att-from-task-1',
          ceoActor,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(attachmentsService.mintSignedDownloadUrl).toHaveBeenLastCalledWith(
        'org-1',
        'att-from-task-1',
        [],
      );
    });
  });

  describe('findAssignableUsers read-scope for employee KPI filtering', () => {
    it('allows CEO/Operator with kpi.view.all, scopes kpi.view.team to department (fail-closed without dept), and blocks regular Sales', async () => {
      const qb = {
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: 'sales-1',
            fullName: 'Đào Thị Sự',
            email: 'su@skylux.vn',
            employeeCode: 'SL01',
          },
        ]),
      };
      userRepository.createQueryBuilder.mockReturnValue(qb as any);

      // CEO_ADMIN and Operator (kpi.view.all, no kpi.manage) can list org Sales scoped to organizationId
      const ceoRes = await service.findAssignableUsers('org-1', {
        userId: 'ceo-1',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      });
      expect(ceoRes.data).toHaveLength(1);
      expect(qb.where).toHaveBeenCalledWith(
        'user.organizationId = :organizationId',
        { organizationId: 'org-1' },
      );

      qb.andWhere.mockClear();
      const operatorRes = await service.findAssignableUsers('org-1', {
        userId: 'op-1',
        roles: ['OPERATOR'],
        permissions: ['kpi.view', 'kpi.view.all'],
      });
      expect(operatorRes.data).toHaveLength(1);
      expect(qb.andWhere).not.toHaveBeenCalledWith(
        'user.departmentId = :departmentId',
        expect.anything(),
      );

      // Team viewer (kpi.view.team only) is restricted to own department
      qb.andWhere.mockClear();
      await service.findAssignableUsers('org-1', {
        userId: 'lead-1',
        departmentId: 'dept-1',
        roles: ['SALES_LEAD'],
        permissions: ['kpi.view', 'kpi.view.team'],
      });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'user.departmentId = :departmentId',
        { departmentId: 'dept-1' },
      );

      // Team viewer without departmentId fails closed (1 = 0)
      qb.andWhere.mockClear();
      await service.findAssignableUsers('org-1', {
        userId: 'lead-no-dept',
        roles: ['SALES_LEAD'],
        permissions: ['kpi.view', 'kpi.view.team'],
      });
      expect(qb.andWhere).toHaveBeenCalledWith('1 = 0');

      // Regular Sales without team/all scope is still forbidden
      await expect(
        service.findAssignableUsers('org-1', {
          userId: 'sales-1',
          roles: ['SALES'],
          permissions: ['kpi.view', 'kpi.manage'],
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
