/**
 * Pure In-Process Unit Tests for AuthorizationPolicy & Capability Helpers.
 * Decoupled from React and Ant Design icons.
 */

import {
  hasPermission,
  isPlatformSuperAdmin,
  isExecutiveAdmin,
  hasExactRole,
  canApproveDossier,
  canManageUsers,
  canAccessFinancialHub,
  canManageOrganizations,
  canManageCustomers,
  canViewCustomers,
  canManageSuppliers,
  canViewSuppliers,
  canManageTasks,
  canViewTasks,
  canViewDossiers,
  resolveTaskScheduleAccess,
  canAccessRoutePolicy,
  isPathAccessiblePolicy,
  getAccessibleRoutesPolicy,
  getRouteMetaPolicy,
  getActiveMenuKeyPolicy,
  isRouteVisibleInNavigation,
  canEditDossierSchedule,
  canEditDossierDisplayCode,
  resolveDashboardActorRoles,
  isTaskAssignableRoleCode,
  canAssignTaskToUser,
  formatTaskAssigneeRolesLabel,
  canSelectAssignableRole,
  shouldDisplayUserRoleTag,
  getUserRoleTagColor,
  countUsersByRole,
  countExecutiveUsers,
  canAccessTrash,
  canViewTrashEntity,
  canRestoreTrashEntity,
  canEditRolePermissions,
  isPlatformOnlyPermission,
  ROUTE_POLICY_DEFINITIONS,
  RoutePolicyDefinition,
  UserContext,
} from '@/lib/authorization-policy';
import { useAuthStore } from '@/lib/stores/auth-store';

