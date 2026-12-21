import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  ConflictException,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DataSource, DeleteResult, Repository } from 'typeorm';
import { RolesService } from './roles.service';
import { Role } from './entities/role.entity';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { RedisService } from '../../common/redis/redis.service';

describe('RolesService', () => {
  let service: RolesService;
  let repository: jest.Mocked<Repository<Role>>;
  let mockRedisService: any;

  // Shared constants for tests
  const orgId = 'org-uuid';
  const roleId = 'role-uuid';
  const systemRole = {
    id: roleId,
    code: 'ADMIN',
    name: 'Admin',
    isSystem: true,
  } as Role;

  const mockRepository = {
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
    recover: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    softRemove: jest.fn(),
  };

  const mockEntityManager = {
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
    create: jest.fn((entity: any, data: any) => data),
    save: jest.fn(),
    query: jest.fn().mockImplementation((queryStr: string) => {
      if (queryStr.includes('SELECT "id" FROM "roles"')) {
        return [{ id: roleId }];
      }
      if (queryStr.includes('SELECT "user_id" FROM "user_roles"')) {
        return [{ user_id: 'user-1' }];
      }
      return undefined;
    }),
  };

  const mockPermissionRepo = {
    find: jest.fn(),
  };

  const mockDataSource = {
    transaction: jest.fn((cb: (em: any) => Promise<any>) =>
      cb(mockEntityManager as any),
    ),
    query: jest
      .fn()
      .mockResolvedValue([{ user_id: 'user-1' }, { user_id: 'user-2' }]),
    getRepository: jest.fn(() => mockPermissionRepo),
  };

  beforeEach(async () => {
    mockRedisService = {
      del: jest.fn().mockResolvedValue(undefined),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        {
          provide: getRepositoryToken(Role),
          useValue: mockRepository,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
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

    service = module.get<RolesService>(RolesService);
    repository = module.get<Repository<Role>>(
      getRepositoryToken(Role),
    ) as jest.Mocked<Repository<Role>>;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    const dto = {
      code: 'TEST_ROLE',
      name: 'Test Role',
      description: 'Test desc',
    };

    it('should create and save a new role', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockReturnValue({
        ...dto,
        organizationId: orgId,
        isSystem: false,
      } as Role);
      repository.save.mockResolvedValue({
        id: roleId,
        ...dto,
        organizationId: orgId,
        isSystem: false,
      } as Role);

      const result = await service.create(dto, orgId);

      expect(repository.findOne).toHaveBeenNthCalledWith(1, {
        where: { organizationId: orgId, code: dto.code },
      });
      expect(repository.findOne).toHaveBeenNthCalledWith(2, {
        where: { organizationId: orgId, code: dto.code },
        withDeleted: true,
      });
      expect(repository.create).toHaveBeenCalled();
      expect(repository.save).toHaveBeenCalled();
      expect(result).toHaveProperty('id', roleId);
    });

    it('should throw ConflictException if role code already exists in organization', async () => {
      repository.findOne.mockResolvedValue({
        id: 'existing-uuid',
        ...dto,
      } as Role);

      await expect(service.create(dto, orgId)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should physically remove a legacy soft-deleted role before reusing its code', async () => {
      const deletedRole = {
        id: roleId,
        organizationId: orgId,
        code: dto.code,
        name: 'Old name',
        description: 'Old description',
        isSystem: false,
        deletedAt: new Date(),
      } as Role;
      repository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(deletedRole);
      repository.delete.mockResolvedValue({ affected: 1 } as DeleteResult);
      repository.create.mockReturnValue({
        ...dto,
        organizationId: orgId,
        isSystem: false,
      } as Role);
      repository.save.mockResolvedValue({
        id: 'new-role-uuid',
        ...dto,
        organizationId: orgId,
        isSystem: false,
      } as Role);

      const result = await service.create(dto, orgId);

      expect(repository.delete).toHaveBeenCalledWith({
        id: roleId,
        organizationId: orgId,
      });
      expect(repository.recover).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        id: 'new-role-uuid',
        code: dto.code,
        name: dto.name,
      });
    });

    it.each(['idx_roles_org_code_partial', 'uq_roles_org_code'])(
      'should return ConflictException when the database rejects a concurrent duplicate code (%s)',
      async (constraint) => {
        repository.findOne.mockResolvedValue(null);
        repository.create.mockReturnValue({
          ...dto,
          organizationId: orgId,
        } as Role);
        repository.save.mockRejectedValue({
          code: '23505',
          constraint,
        });

        await expect(service.create(dto, orgId)).rejects.toThrow(
          ConflictException,
        );
      },
    );

    it.each([
      'SUPER_ADMIN',
      'CEO_ADMIN',
      ' super_admin ',
      'SALES',
      'OPERATOR',
      'ACCOUNTANT',
    ])(
      'rejects creating custom or reserved role with protected code %s',
      async (protectedCode) => {
        repository.findOne.mockResolvedValue(null);

        await expect(
          service.create({ code: protectedCode, name: 'Spoofed Role' }, orgId),
        ).rejects.toThrow(BadRequestException);
        expect(repository.recover).not.toHaveBeenCalled();
        expect(repository.delete).not.toHaveBeenCalled();
        expect(repository.save).not.toHaveBeenCalled();
      },
    );
  });

  describe('findAll', () => {
    it('should return all roles for organization', async () => {
      const mockRoles = [
        { id: '1', code: 'A' },
        { id: '2', code: 'B' },
      ] as Role[];
      repository.find.mockResolvedValue(mockRoles);

      const result = await service.findAll(orgId);

      expect(repository.find).toHaveBeenCalledWith({
        where: { organizationId: orgId },
        order: { isSystem: 'DESC', code: 'ASC' },
      });
      expect(result).toEqual(mockRoles);
    });
  });

  describe('findOne', () => {
    it('should return role if found', async () => {
      const mockRole = { id: roleId, code: 'ROLE' } as Role;
      repository.findOne.mockResolvedValue(mockRole);

      const result = await service.findOne(roleId, orgId);

      expect(repository.findOne).toHaveBeenCalledWith({
        where: { id: roleId, organizationId: orgId },
        relations: {
          rolePermissions: {
            permission: true,
          },
        },
      });
      expect(result).toEqual(mockRole);
    });

    it('should throw NotFoundException if role not found', async () => {
      repository.findOne.mockResolvedValue(null);
      await expect(service.findOne('invalid-id', orgId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    const existingRole = {
      id: roleId,
      code: 'OLD',
      name: 'Old Name',
      isSystem: false,
    } as Role;
    const updateDto = { name: 'New Name' };

    it('should update role fields successfully', async () => {
      repository.findOne.mockResolvedValueOnce(existingRole);
      repository.save.mockResolvedValue({
        ...existingRole,
        ...updateDto,
      });

      const result = await service.update(roleId, updateDto, orgId);

      expect(repository.save).toHaveBeenCalled();
      expect(result.name).toBe('New Name');
    });

    it('should throw BadRequestException when trying to update a system role', async () => {
      repository.findOne.mockResolvedValue(systemRole);

      await expect(
        service.update(roleId, { name: 'New Name' }, orgId),
      ).rejects.toThrow(BadRequestException);
    });

    it.each(['SUPER_ADMIN', 'CEO_ADMIN', 'SALES', 'OPERATOR', 'ACCOUNTANT'])(
      'rejects renaming a custom role to protected code %s',
      async (protectedCode) => {
        repository.findOne.mockResolvedValueOnce({ ...existingRole });

        await expect(
          service.update(roleId, { code: protectedCode }, orgId),
        ).rejects.toThrow(BadRequestException);
        expect(repository.save).not.toHaveBeenCalled();
      },
    );

    it('rejects renaming away from a protected baseline role code', async () => {
      repository.findOne.mockResolvedValueOnce({
        ...existingRole,
        code: 'SALES',
      });

      await expect(
        service.update(roleId, { code: 'CUSTOM_SALES' }, orgId),
      ).rejects.toThrow(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    const customRole = {
      id: roleId,
      code: 'CUSTOM',
      isSystem: false,
      users: [] as any[],
    } as Role;

    it('should physically delete role when no users are assigned', async () => {
      repository.findOne.mockResolvedValue(customRole);
      mockEntityManager.query.mockImplementation((queryStr: string) => {
        if (queryStr.includes('SELECT "id" FROM "roles"')) {
          return [{ id: roleId }];
        }
        if (queryStr.includes('SELECT "user_id" FROM "user_roles"')) {
          return [];
        }
        return undefined;
      });

      const result = await service.remove(roleId, orgId);

      expect(mockEntityManager.delete).toHaveBeenCalledWith(Role, {
        id: roleId,
        organizationId: orgId,
      });
      expect(result).toEqual({
        message: 'Đã xóa vĩnh viễn vai trò thành công',
      });
    });

    it('should throw BadRequestException when trying to delete system role', async () => {
      repository.findOne.mockResolvedValue(systemRole);

      await expect(service.remove(roleId, orgId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw ROLE_HAS_ASSIGNED_USERS warning when users are assigned and force is false', async () => {
      const roleWithUsers = {
        ...customRole,
        users: [{ id: 'user1' }],
      } as Role;

      repository.findOne.mockResolvedValue(roleWithUsers);
      mockEntityManager.query.mockImplementation((queryStr: string) => {
        if (queryStr.includes('SELECT "id" FROM "roles"')) {
          return [{ id: roleId }];
        }
        if (queryStr.includes('SELECT "user_id" FROM "user_roles"')) {
          return [{ user_id: 'user1' }];
        }
        return undefined;
      });

      await expect(service.remove(roleId, orgId)).rejects.toThrow(
        new BadRequestException({
          code: 'ROLE_HAS_ASSIGNED_USERS',
          message: 'Vai trò này hiện đang được gán cho 1 nhân viên.',
          details: { count: 1 },
        }),
      );
    });

    it('should clear user links and physically delete when force is true', async () => {
      const roleWithUsers = {
        ...customRole,
        users: [{ id: 'user1' }],
      } as Role;

      repository.findOne.mockResolvedValue(roleWithUsers);
      mockEntityManager.query.mockImplementation((queryStr: string) => {
        if (queryStr.includes('SELECT "id" FROM "roles"')) {
          return [{ id: roleId }];
        }
        if (queryStr.includes('SELECT assigned."user_id"')) {
          return [];
        }
        if (queryStr.includes('SELECT "user_id" FROM "user_roles"')) {
          return [{ user_id: 'user1' }];
        }
        return undefined;
      });

      const result = await service.remove(roleId, orgId, true);

      expect(mockEntityManager.query).toHaveBeenCalledWith(
        'DELETE FROM "user_roles" WHERE "role_id" = $1',
        [roleId],
      );
      expect(mockEntityManager.delete).toHaveBeenCalledWith(Role, {
        id: roleId,
        organizationId: orgId,
      });
      expect(result).toEqual({
        message: 'Đã xóa vĩnh viễn vai trò thành công',
      });
    });
  });

  describe('assignPermissions', () => {
    const customRole = { id: roleId, code: 'CUSTOM', isSystem: false } as Role;

    it('should assign role permissions inside a database transaction', async () => {
      const dto = {
        permissions: [
          { permissionId: 'p1-uuid', scope: 'ALL' as any },
          { permissionId: 'p2-uuid', scope: 'OWN' as any },
        ],
      };

      repository.findOne.mockResolvedValue(customRole);
      mockPermissionRepo.find.mockResolvedValue([
        { id: 'p1-uuid', code: 'dossier.view.own', module: 'DOSSIER' },
        { id: 'p2-uuid', code: 'customer.view', module: 'CRM' },
      ]);
      mockEntityManager.delete.mockResolvedValue({ affected: 2 });
      mockEntityManager.save.mockResolvedValue([]);

      const result = await service.assignPermissions(roleId, dto, orgId);

      expect(repository.findOne).toHaveBeenCalled();
      expect(mockDataSource.transaction).toHaveBeenCalled();
      expect(mockEntityManager.delete).toHaveBeenCalledWith(expect.anything(), {
        roleId: customRole.id,
      });
      expect(mockEntityManager.create).toHaveBeenCalledTimes(2);
      expect(mockEntityManager.save).toHaveBeenCalled();
      expect(mockEntityManager.query).toHaveBeenCalledWith(
        expect.stringContaining('SELECT "user_id" FROM "user_roles"'),
        [customRole.id],
      );
      expect(mockEntityManager.query).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE "users" SET "auth_version"'),
        [customRole.id],
      );
      expect(mockEntityManager.query).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE "refresh_tokens"'),
        [['user1']],
      );
      expect(mockRedisService.del).toHaveBeenCalledWith('user:auth-meta:user1');
      expect(result).toEqual({ message: 'Gán quyền cho vai trò thành công' });
    });

    it('blocks callers from modifying or expanding permissions on their own assigned role', async () => {
      const dto = {
        permissions: [{ permissionId: 'org-manage-perm', scope: 'ALL' as any }],
      };
      repository.findOne.mockResolvedValue(customRole);
      mockDataSource.query.mockResolvedValueOnce([{ user_id: 'user-1' }]);

      await expect(
        service.assignPermissions(roleId, dto, orgId, 'user-1'),
      ).rejects.toThrow(ForbiddenException);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('should not throw if Redis del fails when assigning permissions', async () => {
      const dto = {
        permissions: [{ permissionId: 'p1-uuid', scope: 'ALL' as any }],
      };

      repository.findOne.mockResolvedValue(customRole);
      mockPermissionRepo.find.mockResolvedValue([
        { id: 'p1-uuid', code: 'dossier.view.own', module: 'DOSSIER' },
      ]);
      mockEntityManager.delete.mockResolvedValue({ affected: 1 });
      mockEntityManager.save.mockResolvedValue([]);
      mockRedisService.del.mockRejectedValue(
        new Error('Redis connection lost'),
      );

      const result = await service.assignPermissions(roleId, dto, orgId);

      expect(result).toEqual({ message: 'Gán quyền cho vai trò thành công' });
    });

    it('should throw BadRequestException if role is system role', async () => {
      const dto = { permissions: [] };

      repository.findOne.mockResolvedValue(systemRole);

      await expect(
        service.assignPermissions(roleId, dto, orgId),
      ).rejects.toThrow(BadRequestException);
    });

    it('blocks CEO_ADMIN from assigning platform-only permissions (organization.manage / trash.organizations.*) to CEO_ADMIN or custom roles', async () => {
      const ceoRole = {
        id: 'ceo-role-id',
        code: 'CEO_ADMIN',
        isSystem: true,
      } as Role;
      repository.findOne.mockResolvedValue(ceoRole);
      mockPermissionRepo.find.mockResolvedValue([
        { id: 'p-role', code: 'role.manage', module: 'USER' },
        { id: 'p-org', code: 'organization.manage', module: 'ORGANIZATION' },
      ]);

      await expect(
        service.assignPermissions(
          'ceo-role-id',
          {
            permissions: [
              { permissionId: 'p-role', scope: 'ALL' as any },
              { permissionId: 'p-org', scope: 'ALL' as any },
            ],
          },
          orgId,
          'ceo-user',
          ['CEO_ADMIN'],
        ),
      ).rejects.toThrow(ForbiddenException);

      repository.findOne.mockResolvedValue(customRole);
      mockDataSource.query.mockResolvedValueOnce([]);
      mockPermissionRepo.find.mockResolvedValue([
        {
          id: 'p-trash-org',
          code: 'trash.organizations.restore',
          module: 'TRASH',
        },
      ]);

      await expect(
        service.assignPermissions(
          customRole.id,
          {
            permissions: [{ permissionId: 'p-trash-org', scope: 'ALL' as any }],
          },
          orgId,
          'ceo-user',
          ['CEO_ADMIN'],
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('prevents CEO_ADMIN from stripping role.manage or clearing all permissions on CEO_ADMIN role', async () => {
      const ceoRole = {
        id: 'ceo-role-id',
        code: 'CEO_ADMIN',
        isSystem: true,
      } as Role;
      repository.findOne.mockResolvedValue(ceoRole);
      mockPermissionRepo.find.mockResolvedValue([
        { id: 'p-view', code: 'dossier.view.all', module: 'DOSSIER' },
      ]);

      await expect(
        service.assignPermissions(
          'ceo-role-id',
          { permissions: [{ permissionId: 'p-view', scope: 'ALL' as any }] },
          orgId,
          'ceo-user',
          ['CEO_ADMIN'],
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.assignPermissions(
          'ceo-role-id',
          { permissions: [] },
          orgId,
          'ceo-user',
          ['CEO_ADMIN'],
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('rejects unknown permission IDs when validating against catalog', async () => {
      repository.findOne.mockResolvedValue(customRole);
      mockDataSource.query.mockResolvedValueOnce([]);
      mockPermissionRepo.find.mockResolvedValue([]);

      await expect(
        service.assignPermissions(
          customRole.id,
          {
            permissions: [
              { permissionId: 'non-existent', scope: 'ALL' as any },
            ],
          },
          orgId,
          'ceo-user',
          ['CEO_ADMIN'],
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findAllPermissions', () => {
    it('excludes platform-only permissions when includePlatform is false', async () => {
      mockPermissionRepo.find.mockResolvedValue([
        { id: '1', code: 'dossier.view.own', module: 'DOSSIER' },
        { id: '2', code: 'organization.manage', module: 'ORGANIZATION' },
        { id: '3', code: 'trash.organizations.view', module: 'TRASH' },
        { id: '4', code: 'trash.customers.view', module: 'TRASH' },
      ]);

      const tenantPerms = await service.findAllPermissions(false);
      expect(tenantPerms.map((p) => p.code)).toEqual([
        'dossier.view.own',
        'trash.customers.view',
      ]);

      const platformPerms = await service.findAllPermissions(true);
      expect(platformPerms).toHaveLength(4);
    });
  });
});
