import { Test, TestingModule } from '@nestjs/testing';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ApprovalsController } from './approvals.controller';
import { DossierWorkflowService } from './dossier-workflow.service';

describe('ApprovalsController', () => {
  let controller: ApprovalsController;
  let workflowService: Pick<
    DossierWorkflowService,
    'findAllApprovals' | 'findOneApproval'
  >;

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
    workflowService = {
      findAllApprovals: jest.fn(),
      findOneApproval: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ApprovalsController],
      providers: [
        { provide: DossierWorkflowService, useValue: workflowService },
      ],
    }).compile();

    controller = module.get<ApprovalsController>(ApprovalsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('forwards full CurrentUserPayload to dossierWorkflowService.findAllApprovals', async () => {
    const expected = {
      data: [{ id: 'appr-1' }],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    };
    const findAllSpy = (
      workflowService.findAllApprovals as jest.Mock
    ).mockResolvedValue(expected);

    const query = { page: 1, pageSize: 20 };
    const result = await controller.findAll(salesUser, query);

    expect(findAllSpy).toHaveBeenCalledWith(salesUser, query);
    expect(result).toEqual(expected);
  });

  it('forwards full CurrentUserPayload to dossierWorkflowService.findOneApproval', async () => {
    const expected = { data: { id: 'appr-1' } };
    const findOneSpy = (
      workflowService.findOneApproval as jest.Mock
    ).mockResolvedValue(expected);

    const result = await controller.findOne(salesUser, 'appr-1');

    expect(findOneSpy).toHaveBeenCalledWith(salesUser, 'appr-1');
    expect(result).toEqual(expected);
  });
});