describe('AuthorizationPolicy Module', () => {
  // ==========================================================================
  // 1. .manage -> .view Permission Parity with Backend
  // ==========================================================================
  describe('hasPermission parity with backend permission.util', () => {
    it('returns false for null, undefined, or empty permissions', () => {
      expect(hasPermission(null, 'customer.view')).toBe(false);
      expect(hasPermission(undefined, 'customer.view')).toBe(false);
      expect(hasPermission([], 'customer.view')).toBe(false);
    });

    it('returns true for exact permission match', () => {
      expect(hasPermission(['customer.view'], 'customer.view')).toBe(true);
      expect(hasPermission(['task.manage', 'user.view'], 'user.view')).toBe(true);
    });

    it('returns true for wildcard "*" permission', () => {
      expect(hasPermission(['*'], 'customer.view')).toBe(true);
      expect(hasPermission(['*'], 'any.arbitrary.permission')).toBe(true);
    });

    it('hierarchical RBAC: .manage automatically grants .view (1:1 with backend)', () => {
      expect(hasPermission(['customer.manage'], 'customer.view')).toBe(true);
      expect(hasPermission(['supplier.manage'], 'supplier.view')).toBe(true);
      expect(hasPermission(['task.manage'], 'task.view')).toBe(true);
      expect(hasPermission(['user.manage'], 'user.view')).toBe(true);
      expect(hasPermission(['document.manage'], 'document.view')).toBe(true);
      expect(hasPermission(['finance.manage'], 'finance.view')).toBe(true);
      expect(hasPermission(['dossier.manage'], 'dossier.view')).toBe(true);
    });

    it('does NOT grant .manage if user only has .view (no escalation)', () => {
      expect(hasPermission(['customer.view'], 'customer.manage')).toBe(false);
      expect(hasPermission(['task.view'], 'task.manage')).toBe(false);
      expect(hasPermission(['user.view'], 'user.manage')).toBe(false);
    });

    it('does NOT grant cross-module permissions', () => {
      expect(hasPermission(['customer.manage'], 'supplier.view')).toBe(false);
      expect(hasPermission(['task.manage'], 'user.view')).toBe(false);
    });
  });

  // ==========================================================================
  // 2. Semantic Capability Helpers (Expand Phase)
  // ==========================================================================
  describe('Semantic Capability Helpers', () => {
    const superAdminUser: UserContext = {
      roles: ['SUPER_ADMIN'],
      permissions: ['*'],
      isSuperAdmin: true,
      isCeoAdmin: true,
    };

    const ceoAdminUser: UserContext = {
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
      isSuperAdmin: false,
      isCeoAdmin: true,
    };

    const operatorUser: UserContext = {
      roles: ['OPERATOR'],
      permissions: [
        'dossier.view.all',
        'dossier.approve',
        'supplier.manage',
        'task.manage',
        'import.manage',
      ],
      isOperator: true,
    };

    const salesUser: UserContext = {
      roles: ['SALES'],
      permissions: [
        'dossier.view.own',
        'dossier.create',
        'customer.manage',
        'task.manage',
      ],
      isSales: true,
    };

    const accountantUser: UserContext = {
      roles: ['ACCOUNTANT'],
      permissions: ['finance.manage', 'report.view'],
    };

    describe('isPlatformSuperAdmin', () => {
      it('returns true ONLY for exact SUPER_ADMIN role', () => {
        expect(isPlatformSuperAdmin(superAdminUser)).toBe(true);
        expect(isPlatformSuperAdmin(ceoAdminUser)).toBe(false);
        expect(isPlatformSuperAdmin(operatorUser)).toBe(false);
        expect(isPlatformSuperAdmin(salesUser)).toBe(false);
        expect(isPlatformSuperAdmin(null)).toBe(false);
      });

      it('does NOT treat CEO_ADMIN as platform super admin even with isSuperAdmin UI flag', () => {
        const ambiguousUser: UserContext = {
          roles: ['CEO_ADMIN'],
          isSuperAdmin: true,
        };
        expect(isPlatformSuperAdmin(ambiguousUser)).toBe(false);
      });
    });

    describe('isExecutiveAdmin', () => {
      it('returns true for both SUPER_ADMIN and CEO_ADMIN', () => {
        expect(isExecutiveAdmin(superAdminUser)).toBe(true);
        expect(isExecutiveAdmin(ceoAdminUser)).toBe(true);
      });

      it('returns false for OPERATOR, SALES, and ACCOUNTANT', () => {
        expect(isExecutiveAdmin(operatorUser)).toBe(false);
        expect(isExecutiveAdmin(salesUser)).toBe(false);
        expect(isExecutiveAdmin(accountantUser)).toBe(false);
        expect(isExecutiveAdmin(null)).toBe(false);
      });
    });

    describe('hasExactRole (strict without SUPER_ADMIN escalation)', () => {
      it('checks exact presence without super admin escalation', () => {
        expect(hasExactRole(superAdminUser, 'SUPER_ADMIN')).toBe(true);
        expect(hasExactRole(superAdminUser, 'ACCOUNTANT')).toBe(false);
        expect(hasExactRole(superAdminUser, 'SALES')).toBe(false);

        expect(hasExactRole(accountantUser, 'ACCOUNTANT')).toBe(true);
        expect(hasExactRole(accountantUser, 'OPERATOR')).toBe(false);
      });

      it('supports checking an array of roles', () => {
        expect(hasExactRole(operatorUser, ['OPERATOR', 'SALES'])).toBe(true);
        expect(hasExactRole(accountantUser, ['OPERATOR', 'SALES'])).toBe(false);
      });
    });

    describe('canApproveDossier', () => {
      it('allows executive admins (SUPER_ADMIN, CEO_ADMIN)', () => {
        expect(canApproveDossier(superAdminUser)).toBe(true);
        expect(canApproveDossier(ceoAdminUser)).toBe(true);
      });

      it('allows users with dossier.approve or contract.approve', () => {
        expect(canApproveDossier(operatorUser)).toBe(true);
        expect(
          canApproveDossier({ roles: ['STAFF'], permissions: ['contract.approve'] }),
        ).toBe(true);
      });

      it('denies users without approval rights', () => {
        expect(canApproveDossier(salesUser)).toBe(false);
        expect(canApproveDossier(accountantUser)).toBe(false);
      });
    });

    describe('canManageUsers', () => {
      it('allows executive admins and users with user.manage', () => {
        expect(canManageUsers(superAdminUser)).toBe(true);
        expect(canManageUsers(ceoAdminUser)).toBe(true);
        expect(canManageUsers({ roles: ['HR'], permissions: ['user.manage'] })).toBe(
          true,
        );
      });

      it('denies operator and sales by default', () => {
        expect(canManageUsers(operatorUser)).toBe(false);
        expect(canManageUsers(salesUser)).toBe(false);
      });
    });

    describe('canAccessFinancialHub', () => {
      it('allows executive admins and accountants', () => {
        expect(canAccessFinancialHub(superAdminUser)).toBe(true);
        expect(canAccessFinancialHub(ceoAdminUser)).toBe(true);
        expect(canAccessFinancialHub(accountantUser)).toBe(true);
      });

      it('allows users with finance permissions', () => {
        expect(
          canAccessFinancialHub({ roles: ['CLERK'], permissions: ['finance.view'] }),
        ).toBe(true);
        expect(
          canAccessFinancialHub({
            roles: ['AUDITOR'],
            permissions: ['dossier.cost.view'],
          }),
        ).toBe(true);
      });

      it('denies standard sales without financial permissions', () => {
        expect(canAccessFinancialHub(salesUser)).toBe(false);
      });
    });

    describe('canManageOrganizations', () => {
      it('is strictly restricted to platform super admin', () => {
        expect(canManageOrganizations(superAdminUser)).toBe(true);
        expect(canManageOrganizations(ceoAdminUser)).toBe(false);
        expect(canManageOrganizations(operatorUser)).toBe(false);
        expect(canManageOrganizations(salesUser)).toBe(false);
      });
    });

    describe('domain resource helpers (canManage / canView)', () => {
      it('verifies customer permissions with .manage -> .view implication', () => {
        expect(canManageCustomers(salesUser)).toBe(true);
        expect(canViewCustomers(salesUser)).toBe(true);

        const viewOnlyUser: UserContext = {
          roles: ['INTERN'],
          permissions: ['customer.view'],
        };
        expect(canManageCustomers(viewOnlyUser)).toBe(false);
        expect(canViewCustomers(viewOnlyUser)).toBe(true);
      });

      it('verifies supplier permissions with .manage -> .view implication', () => {
        expect(canManageSuppliers(operatorUser)).toBe(true);
        expect(canViewSuppliers(operatorUser)).toBe(true);
        expect(canManageSuppliers(salesUser)).toBe(false);
      });

      it('verifies task permissions', () => {
        expect(canManageTasks(operatorUser)).toBe(true);
        expect(canViewTasks(operatorUser)).toBe(true);
        expect(canManageTasks(salesUser)).toBe(true);
        expect(canViewTasks(salesUser)).toBe(true);
      });

      it('verifies dossier view capabilities across view scopes', () => {
        expect(canViewDossiers(operatorUser)).toBe(true);
        expect(canViewDossiers(salesUser)).toBe(true);
        expect(canViewDossiers(accountantUser)).toBe(false);
      });
    });
  });

  // ==========================================================================
  // 3. Pure Route Policy Evaluation (In-Process, Decoupled from React Icons)
  // ==========================================================================
  describe('Pure Route Policy Evaluation', () => {
    const superAdminCtx: UserContext = {
      roles: ['SUPER_ADMIN'],
      permissions: ['*'],
      isSuperAdmin: true,
      isCeoAdmin: true,
    };

    const ceoAdminCtx: UserContext = {
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
      isSuperAdmin: false,
      isCeoAdmin: true,
    };

    const operatorCtx: UserContext = {
      roles: ['OPERATOR'],
      permissions: [
        'dossier.view.all',
        'supplier.manage',
        'task.manage',
        'import.manage',
      ],
      isOperator: true,
      isSales: false,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };

    const salesCtx: UserContext = {
      roles: ['SALES'],
      permissions: [
        'dossier.view.own',
        'customer.manage',
        'task.manage',
        'import.manage',
      ],
      isOperator: false,
      isSales: true,
      isCeoAdmin: false,
      isSuperAdmin: false,
    };

    const accountantCtx: UserContext = {
      roles: ['ACCOUNTANT'],
      permissions: ['finance.manage', 'report.view'],
    };

    it('canAccessRoutePolicy: enforces superAdminOnly strictly on /organizations', () => {
      const orgRoute = ROUTE_POLICY_DEFINITIONS.find(
        (r) => r.path === '/organizations',
      )!;
      expect(canAccessRoutePolicy(orgRoute, superAdminCtx)).toBe(true);
      expect(canAccessRoutePolicy(orgRoute, ceoAdminCtx)).toBe(false);
      expect(canAccessRoutePolicy(orgRoute, operatorCtx)).toBe(false);
      expect(canAccessRoutePolicy(orgRoute, salesCtx)).toBe(false);
      expect(canAccessRoutePolicy(orgRoute, accountantCtx)).toBe(false);
    });

    it('canAccessRoutePolicy: evaluates route accessibility for ACCOUNTANT', () => {
      const orgRoute = ROUTE_POLICY_DEFINITIONS.find((r) => r.path === '/organizations')!;
      expect(canAccessRoutePolicy(orgRoute, accountantCtx)).toBe(false);

      const profileRoute = ROUTE_POLICY_DEFINITIONS.find((r) => r.path === '/profile')!;
      expect(canAccessRoutePolicy(profileRoute, accountantCtx)).toBe(true);
    });

    it('canAccessRoutePolicy: allows route access when user has .manage and route requires .view', () => {
      const customRoute: RoutePolicyDefinition = {
        key: '/custom-view',
        path: '/custom-view',
        label: 'Custom View',
        title: 'Custom View',
        subtitle: 'Sub',
        requiredPermissions: ['customer.view'],
        order: 99,
      };

      // User has customer.manage -> .manage implies .view -> access granted!
      const managerCtx: UserContext = {
        roles: ['SALES_MANAGER'],
        permissions: ['customer.manage'],
      };
      expect(canAccessRoutePolicy(customRoute, managerCtx)).toBe(true);

      const unauthorizedCtx: UserContext = {
        roles: ['GUEST'],
        permissions: ['supplier.manage'],
      };
      expect(canAccessRoutePolicy(customRoute, unauthorizedCtx)).toBe(false);
    });

    it('getAccessibleRoutesPolicy: returns sorted, permitted routes without any icon rendering', () => {
      const operatorRoutes = getAccessibleRoutesPolicy(operatorCtx);
      const paths = operatorRoutes.map((r) => r.path);

      expect(paths).toContain('/suppliers');
      expect(paths).toContain('/tasks');
      expect(paths).toContain('/imports');
      expect(paths).not.toContain('/customers');
      expect(paths).not.toContain('/organizations');

      // Check sorting by order
      for (let i = 0; i < operatorRoutes.length - 1; i++) {
        expect(operatorRoutes[i].order).toBeLessThanOrEqual(
          operatorRoutes[i + 1].order,
        );
      }
    });

    it('isPathAccessiblePolicy: handles deep-links and legacy /main/ prefix', () => {
      expect(
        isPathAccessiblePolicy('/dossiers/123-abc-uuid', operatorCtx),
      ).toBe(true);
      expect(
        isPathAccessiblePolicy('/main/dossiers/123-abc-uuid', salesCtx),
      ).toBe(true);

      expect(
        isPathAccessiblePolicy('/organizations/new', superAdminCtx),
      ).toBe(true);
      expect(isPathAccessiblePolicy('/organizations/new', ceoAdminCtx)).toBe(
        false,
      );
      expect(isPathAccessiblePolicy('/organizations/new', salesCtx)).toBe(
        false,
      );
    });

    it('getRouteMetaPolicy: computes dynamic metadata without React icons', () => {
      const meta = getRouteMetaPolicy('/dossiers', operatorCtx);
      expect(meta.title).toBe('Hồ sơ chờ xử lý');

      const salesMeta = getRouteMetaPolicy('/dossiers', salesCtx);
      expect(salesMeta.title).toBe('Hồ sơ của tôi');

      const ceoMeta = getRouteMetaPolicy('/tasks', ceoAdminCtx);
      expect(ceoMeta.title).toBe('Lịch trình điều hành');
    });

    it('getActiveMenuKeyPolicy: collapses sub-routes to parent hub key while keeping /kpi standalone', () => {
      expect(getActiveMenuKeyPolicy('/reports')).toBe('/reports');
      expect(getActiveMenuKeyPolicy('/revenue')).toBe('/reports');
      expect(getActiveMenuKeyPolicy('/kpi')).toBe('/kpi');
      expect(getActiveMenuKeyPolicy('/main/revenue')).toBe('/reports');
      expect(getActiveMenuKeyPolicy('/main/kpi')).toBe('/kpi');
      expect(getActiveMenuKeyPolicy('/dossiers/xyz-123')).toBe('/dossiers');
      expect(getActiveMenuKeyPolicy('/dashboard')).toBe('/dashboard');
      expect(getActiveMenuKeyPolicy(null)).toBe('/dashboard');
    });
  });

  // ==========================================================================
  // 4. useAuthStore Capability Integration
  // ==========================================================================
  describe('useAuthStore capability integration', () => {
    beforeEach(() => {
      useAuthStore.setState({
        user: null,
        isAuthenticated: false,
        hasHydrated: true,
      });
    });

    it('delegates hasPermission with .manage -> .view parity through the store', () => {
      useAuthStore.setState({
        user: {
          id: 'u1',
          email: 'sales@skylux.vn',
          fullName: 'Sales Lead',
          roles: ['SALES'],
          permissions: ['customer.manage'],
        } as any,
        isAuthenticated: true,
      });

      const store = useAuthStore.getState();
      expect(store.hasPermission('customer.view')).toBe(true);
      expect(store.hasPermission('customer.manage')).toBe(true);
      expect(store.hasPermission('supplier.view')).toBe(false);
    });

    it('exposes semantic capabilities on the Zustand store instance', () => {
      useAuthStore.setState({
        user: {
          id: 'u2',
          email: 'ceo@skylux.vn',
          fullName: 'CEO Admin',
          roles: ['CEO_ADMIN'],
          permissions: ['*'],
        } as any,
        isAuthenticated: true,
      });

      const store = useAuthStore.getState();
      expect(store.isPlatformSuperAdmin()).toBe(false);
      expect(store.isExecutiveAdmin()).toBe(true);
      expect(store.isCeoAdmin()).toBe(true);
      expect(store.hasExactRole('CEO_ADMIN')).toBe(true);
      expect(store.hasExactRole('SUPER_ADMIN')).toBe(false);
      expect(store.isSuperAdmin()).toBe(false); // Contracted: false for CEO_ADMIN
      expect(store.canApproveDossier()).toBe(true);
      expect(store.canManageUsers()).toBe(true);
      expect(store.canAccessFinancialHub()).toBe(true);
      expect(store.canManageOrganizations()).toBe(false);
    });

    it('contracts isSuperAdmin() to return true strictly for SUPER_ADMIN only', () => {
      useAuthStore.setState({
        user: {
          id: 'u-super',
          email: 'admin@skylux.vn',
          fullName: 'Super Admin',
          roles: ['SUPER_ADMIN'],
          permissions: ['*'],
        } as any,
        isAuthenticated: true,
      });

      const store = useAuthStore.getState();
      expect(store.isSuperAdmin()).toBe(true);
      expect(store.isPlatformSuperAdmin()).toBe(true);
      expect(store.isExecutiveAdmin()).toBe(true);
      expect(store.isCeoAdmin()).toBe(false);
      expect(store.canManageOrganizations()).toBe(true);
    });

    it('contracts hasRole() to verify exact role without SUPER_ADMIN spoofing other roles', () => {
      useAuthStore.setState({
        user: {
          id: 'u-super-strict',
          email: 'admin@skylux.vn',
          fullName: 'Super Admin Strict',
          roles: ['SUPER_ADMIN'],
          permissions: ['*'],
        } as any,
        isAuthenticated: true,
      });

      const store = useAuthStore.getState();
      expect(store.hasRole('SUPER_ADMIN')).toBe(true);
      expect(store.hasRole(['SUPER_ADMIN', 'CEO_ADMIN'])).toBe(true);
      // Contracted: does not spoof other roles
      expect(store.hasRole('OPERATOR')).toBe(false);
      expect(store.hasRole('SALES')).toBe(false);
      expect(store.hasRole('ACCOUNTANT')).toBe(false);
      expect(store.isOperator()).toBe(false);
      expect(store.isSales()).toBe(false);
      expect(store.isAccountant()).toBe(false);
    });

    it('evaluates semantic role helpers across OPERATOR, SALES, and ACCOUNTANT', () => {
      // OPERATOR
      useAuthStore.setState({
        user: { id: 'u-op', roles: ['OPERATOR'], permissions: [] } as any,
        isAuthenticated: true,
      });
      let store = useAuthStore.getState();
      expect(store.isOperator()).toBe(true);
      expect(store.isSales()).toBe(false);
      expect(store.isAccountant()).toBe(false);
      expect(store.isExecutiveAdmin()).toBe(false);

      // SALES
      useAuthStore.setState({
        user: { id: 'u-sales', roles: ['SALES'], permissions: [] } as any,
        isAuthenticated: true,
      });
      store = useAuthStore.getState();
      expect(store.isSales()).toBe(true);
      expect(store.isOperator()).toBe(false);
      expect(store.isAccountant()).toBe(false);
      expect(store.isExecutiveAdmin()).toBe(false);

      // ACCOUNTANT
      useAuthStore.setState({
        user: { id: 'u-acc', roles: ['ACCOUNTANT'], permissions: [] } as any,
        isAuthenticated: true,
      });
      store = useAuthStore.getState();
      expect(store.isAccountant()).toBe(true);
      expect(store.isSales()).toBe(false);
      expect(store.isOperator()).toBe(false);
      expect(store.canAccessFinancialHub()).toBe(true);
    });
  });

  describe('Sales KPI access & pure /tasks separation policy', () => {
    it('allows /kpi for users with kpi.view or kpi.manage while blocking users without KPI permission', () => {
      const kpiRoute = ROUTE_POLICY_DEFINITIONS.find((r) => r.path === '/kpi')!;
      const salesWithKpi: UserContext = {
        roles: ['SALES'],
        permissions: ['kpi.manage', 'task.manage'],
        isSales: true,
      };
      const userWithoutKpi: UserContext = {
        roles: ['ACCOUNTANT'],
        permissions: ['finance.manage', 'report.view'],
      };

      expect(canAccessRoutePolicy(kpiRoute, salesWithKpi)).toBe(true);
      expect(isPathAccessiblePolicy('/kpi', salesWithKpi)).toBe(true);
      expect(canAccessRoutePolicy(kpiRoute, userWithoutKpi)).toBe(false);
      expect(isPathAccessiblePolicy('/kpi', userWithoutKpi)).toBe(false);
    });

    it('labels /tasks as "Lịch trình & Công việc" for Sales while keeping "Lịch trình điều hành" for CEO/Operator and "Công việc của tôi" for non-sales staff', () => {
      const salesWithTasks: UserContext = {
        roles: ['SALES'],
        permissions: ['task.manage', 'kpi.view', 'dossier.view.own'],
        isSales: true,
        isOperator: false,
        isCeoAdmin: false,
      };
      const opWithTasks: UserContext = {
        roles: ['OPERATOR'],
        permissions: ['task.manage'],
        isOperator: true,
        isCeoAdmin: false,
      };
      const ceoCtx: UserContext = {
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
        isCeoAdmin: true,
      };

      expect(getRouteMetaPolicy('/tasks', salesWithTasks).title).toBe('Lịch trình & Công việc');
      expect(getRouteMetaPolicy('/tasks', salesWithTasks).subtitle).toContain('bạn phụ trách');
      expect(getRouteMetaPolicy('/kpi', salesWithTasks).title).toBe('KPI cá nhân');
      expect(getRouteMetaPolicy('/tasks', opWithTasks).title).toBe('Lịch trình điều hành');
      expect(getRouteMetaPolicy('/tasks', ceoCtx).title).toBe('Lịch trình điều hành');
      expect(getRouteMetaPolicy('/kpi', { roles: ['OPERATOR'], isOperator: true }).title).toBe(
        'KPI Sales',
      );
      expect(
        getRouteMetaPolicy('/kpi', {
          roles: ['TEAM_LEAD'],
          permissions: ['kpi.view', 'kpi.view.team', 'kpi.manage'],
        }).title,
      ).toBe('Bảng điều khiển KPI');
      expect(
        getRouteMetaPolicy('/tasks', {
          roles: ['DOCUMENT_STAFF'],
          permissions: ['task.manage', 'kpi.view'],
        }).title,
      ).toBe('Công việc của tôi');
    });

    it('resolves task schedule scope: COMPANY for CEO/Operator, OWN_SALES for Sales with dossier view, and disabled otherwise', () => {
      expect(
        resolveTaskScheduleAccess({
          roles: ['CEO_ADMIN'],
          permissions: ['*'],
          isCeoAdmin: true,
        }),
      ).toEqual({ canViewSchedule: true, scope: 'COMPANY' });

      expect(
        resolveTaskScheduleAccess({
          roles: ['OPERATOR'],
          permissions: ['task.manage', 'dossier.view.all'],
          isOperator: true,
        }),
      ).toEqual({ canViewSchedule: true, scope: 'COMPANY' });

      expect(
        resolveTaskScheduleAccess({
          roles: ['SALES'],
          permissions: ['task.manage', 'dossier.view.own'],
          isSales: true,
        }),
      ).toEqual({ canViewSchedule: true, scope: 'OWN_SALES' });

      expect(
        resolveTaskScheduleAccess({
          roles: ['SUPER_ADMIN'],
          permissions: ['*'],
          isSuperAdmin: true,
        }),
      ).toEqual({ canViewSchedule: true, scope: 'COMPANY' });

      expect(
        resolveTaskScheduleAccess({
          roles: ['SALES', 'OPERATOR'],
          permissions: ['task.manage', 'dossier.view.all'],
        }),
      ).toEqual({ canViewSchedule: true, scope: 'COMPANY' });

      expect(
        resolveTaskScheduleAccess({
          roles: ['SALES', 'CEO_ADMIN'],
          permissions: ['*'],
        }),
      ).toEqual({ canViewSchedule: true, scope: 'COMPANY' });

      expect(
        resolveTaskScheduleAccess({
          roles: ['SALES'],
          permissions: ['task.manage', 'dossier.view.team'],
          isSales: true,
        }),
      ).toEqual({ canViewSchedule: true, scope: 'OWN_SALES' });

      // Fail-closed: Sales without dossier view permission cannot fetch schedule and keeps "Công việc của tôi"
      const restrictedSales: UserContext = {
        roles: ['SALES'],
        permissions: ['task.manage'],
        isSales: true,
      };
      expect(resolveTaskScheduleAccess(restrictedSales)).toEqual({
        canViewSchedule: false,
        scope: null,
      });
      expect(getRouteMetaPolicy('/tasks', restrictedSales).title).toBe(
        'Công việc của tôi',
      );

      expect(
        resolveTaskScheduleAccess({
          roles: ['ACCOUNTANT'],
          permissions: ['task.manage', 'dossier.view.all'],
        }),
      ).toEqual({ canViewSchedule: false, scope: null });

      expect(resolveTaskScheduleAccess(null)).toEqual({
        canViewSchedule: false,
        scope: null,
      });
    });

    it('highlights /kpi directly as a standalone sidebar tab for Sales, Operator, and CEO between /reports and /customers', () => {
      const salesCtx: UserContext = {
        roles: ['SALES'],
        permissions: ['kpi.view', 'task.manage'],
        isSales: true,
      };
      const operatorCtx: UserContext = {
        roles: ['OPERATOR'],
        permissions: ['kpi.view', 'kpi.view.team', 'dashboard.operator'],
        isOperator: true,
      };
      const ceoCtx: UserContext = {
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
        isCeoAdmin: true,
      };

      expect(getActiveMenuKeyPolicy('/kpi', ROUTE_POLICY_DEFINITIONS, salesCtx)).toBe('/kpi');
      expect(getActiveMenuKeyPolicy('/kpi', ROUTE_POLICY_DEFINITIONS, operatorCtx)).toBe('/kpi');
      expect(getActiveMenuKeyPolicy('/kpi', ROUTE_POLICY_DEFINITIONS, ceoCtx)).toBe('/kpi');

      const ceoVisibleSidebarPaths = getAccessibleRoutesPolicy(ceoCtx)
        .filter((route) => isRouteVisibleInNavigation(route, ceoCtx))
        .map((route) => route.path);
      const reportsIdx = ceoVisibleSidebarPaths.indexOf('/reports');
      const kpiIdx = ceoVisibleSidebarPaths.indexOf('/kpi');
      const customersIdx = ceoVisibleSidebarPaths.indexOf('/customers');

      expect(reportsIdx).toBeGreaterThan(-1);
      expect(kpiIdx).toBe(reportsIdx + 1);
      expect(customersIdx).toBe(kpiIdx + 1);
      expect(getRouteMetaPolicy('/kpi', ceoCtx).title).toBe('KPI Sales');
    });
  });

  // ==========================================================================
  // 5. Semantic Capabilities for UI Components (Ticket 07)
  // ==========================================================================
  describe('Semantic capability helpers for Dossier, Dashboard, Task & User components', () => {
    it('evaluates canEditDossierSchedule respecting LOCKED status, executives, operators, and owners', () => {
      const dossier = {
        id: 'dos-1',
        status: 'DRAFT',
        salesUserId: 'sales-a',
        operatorUserId: 'op-a',
        createdBy: 'sales-a',
      };
      expect(
        canEditDossierSchedule(
          { id: 'op-other', roles: ['OPERATOR'], permissions: ['dossier.update'] },
          dossier,
        ),
      ).toBe(true);
      expect(
        canEditDossierSchedule(
          { id: 'sales-a', roles: ['SALES'], permissions: ['dossier.update'] },
          dossier,
        ),
      ).toBe(true);
      expect(
        canEditDossierSchedule(
          { id: 'sales-b', roles: ['SALES'], permissions: ['dossier.update'] },
          dossier,
        ),
      ).toBe(false);
      expect(
        canEditDossierSchedule(
          { id: 'ceo-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
          { ...dossier, status: 'LOCKED' },
        ),
      ).toBe(false);
      // Post-approval schedule parity with Backend dossiers.service:
      // only CEO_ADMIN / SUPER_ADMIN can edit startDate/endDate on APPROVED or COMPLETED dossiers
      for (const postApprovalStatus of ['APPROVED', 'COMPLETED'] as const) {
        expect(
          canEditDossierSchedule(
            { id: 'op-1', roles: ['OPERATOR'], permissions: ['dossier.manage.all'] },
            { ...dossier, status: postApprovalStatus },
          ),
        ).toBe(false);
        expect(
          canEditDossierSchedule(
            { id: 'sales-a', roles: ['SALES'], permissions: ['dossier.update'] },
            { ...dossier, status: postApprovalStatus },
          ),
        ).toBe(false);
        expect(
          canEditDossierSchedule(
            { id: 'ceo-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
            { ...dossier, status: postApprovalStatus },
          ),
        ).toBe(true);
      }
    });

    it('resolves dashboard actor roles cleanly with fallback to auth store hasRole mock', () => {
      expect(
        resolveDashboardActorRoles({
          user: { roles: ['OPERATOR'], permissions: [] },
        }),
      ).toEqual({
        isOperator: true,
        isSales: false,
        isExecutiveAdmin: false,
      });

      expect(
        resolveDashboardActorRoles({
          user: { roles: [] },
          hasRole: (role) =>
            Array.isArray(role) ? role.includes('CEO_ADMIN') : role === 'SALES',
        }),
      ).toEqual({
        isOperator: false,
        isSales: true,
        isExecutiveAdmin: true,
      });
    });

    it('filters and formats task-assignable users and role management helpers consistently', () => {
      expect(isTaskAssignableRoleCode('SALES')).toBe(true);
      expect(isTaskAssignableRoleCode('OPERATOR')).toBe(true);
      expect(isTaskAssignableRoleCode('CEO_ADMIN')).toBe(false);

      const salesOpUser = {
        roles: [{ code: 'SALES' }, { code: 'OPERATOR' }],
      };
      const viewerUser = { roles: [{ code: 'ACCOUNTANT' }] };
      expect(canAssignTaskToUser(salesOpUser)).toBe(true);
      expect(canAssignTaskToUser(viewerUser)).toBe(false);
      expect(formatTaskAssigneeRolesLabel(salesOpUser)).toBe('Sales, Điều hành');

      const ceoSubject: UserContext = { roles: ['CEO_ADMIN'], isCeoAdmin: true };
      const superSubject: UserContext = { roles: ['SUPER_ADMIN'], isSuperAdmin: true };
      expect(canSelectAssignableRole(ceoSubject, 'SUPER_ADMIN')).toBe(false);
      expect(canSelectAssignableRole(ceoSubject, 'SALES')).toBe(true);
      expect(canSelectAssignableRole(superSubject, 'SUPER_ADMIN')).toBe(true);

      expect(shouldDisplayUserRoleTag(superSubject, 'SUPER_ADMIN')).toBe(false);
      expect(shouldDisplayUserRoleTag(superSubject, 'CEO_ADMIN')).toBe(true);
      expect(shouldDisplayUserRoleTag(ceoSubject, 'SALES')).toBe(true);

      expect(getUserRoleTagColor('SUPER_ADMIN')).toBe('magenta');
      expect(getUserRoleTagColor('CEO_ADMIN')).toBe('purple');
      expect(getUserRoleTagColor('SALES')).toBe('blue');
      expect(getUserRoleTagColor('OPERATOR')).toBe('cyan');
      expect(getUserRoleTagColor('CUSTOM')).toBe('green');

      const sampleUsers = [
        { roles: [{ code: 'SALES' }] },
        { roles: [{ code: 'OPERATOR' }, { code: 'SALES' }] },
        { roles: [{ code: 'CEO_ADMIN' }] },
      ];
      expect(countUsersByRole(sampleUsers, 'SALES')).toBe(2);
      expect(countUsersByRole(sampleUsers, 'OPERATOR')).toBe(1);
      expect(countExecutiveUsers(sampleUsers)).toBe(1);

      expect(
        isRouteVisibleInNavigation(
          { hideFromNavigationRoles: ['SALES'] },
          { roles: ['SALES'] },
        ),
      ).toBe(false);
      expect(
        isRouteVisibleInNavigation(
          { hideFromNavigationRoles: ['SALES'] },
          { roles: ['CEO_ADMIN'] },
        ),
      ).toBe(true);
    });

    it('evaluates canEditDossierDisplayCode strictly without fail-open on empty permissions', () => {
      const dossier = {
        id: 'dos-1',
        status: 'APPROVED',
        salesUserId: 'sales-a',
        operatorUserId: 'op-assigned',
        createdBy: 'sales-a',
      };

      // Fail-closed when permissions is empty array for non-admin (including OPERATOR without dossier.update)
      expect(
        canEditDossierDisplayCode(
          { id: 'sales-a', roles: ['SALES'], permissions: [] },
          dossier,
        ),
      ).toBe(false);
      expect(
        canEditDossierDisplayCode(
          { id: 'op-1', roles: ['OPERATOR'], permissions: [] },
          dossier,
        ),
      ).toBe(false);

      // Owner Sales, assigned Operator, and OPERATOR with dossier.update can edit while not LOCKED
      expect(
        canEditDossierDisplayCode(
          { id: 'sales-a', roles: ['SALES'], permissions: ['dossier.update'] },
          dossier,
        ),
      ).toBe(true);
      expect(
        canEditDossierDisplayCode(
          { id: 'op-assigned', roles: ['CUSTOM'], permissions: ['dossier.update'] },
          dossier,
        ),
      ).toBe(true);
      expect(
        canEditDossierDisplayCode(
          { id: 'op-1', roles: ['OPERATOR'], permissions: ['dossier.update'] },
          dossier,
        ),
      ).toBe(true);

      // Unrelated Sales cannot edit another Sales dossier even with dossier.update / view.all
      expect(
        canEditDossierDisplayCode(
          { id: 'sales-b', roles: ['SALES'], permissions: ['dossier.update', 'dossier.view.all'] },
          dossier,
        ),
      ).toBe(false);

      // DIRECTOR, ADMIN, and dossier.manage.all with dossier.update match backend isAdmin
      expect(
        canEditDossierDisplayCode(
          { id: 'dir-1', roles: ['DIRECTOR'], permissions: ['dossier.update'] },
          dossier,
        ),
      ).toBe(true);
      expect(
        canEditDossierDisplayCode(
          { id: 'adm-1', roles: ['ADMIN'], permissions: ['dossier.update'] },
          dossier,
        ),
      ).toBe(true);
      expect(
        canEditDossierDisplayCode(
          {
            id: 'mgr-1',
            roles: ['CUSTOM'],
            permissions: ['dossier.update', 'dossier.manage.all'],
          },
          dossier,
        ),
      ).toBe(true);
      expect(
        canEditDossierDisplayCode(
          { id: 'dir-no-perm', roles: ['DIRECTOR'], permissions: ['dossier.view.all'] },
          dossier,
        ),
      ).toBe(false);

      // LOCKED blocks everyone including CEO_ADMIN
      expect(
        canEditDossierDisplayCode(
          { id: 'ceo-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
          { ...dossier, status: 'LOCKED' },
          true,
        ),
      ).toBe(false);

      // canManageCustomers mirrors @RequirePermissions('customer.manage') strictly
      expect(
        canManageCustomers({
          roles: ['MANAGER'],
          permissions: ['customer.manage'],
        }),
      ).toBe(true);
      expect(
        canManageCustomers({
          roles: ['MANAGER'],
          permissions: ['customer.manage.all'],
        }),
      ).toBe(false);
    });

    describe('Trash & Role permission matrix helpers', () => {
      const localSuperAdmin: UserContext = {
        roles: ['SUPER_ADMIN'],
        permissions: ['*'],
      };
      const localCeoAdmin: UserContext = {
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      };

      it('enforces trash.access before allowing entity view or restore', () => {
        const missingBaseAccess: UserContext = {
          roles: ['SALES'],
          permissions: ['trash.customers.view', 'trash.customers.restore'],
        };
        expect(canAccessTrash(missingBaseAccess)).toBe(false);
        expect(canViewTrashEntity(missingBaseAccess, 'customers')).toBe(false);
        expect(canRestoreTrashEntity(missingBaseAccess, 'customers')).toBe(false);

        const scopedStaff: UserContext = {
          roles: ['SALES'],
          permissions: [
            'trash.access',
            'trash.customers.view',
            'trash.customers.restore',
            'trash.users.view',
            'trash.organizations.view',
          ],
        };
        expect(canAccessTrash(scopedStaff)).toBe(true);
        expect(canViewTrashEntity(scopedStaff, 'customers')).toBe(true);
        expect(canRestoreTrashEntity(scopedStaff, 'customers')).toBe(true);
        expect(canViewTrashEntity(scopedStaff, 'users')).toBe(false);
        expect(canViewTrashEntity(scopedStaff, 'organizations')).toBe(false);
      });

      it('restricts organizations trash to SUPER_ADMIN while CEO_ADMIN manages tenant trash', () => {
        expect(canViewTrashEntity(localCeoAdmin, 'users')).toBe(true);
        expect(canRestoreTrashEntity(localCeoAdmin, 'users')).toBe(true);
        expect(canViewTrashEntity(localCeoAdmin, 'organizations')).toBe(false);
        expect(canRestoreTrashEntity(localCeoAdmin, 'organizations')).toBe(false);
        expect(canViewTrashEntity(localSuperAdmin, 'organizations')).toBe(true);
        expect(canRestoreTrashEntity(localSuperAdmin, 'organizations')).toBe(true);
      });

      it('identifies platform-only permissions and editable system roles', () => {
        expect(
          isPlatformOnlyPermission({
            code: 'organization.view',
            module: 'ORGANIZATION',
          }),
        ).toBe(true);
        expect(
          isPlatformOnlyPermission({
            code: 'trash.organizations.view',
            module: 'TRASH',
          }),
        ).toBe(true);
        expect(
          isPlatformOnlyPermission({
            code: 'dossier.view.all',
            module: 'DOSSIER',
          }),
        ).toBe(false);

        const ceoRole = { code: 'CEO_ADMIN', isSystem: true };
        const salesRole = { code: 'SALES', isSystem: true };
        const customRole = { code: 'TEAM_LEAD', isSystem: false };

        expect(canEditRolePermissions(localCeoAdmin, ceoRole)).toBe(true);
        expect(canEditRolePermissions(localCeoAdmin, salesRole)).toBe(false);
        expect(
          canEditRolePermissions(
            { roles: ['CUSTOM'], permissions: ['role.manage'] },
            ceoRole,
          ),
        ).toBe(false);
        expect(
          canEditRolePermissions(
            { roles: ['CUSTOM'], permissions: ['role.manage'] },
            customRole,
          ),
        ).toBe(true);
      });
      it('verifies customer and supplier .edit permissions grant .manage and .view parity', () => {
        const editUser: UserContext = {
          roles: ['SALES'],
          permissions: ['customer.edit', 'supplier.edit'],
        };
        expect(hasPermission(editUser.permissions, 'customer.view')).toBe(true);
        expect(hasPermission(editUser.permissions, 'supplier.view')).toBe(true);
        expect(canManageCustomers(editUser)).toBe(true);
        expect(canViewCustomers(editUser)).toBe(true);
        expect(canManageSuppliers(editUser)).toBe(true);
        expect(canViewSuppliers(editUser)).toBe(true);
      });
    });
  });
});
