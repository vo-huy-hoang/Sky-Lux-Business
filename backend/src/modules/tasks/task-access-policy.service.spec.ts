import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { TaskAccessPolicyService } from './task-access-policy.service';

describe('TaskAccessPolicyService', () => {
  let policy: TaskAccessPolicyService;

  const orgA = 'org-a-uuid';
  const orgB = 'org-b-uuid';

  const salesA = {
    id: 'sales-a',
    organizationId: orgA,
    departmentId: 'dept-1',
    roles: ['SALES'],
    permissions: ['task.view', 'task.manage'],
  } as unknown as CurrentUserPayload;

  const salesB = {
    id: 'sales-b',
    organizationId: orgA,
    departmentId: 'dept-2',
    roles: ['SALES'],
    permissions: ['task.view', 'task.manage'],
  } as unknown as CurrentUserPayload;

  const teamLead = {
    id: 'lead-1',
    organizationId: orgA,
    departmentId: 'dept-1',
    roles: ['OPERATOR'],
    permissions: ['task.view', 'task.view.team', 'task.manage'],
  } as unknown as CurrentUserPayload;

  const ceoAdmin = {
    id: 'ceo-1',
    organizationId: orgA,
    roles: ['CEO_ADMIN'],
    permissions: ['*'],
  } as unknown as CurrentUserPayload;

  const taskOfSalesA = {
    id: 'task-a-1',
    organizationId: orgA,
    assignedTo: 'sales-a',
    createdBy: 'ceo-1',
    assignee: { departmentId: 'dept-1' },
    creator: { departmentId: 'dept-exec' },
  };

  beforeEach(() => {
    policy = new TaskAccessPolicyService();
  });

  it('allows Sales to view and mutate their own task while returning 404 anti-enumeration for colleague or cross-org tasks', () => {
    expect(policy.canViewTask(salesA, taskOfSalesA)).toBe(true);
    expect(() =>
      policy.assertCanMutate(salesA, taskOfSalesA, 'task-a-1'),
    ).not.toThrow();

    expect(policy.canViewTask(salesB, taskOfSalesA)).toBe(false);
    expect(() =>
      policy.assertCanView(salesB, taskOfSalesA, 'task-a-1'),
    ).toThrow(NotFoundException);
    expect(() =>
      policy.assertCanMutate(salesB, taskOfSalesA, 'task-a-1'),
    ).toThrow(NotFoundException);

    expect(
      policy.canViewTask(ceoAdmin, { ...taskOfSalesA, organizationId: orgB }),
    ).toBe(false);
  });

  it('supports team-scoped read visibility via task.view.team without letting Sales assign cross-user or approve extensions', () => {
    expect(policy.canViewTask(teamLead, taskOfSalesA)).toBe(true);

    expect(() => policy.assertCanAssignToUser(salesA, 'sales-b')).toThrow(
      ForbiddenException,
    );
    expect(() => policy.assertCanAssignToUser(salesA, 'sales-a')).not.toThrow();
    expect(() => policy.assertCanAssignToUser(ceoAdmin, 'sales-b')).not.toThrow();

    expect(() =>
      policy.assertCanApproveExtension(salesA, taskOfSalesA, 'task-a-1'),
    ).toThrow(ForbiddenException);
    expect(() =>
      policy.assertCanApproveExtension(ceoAdmin, taskOfSalesA, 'task-a-1'),
    ).not.toThrow();
    const extensionManager = {
      id: 'ext-mgr-1',
      organizationId: orgA,
      departmentId: 'dept-1',
      roles: ['OPERATOR'],
      permissions: ['task.view', 'task.view.team', 'task.extension.approve'],
    } as unknown as CurrentUserPayload;
    expect(() =>
      policy.assertCanApproveExtension(extensionManager, taskOfSalesA, 'task-a-1'),
    ).not.toThrow();
  });

  it('prevents assignee from deleting manager-created task while allowing creator or CEO_ADMIN', () => {
    expect(() =>
      policy.assertCanDelete(salesA, taskOfSalesA, 'task-a-1'),
    ).toThrow(ForbiddenException);
    expect(() =>
      policy.assertCanDelete(ceoAdmin, taskOfSalesA, 'task-a-1'),
    ).not.toThrow();
    expect(() =>
      policy.assertCanDelete(
        salesA,
        { ...taskOfSalesA, createdBy: 'sales-a' },
        'task-a-1',
      ),
    ).not.toThrow();
  });
});
