import {
  BASELINE_ROLE_PERMISSIONS,
  syncBaselinePermissionsForRole,
} from './baseline-role-permissions';
import { PERMISSION_CATALOG } from './permissions.catalog';
import {
  createMockEntityManager,
  createMockRepository,
} from '../../common/testing/typeorm-test-adapters';

describe('Baseline Role Permissions Catalog Integrity', () => {
  const catalogCodes = new Set(PERMISSION_CATALOG.map((p) => p.code));

  it('should define baseline permissions for SALES, OPERATOR, and CEO_ADMIN', () => {
    expect(BASELINE_ROLE_PERMISSIONS.SALES).toBeDefined();
    expect(BASELINE_ROLE_PERMISSIONS.OPERATOR).toBeDefined();
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toBeDefined();
    expect(BASELINE_ROLE_PERMISSIONS.SALES.length).toBeGreaterThan(15);
    expect(BASELINE_ROLE_PERMISSIONS.OPERATOR.length).toBeGreaterThan(15);
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN.length).toBeGreaterThan(25);
  });

  it('should guarantee dashboard.ceo is in CEO_ADMIN baseline and include tenant trash permissions (excluding organizations)', () => {
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toContain('dashboard.ceo');
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toContain('dossier.view.all');
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toContain('dossier.approve');
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toContain('approval.view');
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toContain('report.view.all');
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toContain('user.manage');
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toContain('trash.access');
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toContain(
      'trash.customers.view',
    );
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).toContain(
      'trash.customers.restore',
    );
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).not.toContain(
      'trash.organizations.view',
    );
    expect(BASELINE_ROLE_PERMISSIONS.CEO_ADMIN).not.toContain(
      'trash.organizations.restore',
    );
  });

  it('should guarantee dashboard.sales is in SALES baseline and enforce own-only dossier isolation', () => {
    expect(BASELINE_ROLE_PERMISSIONS.SALES).toContain('dashboard.sales');
    expect(BASELINE_ROLE_PERMISSIONS.SALES).toContain('dossier.view.own');
    expect(BASELINE_ROLE_PERMISSIONS.SALES).toContain('customer.view');
    expect(BASELINE_ROLE_PERMISSIONS.SALES).toContain('customer.edit');
    expect(BASELINE_ROLE_PERMISSIONS.SALES).toContain('import.manage');
    expect(BASELINE_ROLE_PERMISSIONS.SALES).not.toContain('dossier.view.team');
    expect(BASELINE_ROLE_PERMISSIONS.SALES).not.toContain('dossier.view.all');
    expect(BASELINE_ROLE_PERMISSIONS.SALES).not.toContain('approval.view');
  });

  it('should guarantee dashboard.operator is in OPERATOR baseline', () => {
    expect(BASELINE_ROLE_PERMISSIONS.OPERATOR).toContain('dashboard.operator');
    expect(BASELINE_ROLE_PERMISSIONS.OPERATOR).toContain('dossier.view.all');
    expect(BASELINE_ROLE_PERMISSIONS.OPERATOR).toContain('approval.view');
    expect(BASELINE_ROLE_PERMISSIONS.OPERATOR).toContain('supplier.view');
    expect(BASELINE_ROLE_PERMISSIONS.OPERATOR).toContain('supplier.edit');
  });

  it('should keep dossier.view.team in PERMISSION_CATALOG for optional custom roles', () => {
    expect(catalogCodes.has('dossier.view.team')).toBe(true);
  });

  it('all baseline codes must exist in the canonical PERMISSION_CATALOG', () => {
    for (const codes of Object.values(BASELINE_ROLE_PERMISSIONS)) {
      for (const code of codes) {
        expect(catalogCodes.has(code)).toBe(true);
      }
    }
  });

  it('does not query repositories when role has no baseline permissions', async () => {
    const manager = createMockEntityManager();

    await syncBaselinePermissionsForRole(manager, {
      id: 'r-custom',
      code: 'CUSTOM_ROLE',
    });

    expect(manager.getRepository).not.toHaveBeenCalled();
  });

  it('skips saving when all baseline permissions are already assigned to the role', async () => {
    const permRepo = createMockRepository({
      find: jest
        .fn()
        .mockResolvedValue([{ id: 'p-1', code: 'dashboard.sales' }]),
    });
    const rolePermRepo = createMockRepository({
      find: jest.fn().mockResolvedValue([{ permissionId: 'p-1' }]),
    });
    const manager = createMockEntityManager({
      getRepository: jest.fn((entity) => {
        if (entity.name === 'Permission') return permRepo;
        if (entity.name === 'RolePermission') return rolePermRepo;
        return createMockRepository();
      }),
    });

    await syncBaselinePermissionsForRole(manager, {
      id: 'r-1',
      code: 'SALES',
    });

    expect(rolePermRepo.save).not.toHaveBeenCalled();
  });

  it('should sync missing baseline permissions when repos are fully mocked', async () => {
    const mockPermissions = [
      { id: 'p-1', code: 'dashboard.sales' },
      { id: 'p-2', code: 'dossier.view.own' },
    ];
    const permRepo = createMockRepository({
      find: jest.fn().mockResolvedValue(mockPermissions),
    });
    const rolePermRepo = createMockRepository({
      find: jest.fn().mockResolvedValue([{ permissionId: 'p-1' }]),
      create: jest.fn((val: unknown) => val),
      save: jest.fn().mockResolvedValue([]),
    });

    const manager = createMockEntityManager({
      getRepository: jest.fn((entity) => {
        if (entity.name === 'Permission') return permRepo;
        if (entity.name === 'RolePermission') return rolePermRepo;
        return createMockRepository();
      }),
    });

    await syncBaselinePermissionsForRole(manager, {
      id: 'r-1',
      code: 'SALES',
    });

    expect(permRepo.find).toHaveBeenCalled();
    expect(rolePermRepo.find).toHaveBeenCalled();
    expect(rolePermRepo.save).toHaveBeenCalledWith([
      expect.objectContaining({
        roleId: 'r-1',
        permissionId: 'p-2',
      }),
    ]);
  });
});
