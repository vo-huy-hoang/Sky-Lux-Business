import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Optional,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { Role } from './entities/role.entity';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { AssignPermissionsDto } from './dto/assign-permissions.dto';
import { RolePermission } from '../permissions/entities/role-permission.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { RoleScope } from '../../common/enums';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  AuditAction,
  AuditEntityType,
} from '../audit-logs/audit-event.constants';
import { RedisService } from '../../common/redis/redis.service';
import { AuthSessionStore } from '../auth/auth-session.store';
import { syncBaselinePermissionsForRole } from '../../database/bootstrap/baseline-role-permissions';
import {
  isAuthenticSystemRole,
  isPlatformOnlyPermissionCode,
  isProtectedBaselineRoleCode,
  isReservedSystemRoleCode,
  normalizeRoleCode,
} from '../../common/constants/system-roles';

@Injectable()
export class RolesService {
  private readonly logger = new Logger(RolesService.name);
  private authSessionStore: AuthSessionStore;

  constructor(
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    @Optional()
    private readonly redisService?: RedisService,
    @Optional()
    authSessionStore?: AuthSessionStore,
  ) {
    this.authSessionStore =
      authSessionStore ??
      new AuthSessionStore(this.dataSource, this.redisService);
  }

  async create(
    createRoleDto: CreateRoleDto,
    organizationId: string,
    actorUserId?: string,
  ): Promise<Role> {
    const normalizedCode = normalizeRoleCode(createRoleDto.code);
    if (isReservedSystemRoleCode(normalizedCode)) {
      throw new BadRequestException(
        `Mã vai trò "${normalizedCode}" thuộc vai trò hệ thống được bảo vệ và không thể tạo thủ công`,
      );
    }

    const existingRole = await this.roleRepository.findOne({
      where: { organizationId, code: normalizedCode },
    });

    if (existingRole && !existingRole.deletedAt) {
      throw new ConflictException(
        `Mã vai trò "${normalizedCode}" đã tồn tại trong tổ chức`,
      );
    }

    if (isProtectedBaselineRoleCode(normalizedCode)) {
      throw new BadRequestException(
        `Mã vai trò "${normalizedCode}" là vai trò chuẩn hệ thống và không thể tự tạo mới`,
      );
    }

    const legacyDeletedRole = await this.roleRepository.findOne({
      where: { organizationId, code: normalizedCode },
      withDeleted: true,
    });
    if (legacyDeletedRole?.deletedAt) {
      // Remove legacy soft-deleted roles left by older app versions instead of
      // unexpectedly restoring a role that was previously deleted.
      await this.roleRepository.delete({
        id: legacyDeletedRole.id,
        organizationId,
      });
    }

    const role = this.roleRepository.create({
      ...createRoleDto,
      code: normalizedCode,
      organizationId,
      isSystem: false,
    });

    let savedRole: Role;
    try {
      savedRole = await this.roleRepository.save(role);
      await this.ensureBaselinePermissionsForRole(savedRole);
    } catch (error: any) {
      // The unique constraint is the final guard against concurrent create requests.
      if (
        error?.code === '23505' &&
        (error?.constraint === 'idx_roles_org_code_partial' ||
          error?.constraint === 'uq_roles_org_code')
      ) {
        throw new ConflictException(
          `Mã vai trò "${normalizedCode}" đã tồn tại trong tổ chức`,
        );
      }
      throw error;
    }
    await this.auditLogsService.record({
      organizationId,
      actorUserId,
      action: AuditAction.ROLE_CREATED,
      entityType: AuditEntityType.ROLE,
      entityId: savedRole.id,
      afterData: this.auditSnapshot(savedRole),
    });
    return savedRole;
  }

  async findAll(organizationId: string): Promise<Role[]> {
    return this.roleRepository.find({
      where: { organizationId },
      order: { isSystem: 'DESC', code: 'ASC' },
    });
  }

