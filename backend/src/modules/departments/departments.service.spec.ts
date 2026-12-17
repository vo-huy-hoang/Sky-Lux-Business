import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DepartmentsService } from './departments.service';
import { Department } from './entities/department.entity';

describe('DepartmentsService', () => {
  let service: DepartmentsService;
  const mockDepartmentRepo = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DepartmentsService,
        { provide: getRepositoryToken(Department), useValue: mockDepartmentRepo },
      ],
    }).compile();

    service = module.get<DepartmentsService>(DepartmentsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findOne', () => {
    it('redacts passwordHash and internal auth fields from member users', async () => {
      mockDepartmentRepo.findOne.mockResolvedValue({
        id: 'dept-1',
        organizationId: 'org-1',
        code: 'SALES',
        name: 'Phòng Kinh Doanh',
        users: [
          {
            id: 'user-1',
            organizationId: 'org-1',
            departmentId: 'dept-1',
            employeeCode: 'EMP001',
            fullName: 'Nguyễn Thu Hà',
            email: 'ha@skylux.vn',
            phone: '0909000111',
            avatarUrl: null,
            status: 'ACTIVE',
            passwordHash: '$2b$10$secretHashShouldNeverLeak',
            refreshTokenHash: 'secret-refresh-hash',
            authVersion: 7,
            twoFactorEnabled: true,
            mustChangePassword: true,
            notificationPreferences: { taskAssignments: true },
          },
        ],
      });

      const result = await service.findOne('org-1', 'dept-1');

      expect(result.data.users).toHaveLength(1);
      const member = result.data.users[0] as unknown as Record<string, unknown>;
      expect(member).toMatchObject({
        id: 'user-1',
        employeeCode: 'EMP001',
        fullName: 'Nguyễn Thu Hà',
        email: 'ha@skylux.vn',
        status: 'ACTIVE',
      });
      expect(member.passwordHash).toBeUndefined();
      expect(member.refreshTokenHash).toBeUndefined();
      expect(member.authVersion).toBeUndefined();
      expect(member.twoFactorEnabled).toBeUndefined();
      expect(member.mustChangePassword).toBeUndefined();
      expect(member.notificationPreferences).toBeUndefined();
    });

    it('throws NotFoundException when department does not exist in organization', async () => {
      mockDepartmentRepo.findOne.mockResolvedValue(null);
      await expect(service.findOne('org-1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
