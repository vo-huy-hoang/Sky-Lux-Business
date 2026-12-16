import { ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { KpisController } from './kpis.controller';
import { KpisService } from './kpis.service';
import { CompleteKpiTargetDto } from './dto/complete-kpi-target.dto';

describe('KpisController', () => {
  let controller: KpisController;
  let mockKpisService: Record<string, jest.Mock>;

  beforeEach(async () => {
    mockKpisService = {
      findMyKpi: jest.fn(),
      findAssignableUsers: jest.fn(),
      createKpiTarget: jest.fn(),
      updateKpiTarget: jest.fn(),
      findMetricDefinitions: jest.fn(),
      createMetricDefinition: jest.fn(),
      updateMetricDefinition: jest.fn(),
      getTargetEvidence: jest.fn(),
      recordManualActual: jest.fn(),
      toggleResultLock: jest.fn(),
      completeKpiTarget: jest.fn(),
      getAttachmentDownloadUrl: jest.fn(),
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

  it('forwards metric catalog read/create/update calls to KpisService with actor context', async () => {
    const ceoUser = {
      id: 'user-ceo-1',
      organizationId: 'org-1',
      departmentId: undefined,
      employeeCode: 'CEO01',
      fullName: 'Nguyễn Viết Trãi',
      email: 'ceo@skyluxtravel.vn',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };

    await controller.findMetricDefinitions(ceoUser, { includeInactive: true });
    expect(mockKpisService.findMetricDefinitions).toHaveBeenCalledWith(
      'org-1',
      expect.objectContaining({ userId: 'user-ceo-1', roles: ['CEO_ADMIN'] }),
      true,
    );

    const createMetricDto = {
      name: 'ĐỐI TÁC TA',
      category: 'PARTNER_CUSTOMER' as any,
      unitLabel: 'đối tác',
      valueFormat: 'COUNT' as any,
      calculationMode: 'MANUAL' as any,
    };
    await controller.createMetricDefinition(ceoUser, createMetricDto);
    expect(mockKpisService.createMetricDefinition).toHaveBeenCalledWith(
      'org-1',
      expect.objectContaining({ userId: 'user-ceo-1' }),
      createMetricDto,
    );

    await controller.updateMetricDefinition(ceoUser, 'metric-1', {
      name: 'ĐỐI TÁC CHIẾN LƯỢC',
      isActive: false,
    });
    expect(mockKpisService.updateMetricDefinition).toHaveBeenCalledWith(
      'org-1',
      'metric-1',
      expect.objectContaining({ userId: 'user-ceo-1' }),
      { name: 'ĐỐI TÁC CHIẾN LƯỢC', isActive: false },
    );
  });

  it('forwards evidence query, manual actual update, and period lock toggle to KpisService (Tickets 03 + 04)', async () => {
    const ceoUser = {
      id: 'user-ceo-1',
      organizationId: 'org-1',
      departmentId: undefined,
      employeeCode: 'CEO01',
      fullName: 'Nguyễn Viết Trãi',
      email: 'ceo@skyluxtravel.vn',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };

    await controller.getTargetEvidence(ceoUser, 'target-1', {
      page: 2,
      pageSize: 10,
    });
    expect(mockKpisService.getTargetEvidence).toHaveBeenCalledWith(
      'org-1',
      'target-1',
      expect.objectContaining({ userId: 'user-ceo-1', roles: ['CEO_ADMIN'] }),
      { page: 2, pageSize: 10 },
    );

    await controller.recordManualActual(ceoUser, 'target-1', {
      incrementBy: 1,
    });
    expect(mockKpisService.recordManualActual).toHaveBeenCalledWith(
      'org-1',
      'target-1',
      expect.objectContaining({ userId: 'user-ceo-1' }),
      { incrementBy: 1 },
    );

    await controller.toggleResultLock(ceoUser, 'target-1', { isLocked: true });
    expect(mockKpisService.toggleResultLock).toHaveBeenCalledWith(
      'org-1',
      'target-1',
      expect.objectContaining({ userId: 'user-ceo-1' }),
      true,
    );

    await controller.completeKpiTarget(ceoUser, 'target-task-1', {
      incrementBy: 1,
      note: 'Đã thu thập xong data 5 khách hàng DN',
    });
    expect(mockKpisService.completeKpiTarget).toHaveBeenCalledWith(
      'org-1',
      'target-task-1',
      expect.objectContaining({ userId: 'user-ceo-1' }),
      {
        incrementBy: 1,
        note: 'Đã thu thập xong data 5 khách hàng DN',
      },
    );

    const mockFiles = [{ originalname: 'bao-cao.pdf' }] as any;
    await controller.completeKpiTarget(
      ceoUser,
      'target-task-1',
      { incrementBy: 1 },
      mockFiles,
    );
    expect(mockKpisService.completeKpiTarget).toHaveBeenCalledWith(
      'org-1',
      'target-task-1',
      expect.objectContaining({ userId: 'user-ceo-1' }),
      { incrementBy: 1 },
      mockFiles,
    );

    await controller.getAttachmentDownloadUrl(
      ceoUser,
      'target-task-1',
      'att-1',
    );
    expect(mockKpisService.getAttachmentDownloadUrl).toHaveBeenCalledWith(
      'org-1',
      'target-task-1',
      'att-1',
      expect.objectContaining({ userId: 'user-ceo-1' }),
    );
  });

  it('transforms CompleteKpiTargetDto multipart string values via global ValidationPipe rules', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    const parsed = await pipe.transform(
      { incrementBy: '2', note: 'Báo cáo sự kiện' },
      { type: 'body', metatype: CompleteKpiTargetDto },
    );
    expect(parsed).toEqual({ incrementBy: 2, note: 'Báo cáo sự kiện' });

    const blankIncrement = await pipe.transform(
      { incrementBy: '', note: '' },
      { type: 'body', metatype: CompleteKpiTargetDto },
    );
    expect(blankIncrement).toEqual({ incrementBy: undefined, note: '' });
  });
});
