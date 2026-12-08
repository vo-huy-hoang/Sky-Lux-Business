import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { KpisService } from './kpis.service';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { KpiTarget } from './entities/kpi-target.entity';
import { KpiResult } from './entities/kpi-result.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { User } from '../users/entities/user.entity';
import { KpiMetric, KpiPeriodType, KpiTargetSource } from '../../common/enums';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { NotificationsService } from '../notifications/notifications.service';

describe('KpisService', () => {
  let service: KpisService;
  let targetRepository: any;
  let resultRepository: any;
  let dossierRepository: any;
  let estimateRepository: any;
  let revenueLineRepository: any;
  let costLineRepository: any;
  let userRepository: any;
  let notificationsService: any;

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

    resultRepository = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn((dto) => Promise.resolve(dto)),
    };

    dossierRepository = {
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
          provide: getRepositoryToken(Dossier),
          useValue: dossierRepository,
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

    it('enforces manager & department scope in findAssignableUsers and allows OPERATOR read access across Sales', async () => {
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
      expect(salesQb.andWhere).not.toHaveBeenCalledWith(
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
});
