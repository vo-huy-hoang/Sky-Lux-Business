import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DepartmentsController } from './departments.controller';
import { DepartmentsService } from './departments.service';
import { Department } from './entities/department.entity';

describe('DepartmentsController', () => {
  let controller: DepartmentsController;
  const mockDepartmentRepo = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DepartmentsController],
      providers: [
        DepartmentsService,
        { provide: getRepositoryToken(Department), useValue: mockDepartmentRepo },
      ],
    }).compile();

    controller = module.get<DepartmentsController>(DepartmentsController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('omits passwordHash and auth internals from GET /departments/:id response', async () => {
    mockDepartmentRepo.findOne.mockResolvedValue({
      id: 'dept-1',
      organizationId: 'org-1',
      code: 'OPS',
      name: 'Điều hành',
      users: [
        {
          id: 'u1',
          employeeCode: 'EMP002',
          fullName: 'Trần Điều Hành',
          email: 'ops@skylux.vn',
          status: 'ACTIVE',
          passwordHash: 'bcrypt-secret',
          authVersion: 3,
        },
      ],
    });

    const response = await controller.findOne('org-1', 'dept-1');
    const [member] = response.data.users as unknown as Record<string, unknown>[];
    expect(member.passwordHash).toBeUndefined();
    expect(member.authVersion).toBeUndefined();
    expect(member.email).toBe('ops@skylux.vn');
  });
});