  async findOne(id: string, organizationId: string): Promise<Role> {
    const role = await this.roleRepository.findOne({
      where: { id, organizationId },
      relations: {
        rolePermissions: {
          permission: true,
        },
      },
    });

    if (!role) {
      throw new NotFoundException(`Không tìm thấy vai trò với ID "${id}"`);
    }

    return role;
  }

  async update(
    id: string,
    updateRoleDto: UpdateRoleDto,
    organizationId: string,
    actorUserId?: string,
  ): Promise<Role> {
    const role = await this.findOne(id, organizationId);
    const beforeData = this.auditSnapshot(role);
    if (role.isSystem) {
      throw new BadRequestException(
        'Không thể chỉnh sửa vai trò mặc định của hệ thống',
      );
    }

    if (updateRoleDto.code !== undefined) {
      const normalizedNextCode = normalizeRoleCode(updateRoleDto.code);
      if (isReservedSystemRoleCode(normalizedNextCode)) {
        throw new BadRequestException(
          `Không thể đổi mã sang vai trò hệ thống được bảo vệ "${normalizedNextCode}"`,
        );
      }
      if (normalizedNextCode !== normalizeRoleCode(role.code)) {
        if (
          isProtectedBaselineRoleCode(normalizedNextCode) ||
          isProtectedBaselineRoleCode(role.code)
        ) {
          throw new BadRequestException(
            'Không thể đổi mã vai trò chuẩn mặc định của hệ thống',
          );
        }
        const exists = await this.roleRepository.findOne({
          where: { organizationId, code: normalizedNextCode },
        });
        if (exists && exists.id !== id) {
          throw new ConflictException(
            `Mã vai trò "${normalizedNextCode}" đã tồn tại trong tổ chức`,
          );
        }
      }
      updateRoleDto = { ...updateRoleDto, code: normalizedNextCode };
    }

    Object.assign(role, updateRoleDto);
    const savedRole = await this.roleRepository.save(role);
    await this.auditLogsService.record({
      organizationId,
      actorUserId,
      action: AuditAction.ROLE_UPDATED,
      entityType: AuditEntityType.ROLE,
      entityId: id,
      beforeData,
      afterData: this.auditSnapshot(savedRole),
    });
    return savedRole;
  }

  async remove(
    id: string,
    organizationId: string,
    force?: boolean,
    actorUserId?: string,
  ): Promise<{ message: string }> {
    const role = await this.roleRepository.findOne({
      where: { id, organizationId },
    });

    if (!role) {
      throw new NotFoundException(`Không tìm thấy vai trò với ID "${id}"`);
    }

    if (role.isSystem) {
      throw new BadRequestException(
        'Không thể xóa vai trò mặc định của hệ thống',
      );
    }

    const beforeData = this.auditSnapshot(role);
    const affectedUserIds = await this.dataSource.transaction(
      async (manager) => {
        // Lock the role row so another request cannot assign this role while its
        // user links are being checked and removed.
        const lockedRoleRows: Array<{ id: string }> = await manager.query(
          `SELECT "id" FROM "roles"
         WHERE "id" = $1 AND "organization_id" = $2 AND "deleted_at" IS NULL
         FOR UPDATE`,
          [id, organizationId],
        );
        if (!lockedRoleRows?.length) {
          throw new NotFoundException(`Không tìm thấy vai trò với ID "${id}"`);
        }

        const assignedUsers: Array<{ user_id: string }> = await manager.query(
          `SELECT "user_id" FROM "user_roles" WHERE "role_id" = $1 FOR UPDATE`,
          [id],
        );
        const assignedCount = assignedUsers?.length ?? 0;

        if (assignedCount > 0 && !force) {
          throw new BadRequestException({
            code: 'ROLE_HAS_ASSIGNED_USERS',
            message: `Vai trò này hiện đang được gán cho ${assignedCount} nhân viên.`,
            details: { count: assignedCount },
          });
        }

        if (force && assignedCount > 0) {
          const rolelessUsers: Array<{ user_id: string }> = await manager.query(
            `SELECT assigned."user_id"
           FROM "user_roles" assigned
           WHERE assigned."role_id" = $1
             AND NOT EXISTS (
               SELECT 1
               FROM "user_roles" other_assignment
               INNER JOIN "roles" other_role
                 ON other_role."id" = other_assignment."role_id"
                AND other_role."deleted_at" IS NULL
               WHERE other_assignment."user_id" = assigned."user_id"
                 AND other_assignment."role_id" <> $1
             )
           FOR UPDATE OF assigned`,
            [id],
          );

          if (rolelessUsers?.length) {
            throw new BadRequestException({
              code: 'ROLE_WOULD_LEAVE_USERS_ROLELESS',
              message: `Không thể xóa: ${rolelessUsers.length} nhân viên chỉ đang có vai trò này. Hãy gán vai trò khác trước.`,
              details: { count: rolelessUsers.length },
            });
          }
        }

        // Revoke credentials before removing assignments. Run the DB updates in
        // this transaction, then clear Redis after commit to avoid stale cache.
        const userIds = force
          ? await this.authSessionStore.bumpAuthVersionForRole(id, manager)
          : [];

        await manager.query(`DELETE FROM "user_roles" WHERE "role_id" = $1`, [
          id,
        ]);
        await manager.delete(RolePermission, { roleId: id });
        const deletion = await manager.delete(Role, { id, organizationId });
        if (!deletion.affected) {
          throw new NotFoundException(`Không tìm thấy vai trò với ID "${id}"`);
        }

        return userIds;
      },
    );

    await this.authSessionStore.invalidateCache(affectedUserIds);

    await this.auditLogsService.record({
      organizationId,
      actorUserId,
      action: AuditAction.ROLE_DELETED,
      entityType: AuditEntityType.ROLE,
      entityId: id,
      beforeData,
    });

    return { message: 'Đã xóa vĩnh viễn vai trò thành công' };
  }

