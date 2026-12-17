import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DashboardsController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';
import { KpiPeriodType } from '../../common/enums';
import {
  QueryCeoMonthlyTrendDto,
  QueryOperatorMonthlyTrendDto,
} from './dto/query-dashboard.dto';

describe('DashboardsController', () => {
  let controller: DashboardsController;
  let service: jest.Mocked<DashboardsService>;

  beforeEach(async () => {
    const mockDashboardsService = {
      getSalesDashboard: jest.fn(),
      getOperatorDashboard: jest.fn(),
      getCeoDashboard: jest.fn(),
      getOperatorSalesSummary: jest.fn(),
      getOperatorMonthlyTrend: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DashboardsController],
      providers: [
        {
          provide: DashboardsService,
          useValue: mockDashboardsService,
        },
      ],
    }).compile();

    controller = module.get<DashboardsController>(DashboardsController);
    service = module.get<DashboardsService>(
      DashboardsService,
    ) as jest.Mocked<DashboardsService>;
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getSalesDashboard', () => {
    it('should delegate to service', async () => {
      const mockResult = { revenue: 100 } as any;
      service.getSalesDashboard.mockResolvedValue(mockResult);

      const result = await controller.getSalesDashboard('org-id', 'user-id', {
        periodType: KpiPeriodType.MONTHLY,
      });

      expect(result).toBe(mockResult);
      expect(service.getSalesDashboard).toHaveBeenCalledWith(
        'org-id',
        'user-id',
        {
          periodType: KpiPeriodType.MONTHLY,
        },
      );
    });
  });

  describe('getOperatorSalesSummary', () => {
    it('should delegate to service.getOperatorSalesSummary', async () => {
      const mockResult = [{ salesUserId: 'u1', totalDossiers: 5 }] as any;
      service.getOperatorSalesSummary.mockResolvedValue(mockResult);

      const result = await controller.getOperatorSalesSummary('org-id');

      expect(result).toBe(mockResult);
      expect(service.getOperatorSalesSummary).toHaveBeenCalledWith('org-id');
    });
  });

  describe('getOperatorMonthlyTrend', () => {
    it('should delegate to service.getOperatorMonthlyTrend', async () => {
      const mockResult = [{ monthKey: '2026-03', totalDossiers: 5 }] as any;
      service.getOperatorMonthlyTrend.mockResolvedValue(mockResult);

      const result = await controller.getOperatorMonthlyTrend('org-id', {
        months: 6,
      });

      expect(result).toBe(mockResult);
      expect(service.getOperatorMonthlyTrend).toHaveBeenCalledWith('org-id', 6);
    });

    it('rejects out-of-range or non-integer months and year query bounds via ValidationPipe', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
        transformOptions: { enableImplicitConversion: true },
      });

      await expect(
        pipe.transform(
          { months: '999999' },
          { type: 'query', metatype: QueryOperatorMonthlyTrendDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { months: '0' },
          { type: 'query', metatype: QueryOperatorMonthlyTrendDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { months: '1.5' },
          { type: 'query', metatype: QueryOperatorMonthlyTrendDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { year: '1999' },
          { type: 'query', metatype: QueryCeoMonthlyTrendDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { year: '2101' },
          { type: 'query', metatype: QueryCeoMonthlyTrendDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
