import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { Role } from '../roles/entities/role.entity';
import { Department } from '../departments/entities/department.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { UserStatus } from '../../common/enums';
import { QueryUserDto } from './dto/query-user.dto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { RedisService } from '../../common/redis/redis.service';

describe('UsersService', () => {
  let service: UsersService;
  let mockRedisService: any;

  const mockQueryBuilder = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn(),
  };

  const mockUserRepository: any = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    recover: jest.fn((entity) => Promise.resolve(entity)),
    restore: jest.fn().mockResolvedValue({ affected: 1 }),
    softRemove: jest.fn(),
    createQueryBuilder: jest.fn(() => mockQueryBuilder),
    manager: {
      transaction: jest.fn(async (cb) => cb(mockUserRepository)),
    },
  };

  const mockRefreshTokenRepository = {
    update: jest.fn(),
  };

  const mockRoleRepository = {
    find: jest.fn(),
  };

  const mockDepartmentRepository = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    mockRedisService = {
      del: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepository,
        },
        {
          provide: getRepositoryToken(RefreshToken),
          useValue: mockRefreshTokenRepository,
        },
        {
          provide: getRepositoryToken(Role),
          useValue: mockRoleRepository,
        },
        {
          provide: getRepositoryToken(Department),
          useValue: mockDepartmentRepository,
        },
        {
          provide: getRepositoryToken(Organization),
          useValue: { findOne: jest.fn() },
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: RedisService,
          useValue: mockRedisService,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll (API-USERS-001)', () => {
    it('should return paginated list of users without passwordHash', async () => {
      const orgId = 'org-uuid';
      const mockUsers = [
        {
          id: 'u-1',
          fullName: 'User One',
          email: 'u1@example.com',
          passwordHash: 'secret-hash',
          organizationId: orgId,
        },
      ];
      mockQueryBuilder.getManyAndCount.mockResolvedValue([mockUsers, 1]);

      const queryDto: QueryUserDto = {
        page: 1,
        limit: 20,
        pageSize: 20,
        search: 'User',
        status: UserStatus.ACTIVE,
        departmentId: 'dept-uuid',
        roleId: 'role-uuid',
      };

      const result = await service.findAll(orgId, queryDto);

      expect(mockUserRepository.createQueryBuilder).toHaveBeenCalledWith(
        'user',
      );
      expect(result.data).toHaveLength(1);
      expect((result.data[0] as any).passwordHash).toBeUndefined();
      expect(result.meta).toEqual({
        page: 1,
        pageSize: 20,
        total: 1,
        totalPages: 1,
      });
    });

    it('should scope CEO_ADMIN query via NOT EXISTS subquery without inner-joining on role.code', async () => {
      const orgId = 'org-uuid';
      const mockUsers = [
        {
          id: 'u-1',
          fullName: 'Staff Without Role',
          email: 'staff@example.com',
          organizationId: orgId,
          roles: [],
        },
      ];
      mockQueryBuilder.getManyAndCount.mockResolvedValue([mockUsers, 1]);

      const result = await service.findAll(orgId, new QueryUserDto(), [
        'CEO_ADMIN',
      ]);

      const andWhereCalls = mockQueryBuilder.andWhere.mock.calls;
      const hasNotExistsSubquery = andWhereCalls.some(
        ([clause]: [any]) =>
          typeof clause === 'string' && clause.includes('NOT EXISTS'),
      );
      const hasStrictRoleCodeIn = andWhereCalls.some(
        ([clause]: [any]) =>
          typeof clause === 'string' &&
          clause.includes('role.code IN (:...staffRoleCodes)'),
      );

      expect(hasNotExistsSubquery).toBe(true);
      expect(hasStrictRoleCodeIn).toBe(false);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('findOne (API-USERS-002)', () => {
    it('should return user detail without passwordHash', async () => {
      const orgId = 'org-uuid';
      const userId = 'user-uuid';
      const mockUser = {
        id: userId,
        organizationId: orgId,
        fullName: 'User Name',
        passwordHash: 'secret-hash',
      };
      mockUserRepository.findOne.mockResolvedValue(mockUser);

      const result = await service.findOne(orgId, userId);

      expect(mockUserRepository.findOne).toHaveBeenCalledWith({
        where: { id: userId, organizationId: orgId },
        relations: { department: true, roles: true },
      });
      expect(result.data.id).toBe(userId);
      expect((result.data as any).passwordHash).toBeUndefined();
    });

    it('should throw NotFoundException if user does not exist', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);
      await expect(service.findOne('org-uuid', 'non-existent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create (API-USERS-003)', () => {
    it('should create new user successfully with hashed password', async () => {
      const orgId = 'org-uuid';
      const dto = {
        fullName: 'New User',
        email: 'new@skylux.vn',
        employeeCode: 'EMP001',
        password: 'Password@123',
        departmentId: 'dept-uuid',
        roleIds: ['role-uuid'],
      };

      mockUserRepository.findOne
        .mockResolvedValueOnce(null) // email check
        .mockResolvedValueOnce(null); // employeeCode check
      mockDepartmentRepository.findOne.mockResolvedValue({
        id: 'dept-uuid',
        organizationId: orgId,
      });
      mockRoleRepository.find.mockResolvedValue([
        { id: 'role-uuid', organizationId: orgId },
      ]);

      const createdEntity = {
        ...dto,
        id: 'new-user-id',
        organizationId: orgId,
        passwordHash: 'hashed-pwd',
      };
      mockUserRepository.create.mockReturnValue(createdEntity);
      mockUserRepository.save.mockResolvedValue(createdEntity);

      const result = await service.create(orgId, dto);

      expect(mockUserRepository.create).toHaveBeenCalled();
      expect(mockUserRepository.save).toHaveBeenCalled();
      expect((result.data as any).passwordHash).toBeUndefined();
      expect(result.data.id).toBe('new-user-id');
    });

    it('should throw ConflictException if email exists and is active', async () => {
      mockUserRepository.findOne.mockResolvedValueOnce({
        id: 'existing-id',
        email: 'exist@skylux.vn',
        deletedAt: null,
      });

      await expect(
        service.create('org-uuid', {
          fullName: 'Test',
          email: 'exist@skylux.vn',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException if soft-deleted email belongs to a different organization', async () => {
      mockUserRepository.findOne.mockResolvedValueOnce({
        id: 'existing-id',
        email: 'other-org@skylux.vn',
        organizationId: 'other-org-uuid',
        deletedAt: new Date(),
      });

      await expect(
        service.create('org-uuid', {
          fullName: 'Test',
          email: 'other-org@skylux.vn',
        }),
      ).rejects.toThrow(
        new ConflictException(
          'Email "other-org@skylux.vn" đã được đăng ký bởi một tổ chức khác',
        ),
      );
    });

    it('should auto-recover soft-deleted user in the same organization preserving ID and reactivating status', async () => {
      const orgId = 'org-uuid';
      const softDeletedUser: any = {
        id: 'existing-user-id',
        fullName: 'Lê Tự Hoàng Tùng (Cũ)',
        email: 'vnluxcar@gmail.com',
        employeeCode: 'EMP1001',
        organizationId: orgId,
        status: UserStatus.INACTIVE,
        authVersion: 2,
        mustChangePassword: false,
        phone: '0912345678',
        departmentId: 'dept-old-id',
        deletedAt: new Date('2026-11-01T00:00:00Z'),
        roles: [],
      };

      // Email check returns soft-deleted user in same org
      mockUserRepository.findOne.mockResolvedValueOnce(softDeletedUser);

      mockRoleRepository.find.mockResolvedValue([
        { id: 'role-sales-uuid', code: 'SALES', organizationId: orgId },
      ]);

      mockUserRepository.recover.mockImplementation(async (u) => {
        u.deletedAt = null;
        return u;
      });
      mockUserRepository.save.mockImplementation(async (u) => u);

      const result = await service.create(
        orgId,
        {
          fullName: 'LÊ TỰ HOÀNG TÙNG',
          email: 'vnluxcar@gmail.com',
          roleIds: ['role-sales-uuid'],
        },
        'actor-ceo-id',
        ['CEO_ADMIN'],
      );

      expect(mockUserRepository.recover).toHaveBeenCalledWith(softDeletedUser);
      expect(mockUserRepository.save).toHaveBeenCalled();
      expect(result.data.id).toBe('existing-user-id');
      expect(result.data.fullName).toBe('LÊ TỰ HOÀNG TÙNG');
      expect(result.data.status).toBe(UserStatus.ACTIVE);
      expect(result.data.employeeCode).toBe('EMP1001');
      expect(result.data.temporaryPassword).toBeDefined();
      expect(softDeletedUser.status).toBe(UserStatus.ACTIVE);
      expect(softDeletedUser.authVersion).toBe(3);
      expect(softDeletedUser.mustChangePassword).toBe(true);
      expect(softDeletedUser.phone).toBeNull();
      expect(softDeletedUser.departmentId).toBeNull();
    });

    it('should strictly enforce status ACTIVE during recovery even if DTO specifies INACTIVE', async () => {
      const orgId = 'org-uuid';
      const softDeletedUser: any = {
        id: 'user-inactive-id',
        fullName: 'User Old',
        email: 'inactive@skylux.vn',
        employeeCode: 'EMP1002',
        organizationId: orgId,
        status: UserStatus.INACTIVE,
        deletedAt: new Date(),
        roles: [],
      };

      mockUserRepository.findOne.mockResolvedValueOnce(softDeletedUser);
      mockUserRepository.recover.mockImplementation(async (u) => {
        u.deletedAt = null;
        return u;
      });
      mockUserRepository.save.mockImplementation(async (u) => u);

      const result = await service.create('org-uuid', {
        fullName: 'User Reactivated',
        email: 'inactive@skylux.vn',
        status: UserStatus.INACTIVE, // Requesting INACTIVE in DTO
      });

      expect(result.data.status).toBe(UserStatus.ACTIVE);
      expect(softDeletedUser.status).toBe(UserStatus.ACTIVE);
    });

    it('should return temporaryPassword equal to manual password when provided', async () => {
      const orgId = 'org-uuid';
      mockUserRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);

      const createdUser = {
        id: 'new-user-pw',
        fullName: 'Manual PW User',
        email: 'manualpw@skylux.vn',
        employeeCode: 'EMP005',
        organizationId: orgId,
      };
      mockUserRepository.create.mockReturnValue(createdUser);
      mockUserRepository.save.mockResolvedValue(createdUser);

      const result = await service.create(orgId, {
        fullName: 'Manual PW User',
        email: 'manualpw@skylux.vn',
        password: 'CustomSecret@123',
      });

      expect(result.data.temporaryPassword).toBe('CustomSecret@123');
    });

    it('should throw ConflictException if employeeCode exists in organization', async () => {
      mockUserRepository.findOne
        .mockResolvedValueOnce(null) // email ok
        .mockResolvedValueOnce({ id: 'existing-id' }); // code conflict

      await expect(
        service.create('org-uuid', {
          fullName: 'Test',
          email: 'new@skylux.vn',
          employeeCode: 'EMP001',
        }),
      ).rejects.toThrow(ConflictException);

      expect(mockUserRepository.findOne).toHaveBeenLastCalledWith({
        where: { employeeCode: 'EMP001', organizationId: 'org-uuid' },
        withDeleted: true,
      });
    });

    it('should allow same employeeCode in different organizations', async () => {
      mockUserRepository.findOne
        .mockResolvedValueOnce(null) // email ok
        .mockResolvedValueOnce(null); // code check in org-2 -> ok

      const createdUserOrg2 = {
        id: 'user-org2',
        fullName: 'Org2 User',
        email: 'org2@skylux.vn',
        employeeCode: 'EMP001',
        organizationId: 'org-2',
        passwordHash: 'hashed',
      };
      mockUserRepository.create.mockReturnValue(createdUserOrg2);
      mockUserRepository.save.mockResolvedValue(createdUserOrg2);

      const result = await service.create('org-2', {
        fullName: 'Org2 User',
        email: 'org2@skylux.vn',
        employeeCode: 'EMP001',
      });

      expect(mockUserRepository.findOne).toHaveBeenNthCalledWith(2, {
        where: { employeeCode: 'EMP001', organizationId: 'org-2' },
        withDeleted: true,
      });
      expect(result.data.employeeCode).toBe('EMP001');
    });

    it('should catch 23505 unique constraint error and rethrow ConflictException', async () => {
      mockUserRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);

      mockUserRepository.create.mockReturnValue({ email: 'race@skylux.vn' });
      mockUserRepository.save.mockRejectedValueOnce({
        code: '23505',
        detail: 'Key (email)=(race@skylux.vn) already exists.',
      });

      await expect(
        service.create('org-uuid', {
          fullName: 'Race Condition User',
          email: 'race@skylux.vn',
        }),
      ).rejects.toThrow(
        new ConflictException(
          'Email "race@skylux.vn" đã tồn tại trong hệ thống',
        ),
      );
    });

    it('should catch 23505 unique constraint error on phone and rethrow ConflictException for phone', async () => {
      mockUserRepository.findOne
        .mockResolvedValueOnce(null) // email ok
        .mockResolvedValueOnce(null) // phone ok
        .mockResolvedValueOnce(null); // code ok

      mockUserRepository.create.mockReturnValue({
        email: 'race2@skylux.vn',
        phone: '0912345678',
      });
      mockUserRepository.save.mockRejectedValueOnce({
        code: '23505',
        detail: 'Key (phone)=(0912345678) already exists.',
      });

      await expect(
        service.create('org-uuid', {
          fullName: 'Race Condition Phone',
          email: 'race2@skylux.vn',
          phone: '0912345678',
        }),
      ).rejects.toThrow(
        new ConflictException(
          'Số điện thoại "0912345678" đã tồn tại trong hệ thống',
        ),
      );
    });

    it('should throw BadRequestException if department does not belong to organization', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);
      mockDepartmentRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create('org-uuid', {
          fullName: 'Test',
          email: 'new@skylux.vn',
          departmentId: 'invalid-dept',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if roles do not belong to organization', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);
      mockRoleRepository.find.mockResolvedValue([]); // found 0 instead of 1

      await expect(
        service.create('org-uuid', {
          fullName: 'Test',
          email: 'new@skylux.vn',
          roleIds: ['invalid-role'],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('update (API-USERS-004)', () => {
    it('should update user successfully', async () => {
      const orgId = 'org-uuid';
      const userId = 'user-uuid';
      const existingUser = {
        id: userId,
        organizationId: orgId,
        fullName: 'Old Name',
        email: 'old@skylux.vn',
        employeeCode: 'EMP001',
        passwordHash: 'old-hash',
      };

      mockUserRepository.findOne.mockResolvedValueOnce(existingUser);
      mockDepartmentRepository.findOne.mockResolvedValue({
        id: 'dept-2',
        organizationId: orgId,
      });
      mockRoleRepository.find.mockResolvedValue([
        { id: 'role-2', organizationId: orgId },
      ]);
      mockUserRepository.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.update(orgId, userId, {
        fullName: 'New Name',
        departmentId: 'dept-2',
        roleIds: ['role-2'],
      });

      expect(mockUserRepository.save).toHaveBeenCalled();
      expect(result.data.fullName).toBe('New Name');
      expect((result.data as any).passwordHash).toBeUndefined();
    });

    it('should throw NotFoundException if user not found for update', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('org-uuid', 'invalid-id', { fullName: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException if updated employeeCode exists in the same organization', async () => {
      const orgId = 'org-uuid';
      const userId = 'user-uuid';
      const existingUser = {
        id: userId,
        organizationId: orgId,
        fullName: 'User Name',
        email: 'user@skylux.vn',
        employeeCode: 'EMP001',
      };

      mockUserRepository.findOne
        .mockResolvedValueOnce(existingUser) // find user
        .mockResolvedValueOnce({ id: 'another-user-id' }); // employeeCode check conflict

      await expect(
        service.update(orgId, userId, {
          employeeCode: 'EMP002',
        }),
      ).rejects.toThrow(ConflictException);

      expect(mockUserRepository.findOne).toHaveBeenLastCalledWith({
        where: { employeeCode: 'EMP002', organizationId: orgId },
      });
    });
  });

  describe('lockUser (API-USERS-005)', () => {
    it('should lock user status and revoke all sessions', async () => {
      const orgId = 'org-uuid';
      const userId = 'user-uuid';
      const mockUser = {
        id: userId,
        organizationId: orgId,
        status: UserStatus.ACTIVE,
        passwordHash: 'secret',
      };
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockUserRepository.save.mockResolvedValue({
        ...mockUser,
        status: UserStatus.LOCKED,
      });
      mockRefreshTokenRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.lockUser(orgId, userId);

      expect(mockUserRepository.findOne).toHaveBeenCalledWith({
        where: { id: userId, organizationId: orgId },
        relations: { department: true, roles: true },
      });
      expect(mockUserRepository.save).toHaveBeenCalled();
      expect(mockRefreshTokenRepository.update).toHaveBeenCalledWith(
        { userId, isRevoked: false },
        { isRevoked: true },
      );
      expect(result.message).toContain('Đã khóa tài khoản');
      expect((result.data as any).passwordHash).toBeUndefined();
    });

    it('should throw NotFoundException if user not found', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);
      await expect(
        service.lockUser('org-uuid', 'invalid-uuid'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('unlockUser (API-USERS-006)', () => {
    it('should unlock user status to ACTIVE', async () => {
      const orgId = 'org-uuid';
      const userId = 'user-uuid';
      const mockUser = {
        id: userId,
        organizationId: orgId,
        status: UserStatus.LOCKED,
        passwordHash: 'secret',
      };
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockUserRepository.save.mockResolvedValue({
        ...mockUser,
        status: UserStatus.ACTIVE,
      });

      const result = await service.unlockUser(orgId, userId);

      expect(mockUserRepository.findOne).toHaveBeenCalledWith({
        where: { id: userId, organizationId: orgId },
        relations: { department: true, roles: true },
      });
      expect(mockUserRepository.save).toHaveBeenCalled();
      expect(result.message).toContain('Đã mở khóa tài khoản');
      expect((result.data as any).passwordHash).toBeUndefined();
    });

    it('should throw NotFoundException if user not found', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);
      await expect(
        service.unlockUser('org-uuid', 'invalid-uuid'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove (API-USERS-007)', () => {
    it('should revoke tokens and softRemove user', async () => {
      const orgId = 'org-uuid';
      const userId = 'user-uuid';
      const mockUser = { id: userId, organizationId: orgId };
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockRefreshTokenRepository.update.mockResolvedValue({ affected: 1 });
      mockUserRepository.softRemove.mockResolvedValue(mockUser);

      const result = await service.remove(orgId, userId);

      expect(mockRefreshTokenRepository.update).toHaveBeenCalledWith(
        { userId, isRevoked: false },
        { isRevoked: true },
      );
      expect(mockUserRepository.softRemove).toHaveBeenCalledWith(mockUser);
      expect(result.data.deleted).toBe(true);
    });

    it('should defensively detach user.roles before softRemove to prevent cascading role deletion', async () => {
      const orgId = 'org-uuid';
      const userId = 'user-uuid';
      const mockRoles = [{ id: 'role-sales', code: 'SALES', name: 'Sales' }];
      const mockUser: any = {
        id: userId,
        organizationId: orgId,
        roles: [...mockRoles],
        authVersion: 1,
      };
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockRefreshTokenRepository.update.mockResolvedValue({ affected: 1 });
      mockUserRepository.save.mockResolvedValue(mockUser);
      mockUserRepository.softRemove.mockImplementation(async (target: any) => {
        expect(target.roles).toEqual([]);
        return target;
      });

      const result = await service.remove(orgId, userId);

      expect(mockUserRepository.softRemove).toHaveBeenCalled();
      expect(result.data.deleted).toBe(true);
    });

    it('should throw NotFoundException if user not found for deletion', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);
      await expect(service.remove('org-uuid', 'invalid-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('assignRoles (API-RBAC-006)', () => {
    it('should assign valid roles to user successfully', async () => {
      const userId = 'user-uuid';
      const orgId = 'org-uuid';
      const mockUser = { id: userId, organizationId: orgId, roles: [] };
      const mockRoles = [
        { id: 'role1', organizationId: orgId, code: 'SALES' },
        { id: 'role2', organizationId: orgId, code: 'OPERATOR' },
      ];
      const dto = { roleIds: ['role1', 'role2'] };

      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockRoleRepository.find.mockResolvedValue(mockRoles);
      mockUserRepository.save.mockResolvedValue({
        ...mockUser,
        roles: mockRoles,
      });

      const result = await service.assignRoles(userId, dto, orgId);

      expect(mockUserRepository.findOne).toHaveBeenCalledWith({
        where: { id: userId, organizationId: orgId },
        relations: { department: true, roles: true },
      });
      expect(mockRoleRepository.find).toHaveBeenCalled();
      expect(mockUserRepository.save).toHaveBeenCalled();
      expect(result).toEqual({
        message: 'Gán vai trò cho nhân viên thành công',
      });
      expect(mockRedisService.del).toHaveBeenCalledWith(
        'user:auth-meta:user-uuid',
      );
    });
  });

  describe('Security Cache Invalidation (0ms Realtime Revocation)', () => {
    const userId = 'user-uuid-sec';
    const orgId = 'org-uuid-sec';

    it('lockUser invalidates user auth-meta in Redis', async () => {
      const mockUser = {
        id: userId,
        organizationId: orgId,
        status: UserStatus.ACTIVE,
      };
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockUserRepository.save.mockResolvedValue({
        ...mockUser,
        status: UserStatus.LOCKED,
      });
      mockRefreshTokenRepository.update.mockResolvedValue({ affected: 1 });

      await service.lockUser(orgId, userId);

      expect(mockRedisService.del).toHaveBeenCalledWith(
        `user:auth-meta:${userId}`,
      );
    });

    it('unlockUser invalidates user auth-meta in Redis', async () => {
      const mockUser = {
        id: userId,
        organizationId: orgId,
        status: UserStatus.LOCKED,
      };
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockUserRepository.save.mockResolvedValue({
        ...mockUser,
        status: UserStatus.ACTIVE,
      });

      await service.unlockUser(orgId, userId);

      expect(mockRedisService.del).toHaveBeenCalledWith(
        `user:auth-meta:${userId}`,
      );
    });

    it('remove invalidates user auth-meta in Redis', async () => {
      const mockUser = { id: userId, organizationId: orgId };
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockRefreshTokenRepository.update.mockResolvedValue({ affected: 1 });
      mockUserRepository.softRemove.mockResolvedValue(mockUser);

      await service.remove(orgId, userId);

      expect(mockRedisService.del).toHaveBeenCalledWith(
        `user:auth-meta:${userId}`,
      );
    });

    it('update invalidates user auth-meta in Redis', async () => {
      const mockUser = {
        id: userId,
        organizationId: orgId,
        fullName: 'Old Name',
      };
      mockUserRepository.findOne.mockResolvedValue(mockUser);
      mockUserRepository.save.mockResolvedValue({
        ...mockUser,
        fullName: 'New Name',
      });

      await service.update(orgId, userId, { fullName: 'New Name' });

      expect(mockRedisService.del).toHaveBeenCalledWith(
        `user:auth-meta:${userId}`,
      );
    });
  });

  describe('Generated Temporary Passwords & Forced First-Login Rotation (Ticket 05)', () => {
    it('generates unique strong temporary passwords (never SkyLux@123) and flags mustChangePassword on create without password', async () => {
      const orgId = 'org-uuid';
      mockUserRepository.findOne.mockResolvedValue(null);
      mockUserRepository.create.mockImplementation((entityData: any) => ({
        id: `user-${Math.random().toString(36).slice(2, 8)}`,
        ...entityData,
      }));
      mockUserRepository.save.mockImplementation((u: any) =>
        Promise.resolve(u),
      );

      const res1 = await service.create(orgId, {
        fullName: 'Staff One',
        email: 'staff1@skylux.vn',
      });
      const res2 = await service.create(orgId, {
        fullName: 'Staff Two',
        email: 'staff2@skylux.vn',
      });

      const temp1 = (res1.data as any).temporaryPassword as string;
      const temp2 = (res2.data as any).temporaryPassword as string;

      expect(typeof temp1).toBe('string');
      expect(typeof temp2).toBe('string');
      expect(temp1).not.toBe('SkyLux@123');
      expect(temp2).not.toBe('SkyLux@123');
      expect(temp1).not.toBe(temp2);
      expect(temp1.length).toBeGreaterThanOrEqual(8);
      expect(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(temp1)).toBe(true);
      expect((res1.data as any).mustChangePassword).toBe(true);
      expect((res1.data as any).passwordHash).toBeUndefined();
    });

    it('flags mustChangePassword on admin password reset during update without leaking temporaryPassword', async () => {
      const orgId = 'org-uuid';
      const userId = 'user-uuid-reset';
      const existingUser = {
        id: userId,
        organizationId: orgId,
        fullName: 'Staff Reset',
        email: 'reset@skylux.vn',
        authVersion: 1,
        mustChangePassword: false,
        passwordHash: 'old-hash',
      };
      mockUserRepository.findOne.mockResolvedValue(existingUser);
      mockUserRepository.save.mockImplementation((u: any) =>
        Promise.resolve(u),
      );
      mockRefreshTokenRepository.update.mockResolvedValue({ affected: 1 });

      const res = await service.update(orgId, userId, {
        password: 'AdminResetPass123',
      });

      expect(existingUser.mustChangePassword).toBe(true);
      expect(existingUser.authVersion).toBe(2);
      expect(mockRefreshTokenRepository.update).toHaveBeenCalledWith(
        { userId, isRevoked: false },
        { isRevoked: true },
      );
      expect((res.data as any).mustChangePassword).toBe(true);
      expect((res.data as any).temporaryPassword).toBeUndefined();
      expect((res.data as any).passwordHash).toBeUndefined();
      expect(mockRedisService.del).toHaveBeenCalledWith(
        `user:auth-meta:${userId}`,
      );
    });
  });

  describe('restoreDeletedUser security', () => {
    it('forbids CEO_ADMIN from restoring a soft-deleted CEO_ADMIN or SUPER_ADMIN account', async () => {
      mockUserRepository.findOne.mockResolvedValue({
        id: 'deleted-ceo',
        organizationId: 'org-uuid',
        deletedAt: new Date(),
        roles: [{ id: 'role-ceo', code: 'CEO_ADMIN' }],
      });

      await expect(
        service.restoreDeletedUser('org-uuid', 'deleted-ceo', {
          roles: ['CEO_ADMIN'],
          isSystem: false,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockUserRepository.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          relations: { roles: true },
          withDeleted: true,
        }),
      );
      expect(mockUserRepository.restore).not.toHaveBeenCalled();
    });

    it('forbids non-authentic SUPER_ADMIN (isSystem=false) from restoring elevated accounts', async () => {
      mockUserRepository.findOne.mockResolvedValue({
        id: 'deleted-ceo',
        organizationId: 'org-uuid',
        deletedAt: new Date(),
        roles: [{ id: 'role-ceo', code: 'CEO_ADMIN' }],
      });

      await expect(
        service.restoreDeletedUser('org-uuid', 'deleted-ceo', {
          roles: ['SUPER_ADMIN'],
          isSystem: false,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockUserRepository.restore).not.toHaveBeenCalled();
    });

    it('allows CEO_ADMIN to restore soft-deleted SALES/OPERATOR staff and authentic SUPER_ADMIN to restore CEO_ADMIN', async () => {
      mockUserRepository.findOne.mockResolvedValueOnce({
        id: 'deleted-sales',
        organizationId: 'org-uuid',
        deletedAt: new Date(),
        roles: [{ id: 'role-sales', code: 'SALES' }],
      });

      await expect(
        service.restoreDeletedUser('org-uuid', 'deleted-sales', {
          roles: ['CEO_ADMIN'],
          isSystem: false,
        }),
      ).resolves.toEqual({ restored: true });

      mockUserRepository.findOne.mockResolvedValueOnce({
        id: 'deleted-ceo',
        organizationId: 'org-uuid',
        deletedAt: new Date(),
        roles: [{ id: 'role-ceo', code: 'CEO_ADMIN' }],
      });

      await expect(
        service.restoreDeletedUser('org-uuid', 'deleted-ceo', {
          roles: ['SUPER_ADMIN'],
          isSystem: true,
        }),
      ).resolves.toEqual({ restored: true });
    });

    it('maps Postgres 23505 unique constraint violation to ConflictException during restoreDeletedUser', async () => {
      mockUserRepository.findOne.mockResolvedValueOnce({
        id: 'deleted-sales-dup',
        organizationId: 'org-uuid',
        email: 'dup@skylux.vn',
        employeeCode: 'NV001',
        deletedAt: new Date(),
        roles: [{ id: 'role-sales', code: 'SALES' }],
      });
      mockUserRepository.restore.mockRejectedValueOnce({
        code: '23505',
        constraint: 'idx_users_org_email_partial',
      });

      await expect(
        service.restoreDeletedUser('org-uuid', 'deleted-sales-dup', {
          roles: ['CEO_ADMIN'],
          isSystem: false,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });
});
