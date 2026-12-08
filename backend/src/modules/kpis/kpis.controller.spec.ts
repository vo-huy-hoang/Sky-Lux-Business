import { Test, TestingModule } from '@nestjs/testing';
import { KpisController } from './kpis.controller';
import { KpisService } from './kpis.service';

describe('KpisController', () => {
  let controller: KpisController;
  let mockKpisService: Record<string, jest.Mock>;

  beforeEach(async () => {
    mockKpisService = {
      findMyKpi: jest.fn(),
      findAssignableUsers: jest.fn(),
      createKpiTarget: jest.fn(),
      updateKpiTarget: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [KpisController],
      providers: [
        {
          provide: KpisService,
          useValue: mockKpisService,
        },
      ],
    }).compile();

    controller = module.get<KpisController>(KpisController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('forwards authenticated actor context to createKpiTarget and updateKpiTarget', async () => {
    const currentUser = {
      id: 'user-sales-1',
      organizationId: 'org-1',
      departmentId: 'dept-1',
      employeeCode: 'NV01',
      fullName: 'Phan Thị Thu',
      email: 'sm@skyluxtravel.vn',
      roles: ['SALES'],
      permissions: ['kpi.view', 'kpi.manage'],
    };

    const createPayload = {
      metricCode: 'REVENUE' as any,
      periodType: 'MONTHLY' as any,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      targetValue: 50_000_000,
    };

    await controller.createKpiTarget(currentUser, createPayload);
    expect(mockKpisService.createKpiTarget).toHaveBeenCalledWith(
      'org-1',
      {
        userId: 'user-sales-1',
        departmentId: 'dept-1',
        fullName: 'Phan Thị Thu',
        roles: ['SALES'],
        permissions: ['kpi.view', 'kpi.manage'],
      },
      createPayload,
    );

    await controller.updateKpiTarget(currentUser, 'target-1', {
      targetValue: 60_000_000,
    });
    expect(mockKpisService.updateKpiTarget).toHaveBeenCalledWith(
      'org-1',
      'target-1',
      { targetValue: 60_000_000 },
      {
        userId: 'user-sales-1',
        departmentId: 'dept-1',
        fullName: 'Phan Thị Thu',
        roles: ['SALES'],
        permissions: ['kpi.view', 'kpi.manage'],
      },
    );

    await controller.findAssignableUsers(currentUser);
    expect(mockKpisService.findAssignableUsers).toHaveBeenCalledWith('org-1', {
      userId: 'user-sales-1',
      departmentId: 'dept-1',
      fullName: 'Phan Thị Thu',
      roles: ['SALES'],
      permissions: ['kpi.view', 'kpi.manage'],
    });
  });
});
