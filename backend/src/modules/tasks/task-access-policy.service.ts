import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { hasPermission } from '../../common/utils/permission.util';

export interface TaskAccessSubject {
  id: string;
  organizationId: string;
  assignedTo?: string | null;
  createdBy?: string | null;
  assignee?: { organizationId?: string; departmentId?: string | null } | null;
  creator?: { organizationId?: string; departmentId?: string | null } | null;
}

@Injectable()
export class TaskAccessPolicyService {
  isAdmin(user: CurrentUserPayload): boolean {
    const roles = user.roles || [];
    const permissions = user.permissions || [];
    return (
      roles.includes('SUPER_ADMIN') ||
      roles.includes('CEO_ADMIN') ||
      roles.includes('DIRECTOR') ||
      roles.includes('ADMIN') ||
      permissions.includes('*') ||
      permissions.includes('task.manage.all') ||
      permissions.includes('dossier.manage.all')
    );
  }

  hasViewAllAccess(user: CurrentUserPayload): boolean {
    const permissions = user.permissions || [];
    return this.isAdmin(user) || hasPermission(permissions, 'task.view.all');
  }

  canAssignCrossUser(user: CurrentUserPayload): boolean {
    const permissions = user.permissions || [];
    return (
      this.isAdmin(user) ||
      hasPermission(permissions, 'task.assign') ||
      hasPermission(permissions, 'user.manage') ||
      (hasPermission(permissions, 'kpi.manage') &&
        hasPermission(permissions, 'kpi.view.all'))
    );
  }

  assertCanAssignToUser(
    user: CurrentUserPayload,
    assignedTo?: string | null,
  ): void {
    if (assignedTo && assignedTo !== user.id && !this.canAssignCrossUser(user)) {
      throw new ForbiddenException(
        'Bạn không có quyền giao công việc cho nhân sự khác',
      );
    }
  }

  canViewTask(
    user: CurrentUserPayload,
    task?: TaskAccessSubject | null,
  ): boolean {
    if (!task || task.organizationId !== user.organizationId) {
      return false;
    }

    const permissions = user.permissions || [];
    if (!this.isAdmin(user) && !hasPermission(permissions, 'task.view')) {
      return false;
    }

    if (this.hasViewAllAccess(user)) {
      return true;
    }

    if (task.assignedTo === user.id || task.createdBy === user.id) {
      return true;
    }

    const canViewTeam =
      hasPermission(permissions, 'task.view.team') ||
      hasPermission(permissions, 'dossier.view.team');
    if (canViewTeam && user.departmentId) {
      const sameOrgAssignee =
        !task.assignee?.organizationId ||
        task.assignee.organizationId === user.organizationId;
      const sameOrgCreator =
        !task.creator?.organizationId ||
        task.creator.organizationId === user.organizationId;
      if (
        (sameOrgAssignee && task.assignee?.departmentId === user.departmentId) ||
        (sameOrgCreator && task.creator?.departmentId === user.departmentId)
      ) {
        return true;
      }
    }

    return false;
  }

  assertCanView<T extends TaskAccessSubject>(
    user: CurrentUserPayload,
    task: T | null | undefined,
    taskId: string,
  ): T {
    if (!this.canViewTask(user, task)) {
      throw new NotFoundException(
        `Không tìm thấy công việc với ID "${taskId}"`,
      );
    }
    return task!;
  }

  assertCanMutate<T extends TaskAccessSubject>(
    user: CurrentUserPayload,
    task: T | null | undefined,
    taskId: string,
  ): T {
    const visibleTask = this.assertCanView(user, task, taskId);
    if (this.isAdmin(user)) {
      return visibleTask;
    }

    const permissions = user.permissions || [];
    const isParticipant =
      visibleTask.assignedTo === user.id || visibleTask.createdBy === user.id;

    if (!hasPermission(permissions, 'task.manage') || !isParticipant) {
      throw new ForbiddenException(
        'Bạn không có quyền chỉnh sửa công việc này',
      );
    }

    return visibleTask;
  }

  assertCanDelete<T extends TaskAccessSubject>(
    user: CurrentUserPayload,
    task: T | null | undefined,
    taskId: string,
  ): T {
    const visibleTask = this.assertCanView(user, task, taskId);
    if (this.isAdmin(user)) {
      return visibleTask;
    }

    const permissions = user.permissions || [];
    const isCreator = visibleTask.createdBy === user.id;
    const isLegacySelfAssigned =
      !visibleTask.createdBy && visibleTask.assignedTo === user.id;

    if (
      !hasPermission(permissions, 'task.manage') ||
      (!isCreator && !isLegacySelfAssigned)
    ) {
      throw new ForbiddenException(
        'Chỉ người tạo công việc hoặc Ban Giám đốc mới có quyền xóa công việc này',
      );
    }

    return visibleTask;
  }

  assertCanApproveExtension<T extends TaskAccessSubject>(
    user: CurrentUserPayload,
    task: T | null | undefined,
    taskId: string,
  ): T {
    const visibleTask = this.assertCanView(user, task, taskId);
    const permissions = user.permissions || [];
    if (
      this.isAdmin(user) ||
      hasPermission(permissions, 'task.extension.approve')
    ) {
      return visibleTask;
    }

    throw new ForbiddenException(
      'Chỉ Ban Giám đốc hoặc quản lý có thẩm quyền mới được duyệt gia hạn thời hạn công việc',
    );
  }

  applyVisibilityScope<T extends ObjectLiteral>(
    queryBuilder: SelectQueryBuilder<T>,
    taskAlias: string,
    user: CurrentUserPayload,
    options?: {
      assigneeAlias?: string;
      creatorAlias?: string;
    },
  ): SelectQueryBuilder<T> {
    const permissions = user.permissions || [];
    if (!this.isAdmin(user) && !hasPermission(permissions, 'task.view')) {
      queryBuilder.andWhere('1 = 0');
      return queryBuilder;
    }

    if (this.hasViewAllAccess(user)) {
      return queryBuilder;
    }

    const visibilityClauses: string[] = [
      `${taskAlias}.assignedTo = :taskPolicyUserId`,
      `${taskAlias}.createdBy = :taskPolicyUserId`,
    ];
    const visibilityParams: Record<string, string> = {
      taskPolicyUserId: user.id,
    };

    const canViewTeam =
      hasPermission(permissions, 'task.view.team') ||
      hasPermission(permissions, 'dossier.view.team');
    if (canViewTeam && user.departmentId) {
      let assigneeAlias = options?.assigneeAlias;
      let creatorAlias = options?.creatorAlias;

      if (!assigneeAlias) {
        assigneeAlias = `${taskAlias}PolicyAssignee`;
        queryBuilder.leftJoin(
          `${taskAlias}.assignee`,
          assigneeAlias,
          `${assigneeAlias}.organizationId = ${taskAlias}.organizationId`,
        );
      }
      if (!creatorAlias) {
        creatorAlias = `${taskAlias}PolicyCreator`;
        queryBuilder.leftJoin(
          `${taskAlias}.creator`,
          creatorAlias,
          `${creatorAlias}.organizationId = ${taskAlias}.organizationId`,
        );
      }

      visibilityClauses.push(
        `${assigneeAlias}.departmentId = :taskPolicyDepartmentId`,
        `${creatorAlias}.departmentId = :taskPolicyDepartmentId`,
      );
      visibilityParams.taskPolicyDepartmentId = user.departmentId;
    }

    queryBuilder.andWhere(
      `(${visibilityClauses.join(' OR ')})`,
      visibilityParams,
    );

    return queryBuilder;
  }
}
