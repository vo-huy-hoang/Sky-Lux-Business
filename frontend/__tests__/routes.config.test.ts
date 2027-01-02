import {
  getAccessibleRoutes,
  getRouteMeta,
  getActiveMenuKey,
  isPathAccessible,
  UserContext,
} from '@/lib/routes.config';

describe('routes.config - Permission-Driven Dynamic Navigation', () => {
  it('OPERATOR: includes /suppliers and excludes /customers', () => {
    const operatorCtx: UserContext = {
      roles: ['OPERATOR'],
      permissions: [
        'dashboard.operator',
        'dossier.view.all',
        'dossier.view.team',
        'dossier.update',
        'dossier.approve',
        'estimate.view',
        'estimate.update',
        'supplier.manage',
        'task.manage',
        'master_data.view',
        'import.manage',
        'document.view',
      ],
      isOperator: true,
      isSales: false,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };

    const routes = getAccessibleRoutes(operatorCtx);
    const paths = routes.map((r) => r.path);

    expect(paths).toContain('/suppliers');
    expect(paths).not.toContain('/customers');
    expect(paths).toContain('/imports');
    expect(paths).toContain('/sales');
    expect(paths).toContain('/revenue');
    expect(paths).toContain('/dashboard');
  });

  it('SALES: includes /customers and excludes /suppliers and /approvals', () => {
    const salesCtx: UserContext = {
      roles: ['SALES'],
      permissions: [
        'dashboard.sales',
        'dossier.view.own',
        'dossier.view.team',
        'dossier.create',
        'dossier.update',
        'dossier.submit',
        'estimate.create',
        'estimate.update',
        'estimate.view',
        'customer.manage',
        'task.manage',
        'master_data.view',
        'kpi.manage',
        'import.manage',
        'document.view',
      ],
      isOperator: false,
      isSales: true,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };

    const routes = getAccessibleRoutes(salesCtx);
    const paths = routes.map((r) => r.path);

    expect(paths).toContain('/customers');
    expect(paths).toContain('/imports');
    expect(paths).toContain('/dossiers');
    expect(paths).not.toContain('/suppliers');
    expect(paths).not.toContain('/approvals');
    expect(paths).not.toContain('/users');
    expect(paths).not.toContain('/settings');
  });

  it('SUPER_ADMIN: has access to full administrative suite', () => {
    const superAdminCtx: UserContext = {
      roles: ['SUPER_ADMIN'],
      permissions: ['*'],
      isOperator: false,
      isSales: false,
      isCeoAdmin: true,
      isSuperAdmin: true,
    };

    const routes = getAccessibleRoutes(superAdminCtx);
    const paths = routes.map((r) => r.path);

    expect(paths).toContain('/users');
    expect(paths).toContain('/settings');
    expect(paths).toContain('/audit-logs');
    expect(paths).toContain('/reports');
    expect(paths).toContain('/approvals');
    expect(paths).toContain('/revenue');
    expect(paths).toContain('/kpi');
  });

  it('getActiveMenuKey: highlights canonical and backward-compatible paths correctly', () => {
    expect(getActiveMenuKey('/suppliers')).toBe('/suppliers');
    expect(getActiveMenuKey('/customers')).toBe('/customers');
    expect(getActiveMenuKey('/dossiers/123-abc')).toBe('/dossiers');
    expect(getActiveMenuKey('/dashboard')).toBe('/dashboard');

    // Consolidated reporting & financial hub keys highlight /reports; /kpi is standalone
    expect(getActiveMenuKey('/reports')).toBe('/reports');
    expect(getActiveMenuKey('/revenue')).toBe('/reports');
    expect(getActiveMenuKey('/kpi')).toBe('/kpi');

    // Backward compatibility checks
    expect(getActiveMenuKey('/main/suppliers')).toBe('/suppliers');
    expect(getActiveMenuKey('/main/customers')).toBe('/customers');
    expect(getActiveMenuKey('/main/dossiers/123-abc')).toBe('/dossiers');
    expect(getActiveMenuKey('/main/dashboard')).toBe('/dashboard');
    expect(getActiveMenuKey('/main/revenue')).toBe('/reports');
    expect(getActiveMenuKey('/main/reports')).toBe('/reports');
    expect(getActiveMenuKey('/main/kpi')).toBe('/kpi');
  });

  it('getRouteMeta: provides dynamic titles based on user context', () => {
    const operatorCtx: UserContext = {
      isOperator: true,
      isSales: false,
      isCeoAdmin: false,
    };

    const meta = getRouteMeta('/dossiers', operatorCtx);
    expect(meta.title).toBe('Hồ sơ chờ xử lý');

    const salesCtx: UserContext = {
      isOperator: false,
      isSales: true,
      isCeoAdmin: false,
    };

    const salesMeta = getRouteMeta('/dossiers', salesCtx);
    expect(salesMeta.title).toBe('Hồ sơ của tôi');

    const supplierMeta = getRouteMeta('/suppliers', operatorCtx);
    expect(supplierMeta.title).toBe('Nhà cung cấp');

    // Backward compatibility check with legacy /main
    const legacyMeta = getRouteMeta('/main/dossiers', operatorCtx);
    expect(legacyMeta.title).toBe('Hồ sơ chờ xử lý');

    // Matches shared getRouteMetaPolicy prefix resolution including /organizations/new & /dossiers/[id]
    const orgNewMeta = getRouteMeta('/organizations/new', { isSuperAdmin: true });
    expect(orgNewMeta.title).toBe('Tạo doanh nghiệp mới');
    expect(orgNewMeta.icon).toBeDefined();

    const dossierDetailMeta = getRouteMeta('/dossiers/abc-123', operatorCtx);
    expect(dossierDetailMeta.title).toBe('Chi tiết hồ sơ');
    expect(dossierDetailMeta.icon).toBeUndefined();
  });

  it('isPathAccessible: allows /dossiers/[id] for OPERATOR, SALES, CEO/Admin and denies unauthorized roles', () => {
    const salesCtx: UserContext = {
      isOperator: false,
      isSales: true,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };

    const operatorCtx: UserContext = {
      isOperator: true,
      isSales: false,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };

    const ceoCtx: UserContext = {
      isOperator: false,
      isSales: false,
      isCeoAdmin: true,
      isSuperAdmin: false,
    };

    const unauthorizedCtx: UserContext = {
      isOperator: false,
      isSales: false,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };

    expect(isPathAccessible('/dossiers/dc6c0291-7bbd-4514', salesCtx)).toBe(true);
    expect(isPathAccessible('/dossiers/dc6c0291-7bbd-4514', operatorCtx)).toBe(true);
    expect(isPathAccessible('/dossiers/dc6c0291-7bbd-4514', ceoCtx)).toBe(true);
    expect(isPathAccessible('/dossiers/dc6c0291-7bbd-4514', unauthorizedCtx)).toBe(false);

    // Backward compatibility checks with /main/
    expect(isPathAccessible('/main/dossiers/dc6c0291-7bbd-4514', salesCtx)).toBe(true);
    expect(isPathAccessible('/main/dossiers/dc6c0291-7bbd-4514', unauthorizedCtx)).toBe(false);
  });

  it('isPathAccessible: allows /organizations/new ONLY for SUPER_ADMIN', () => {
    const superAdminCtx: UserContext = {
      isOperator: false,
      isSales: false,
      isCeoAdmin: false,
      isSuperAdmin: true,
    };
    const ceoCtx: UserContext = {
      isOperator: false,
      isSales: false,
      isCeoAdmin: true,
      isSuperAdmin: false,
    };
    const salesCtx: UserContext = {
      isOperator: false,
      isSales: true,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };
    const operatorCtx: UserContext = {
      isOperator: true,
      isSales: false,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };

    expect(isPathAccessible('/organizations/new', superAdminCtx)).toBe(true);
    expect(isPathAccessible('/organizations/new', ceoCtx)).toBe(false);
    expect(isPathAccessible('/organizations/new', salesCtx)).toBe(false);
    expect(isPathAccessible('/organizations/new', operatorCtx)).toBe(false);
    expect(isPathAccessible('/main/organizations/new', ceoCtx)).toBe(false);
  });

  it('CEO_ADMIN / SUPER_ADMIN: tasks route is labeled "Lịch trình điều hành"', () => {
    const ceoCtx: UserContext = {
      isOperator: false,
      isSales: false,
      isCeoAdmin: true,
      isSuperAdmin: false,
    };

    const meta = getRouteMeta('/tasks', ceoCtx);
    expect(meta.title).toBe('Lịch trình điều hành');
    expect(meta.subtitle).toBe('Theo dõi lịch trình các đoàn tour và dịch vụ toàn công ty');

    const accessible = getAccessibleRoutes(ceoCtx);
    const taskRoute = accessible.find((r) => r.path === '/tasks');
    expect(taskRoute).toBeDefined();
    expect(typeof taskRoute!.label === 'function' ? taskRoute!.label(ceoCtx) : taskRoute!.label).toBe('Lịch trình điều hành');
  });

  it('CEO_ADMIN: streamlined navigation menu with unified Financial & Reporting hub', () => {
    const ceoCtx: UserContext = {
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
      isOperator: false,
      isSales: false,
      isCeoAdmin: true,
      isSuperAdmin: false,
    };

    const routes = getAccessibleRoutes(ceoCtx).filter(
      (route) => !route.hideFromNavigationRoles?.some((role) => ceoCtx.roles?.includes(role)),
    );
    const paths = routes.map((r) => r.path);

    // Includes /kpi right between /reports and /customers, and /trash right below /profile.
    expect(paths).toEqual([
      '/dashboard',
      '/approvals',
      '/tasks',
      '/dossiers',
      '/reports',
      '/kpi',
      '/customers',
      '/imports',
      '/users',
      '/settings',
      '/audit-logs',
      '/profile',
      '/trash',
    ]);

    const reportsRoute = routes.find((r) => r.path === '/reports');
    expect(reportsRoute).toBeDefined();
    expect(typeof reportsRoute!.label === 'function' ? reportsRoute!.label(ceoCtx) : reportsRoute!.label).toBe('Báo cáo & Tài chính');

    const kpiRoute = routes.find((r) => r.path === '/kpi');
    expect(kpiRoute).toBeDefined();
    expect(typeof kpiRoute!.label === 'function' ? kpiRoute!.label(ceoCtx) : kpiRoute!.label).toBe('KPI Sales');

    // Deep-link (/revenue) remains accessible even when hidden inside the Financial Reporting hub
    expect(isPathAccessible('/revenue', ceoCtx)).toBe(true);
    expect(isPathAccessible('/kpi', ceoCtx)).toBe(true);
    expect(isPathAccessible('/reports', ceoCtx)).toBe(true);
  });

  it('SALES: includes /kpi as "KPI cá nhân" and labels /tasks as "Lịch trình & Công việc"', () => {
    const salesCtx: UserContext = {
      roles: ['SALES'],
      permissions: ['task.manage', 'kpi.view', 'dossier.view.own'],
      isOperator: false,
      isSales: true,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };

    const routes = getAccessibleRoutes(salesCtx);
    const paths = routes.map((r) => r.path);
    const taskRoute = routes.find((r) => r.path === '/tasks');
    const kpiRoute = routes.find((r) => r.path === '/kpi');

    expect(paths).toContain('/kpi');
    expect(isPathAccessible('/kpi', salesCtx)).toBe(true);
    expect(typeof taskRoute?.label === 'function' ? taskRoute.label(salesCtx) : taskRoute?.label).toBe(
      'Lịch trình & Công việc',
    );
    expect(typeof kpiRoute?.label === 'function' ? kpiRoute.label(salesCtx) : kpiRoute?.label).toBe(
      'KPI cá nhân',
    );
    expect(getActiveMenuKey('/kpi', salesCtx)).toBe('/kpi');
    expect(getActiveMenuKey('/kpi', { roles: ['CEO_ADMIN'], isCeoAdmin: true, permissions: ['*'] })).toBe(
      '/kpi',
    );
  });
});
