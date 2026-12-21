import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Permission } from './entities/permission.entity';
import { RolesService } from '../roles/roles.service';
import { isPlatformOnlyPermissionCode } from '../../common/constants/system-roles';

@Injectable()
export class PermissionsService {
  constructor(
    @Optional()
    private readonly rolesService?: RolesService,
    @Optional()
    @InjectRepository(Permission)
    private readonly permissionRepository?: Repository<Permission>,
  ) {}

  async findAll(includePlatform = true): Promise<Permission[]> {
    if (this.rolesService) {
      return this.rolesService.findAllPermissions(includePlatform);
    }
    if (this.permissionRepository) {
      const permissions = await this.permissionRepository.find({
        order: { module: 'ASC', code: 'ASC' },
      });
      return includePlatform
        ? permissions
        : permissions.filter(
            (permission) =>
              !isPlatformOnlyPermissionCode(permission.code) &&
              permission.module !== 'ORGANIZATION',
          );
    }
    return [];
  }
}
