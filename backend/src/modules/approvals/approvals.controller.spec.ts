import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ApprovalsController } from './approvals.controller';
import { ApprovalsService } from './approvals.service';
import { ApprovalRequest } from './entities/approval-request.entity';

describe('ApprovalsController', () => {
  let controller: ApprovalsController;
  let approvalsService: ApprovalsService;

  const salesUser: CurrentUserPayload = {
    id: 'sales-a',
    organizationId: 'org-1',
    employeeCode: 'SL-001',
    fullName: 'Sales A',
    email: 'sales-a@skylux.com',
    roles: ['SALES'],
    permissions: ['dossier.view.own', 'approval.view'],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ApprovalsController],
      providers: [
        ApprovalsService,
        { provide: getRepositoryToken(ApprovalRequest), useValue: {} },
      ],
    }).compile();

    controller = module.get<ApprovalsController>(ApprovalsController);
    approvalsService = module.get<ApprovalsService>(ApprovalsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('forwards full CurrentUserPayload to approvalsService.findAll', async () => {
    const expected = {
      data: [{ id: 'appr-1' }],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    };
    const findAllSpy = jest
      .spyOn(approvalsService, 'findAll')
      .mockResolvedValue(expected as any);

    const query = { page: 1, pageSize: 20 };
    const result = await controller.findAll(salesUser, query);

    expect(findAllSpy).toHaveBeenCalledWith(salesUser, query);
    expect(result).toEqual(expected);
  });

  it('forwards full CurrentUserPayload to approvalsService.findOne', async () => {
    const expected = { data: { id: 'appr-1' } };
    const findOneSpy = jest
      .spyOn(approvalsService, 'findOne')
      .mockResolvedValue(expected as any);

    const result = await controller.findOne(salesUser, 'appr-1');

    expect(findOneSpy).toHaveBeenCalledWith(salesUser, 'appr-1');
    expect(result).toEqual(expected);
  });
});