  async assignPermissions(
    id: string,
    assignPermissionsDto: AssignPermissionsDto,
    organizationId: string,
    actorUserId?: string,
    actorRoles: string[] = [],
    actorIsSystem = false,
  ): Promise<{ message: string }> {
    const role = await this.findOne(id, organizationId);
    const isAuthenticPlatformAdmin =
      actorIsSystem === true && actorRoles.includes('SUPER_ADMIN');
    const isCeoAdminRole = isAuthenticSystemRole(role, 'CEO_ADMIN');
    const canManageCeoAdminRole =
      isCeoAdminRole &&
      (actorRoles.includes('CEO_ADMIN') || isAuthenticPlatformAdmin);
    if (role.isSystem && !canManageCeoAdminRole) {
      throw new BadRequestException(
        'Không thể gán hoặc thay đổi quyền hạn của vai trò mặc định hệ thống',
      );
    }

    if (actorUserId) {
      const assignedInline = (role.users ?? []).some(
        (u) => u.id === actorUserId,
      );
      const memberRows: { user_id: string }[] = !assignedInline
        ? await this.dataSource.query(
            `SELECT "user_id" FROM "user_roles" WHERE "role_id" = $1 AND "user_id" = $2 LIMIT 1`,
            [role.id, actorUserId],
          )
        : [];
      const assignedInDb = (memberRows || []).some(
        (row) => row.user_id === actorUserId,
      );
      if ((assignedInline || assignedInDb) && !canManageCeoAdminRole) {
        throw new ForbiddenException(
          'Không thể tự thay đổi hoặc mở rộng quyền hạn trên vai trò đang gán cho chính bạn',
        );
      }
    }

    const deduplicatedPermissions = Array.from(
      new Map(
        (assignPermissionsDto.permissions ?? []).map((p) => [
          p.permissionId,
          p,
        ]),
      ).values(),
    );
    const uniquePermissionIds = deduplicatedPermissions.map(
      (p) => p.permissionId,
    );

    if (isCeoAdminRole && uniquePermissionIds.length === 0) {
      throw new BadRequestException(
        'Vai trò CEO_ADMIN bắt buộc phải giữ quyền quản lý vai trò (role.manage) và không thể xóa trắng quyền',
      );
    }

    const permissionRepo =
      typeof this.dataSource?.getRepository === 'function'
        ? this.dataSource.getRepository(Permission)
        : null;
    if (
      permissionRepo &&
      typeof permissionRepo.find === 'function' &&
      uniquePermissionIds.length > 0
    ) {
      const matchedPermissions = await permissionRepo.find({
        where: { id: In(uniquePermissionIds) },
      });
      if (matchedPermissions.length !== uniquePermissionIds.length) {
        throw new BadRequestException(
          'Một hoặc nhiều quyền được chọn không hợp lệ',
        );
      }

      if (
        !isAuthenticPlatformAdmin &&
        matchedPermissions.some(
          (p) =>
            isPlatformOnlyPermissionCode(p.code) || p.module === 'ORGANIZATION',
        )
      ) {
        throw new ForbiddenException(
          'Không thể gán quyền quản trị cấp nền tảng cho vai trò trong doanh nghiệp',
        );
      }

      if (
        isCeoAdminRole &&
        !matchedPermissions.some((p) => p.code === 'role.manage')
      ) {
        throw new BadRequestException(
          'Vai trò CEO_ADMIN bắt buộc phải giữ quyền quản lý vai trò (role.manage) và không thể xóa trắng quyền',
        );
      }
    }

    // Thực hiện trong Transaction để đảm bảo tính nhất quán
    const previousPermissionIds = (role.rolePermissions ?? [])
      .map((permission) => permission.permissionId)
      .sort();
    const affectedUserIds = await this.dataSource.transaction(
      async (transactionalEntityManager) => {
        // 1. Xóa toàn bộ liên kết quyền cũ của vai trò này
        await transactionalEntityManager.delete(RolePermission, {
          roleId: role.id,
        });

        // 2. Thêm mới danh sách quyền được tích chọn
        if (deduplicatedPermissions.length > 0) {
          const rolePermissions = deduplicatedPermissions.map((p) =>
            transactionalEntityManager.create(RolePermission, {
              roleId: role.id,
              permissionId: p.permissionId,
              scope: p.scope || RoleScope.ALL,
            }),
          );
          await transactionalEntityManager.save(
            RolePermission,
            rolePermissions,
          );
        }

        return this.authSessionStore.bumpAuthVersionForRole(
          role.id,
          transactionalEntityManager,
        );
      },
    );

    if (affectedUserIds.length > 0) {
      await this.authSessionStore.invalidateCache(affectedUserIds);
    }

    await this.auditLogsService.record({
      organizationId,
      actorUserId,
      action: AuditAction.ROLE_PERMISSIONS_CHANGED,
      entityType: AuditEntityType.ROLE,
      entityId: id,
      beforeData: { permissionIds: previousPermissionIds },
      afterData: {
        permissionIds: uniquePermissionIds.slice().sort(),
      },
    });

    return { message: 'Gán quyền cho vai trò thành công' };
  }

  /**
   * Lấy danh sách tất cả các quyền hạn hệ thống sắp xếp theo module và mã quyền.
   */
  async findAllPermissions(includePlatform = true): Promise<Permission[]> {
    const permissions = await this.dataSource.getRepository(Permission).find({
      order: { module: 'ASC', code: 'ASC' },
    });
    if (includePlatform) {
      return permissions;
    }
    return permissions.filter(
      (permission) =>
        !isPlatformOnlyPermissionCode(permission.code) &&
        permission.module !== 'ORGANIZATION',
    );
  }

  async ensureBaselinePermissionsForRole(role: Role): Promise<void> {
    if (!this.dataSource?.manager) return;
    await syncBaselinePermissionsForRole(this.dataSource.manager, role);
  }

  private auditSnapshot(role: Role): Record<string, unknown> {
    return {
      code: role.code,
      name: role.name,
      description: role.description ?? null,
      isSystem: role.isSystem,
      permissionIds: (role.rolePermissions ?? [])
        .map((permission) => permission.permissionId)
        .sort(),
    };
  }
}
