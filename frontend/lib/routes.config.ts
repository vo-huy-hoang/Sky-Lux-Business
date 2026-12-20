import React from 'react';
import {
  DashboardOutlined,
  FolderOpenOutlined,
  UsergroupAddOutlined,
  FileExcelOutlined,
  CheckSquareOutlined,
  UserOutlined,
  MessageOutlined,
  ShopOutlined,
  UserSwitchOutlined,
  TeamOutlined,
  AuditOutlined,
  BarChartOutlined,
  RiseOutlined,
  SettingOutlined,
  HistoryOutlined,
  BankOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import {
  UserContext,
  RoutePolicyDefinition,
  ROUTE_POLICY_DEFINITIONS,
  canAccessRoutePolicy,
  isPathAccessiblePolicy,
  getRouteMetaPolicy,
  getActiveMenuKeyPolicy,
} from './authorization-policy';

export type { UserContext };

export interface AppRoute extends RoutePolicyDefinition {
  icon: React.ReactNode;
}

export const ROUTE_ICON_MAP: Record<string, React.ReactNode> = {
  '/dashboard': React.createElement(DashboardOutlined),
  '/organizations': React.createElement(BankOutlined),
  '/trash': React.createElement(DeleteOutlined),
  '/approvals': React.createElement(AuditOutlined),
  '/tasks': React.createElement(CheckSquareOutlined),
  '/dossiers': React.createElement(FolderOpenOutlined),
  '/reports': React.createElement(BarChartOutlined),
  '/revenue': React.createElement(BarChartOutlined),
  '/kpi': React.createElement(RiseOutlined),
  '/customers': React.createElement(UsergroupAddOutlined),
  '/suppliers': React.createElement(ShopOutlined),
  '/sales': React.createElement(TeamOutlined),
  '/imports': React.createElement(FileExcelOutlined),
  '/messages': React.createElement(MessageOutlined),
  '/users': React.createElement(UserSwitchOutlined),
  '/settings': React.createElement(SettingOutlined),
  '/audit-logs': React.createElement(HistoryOutlined),
  '/profile': React.createElement(UserOutlined),
};

export const APP_ROUTES: AppRoute[] = ROUTE_POLICY_DEFINITIONS.map((def) => ({
  ...def,
  icon: ROUTE_ICON_MAP[def.key] ?? null,
}));

/**
 * Kiểm tra xem một người dùng có quyền truy cập vào route hay không.
 * Ủy quyền cho pure authorization policy.
 */
export function canAccessRoute(
  route: AppRoute | RoutePolicyDefinition,
  ctx: UserContext,
): boolean {
  return canAccessRoutePolicy(route, ctx);
}

/**
 * Lọc danh sách menu phù hợp nhất cho người dùng đang đăng nhập.
 */
export function getAccessibleRoutes(ctx: UserContext): AppRoute[] {
  return APP_ROUTES.filter((route) => canAccessRoute(route, ctx)).sort(
    (a, b) => a.order - b.order,
  );
}

/**
 * Kiểm tra xem một đường dẫn cụ thể có được phép truy cập bởi người dùng hay không.
 */
export function isPathAccessible(
  pathname: string | null,
  ctx: UserContext,
): boolean {
  return isPathAccessiblePolicy(pathname, ctx, ROUTE_POLICY_DEFINITIONS);
}

/**
 * Lấy tiêu đề và phụ đề Header tương ứng với đường dẫn hiện tại.
 * Ủy quyền cho `getRouteMetaPolicy` để dùng chung một logic khớp tiền tố route.
 */
export function getRouteMeta(
  pathname: string | null,
  ctx: UserContext,
): { title: string; subtitle: string; icon?: React.ReactNode } {
  const normalized = pathname?.startsWith('/main/')
    ? pathname.replace(/^\/main/, '')
    : pathname;
  const { title, subtitle, key } = getRouteMetaPolicy(
    pathname,
    ctx,
    ROUTE_POLICY_DEFINITIONS,
  );
  const isDossierDetail = Boolean(normalized?.startsWith('/dossiers/'));
  const icon =
    !isDossierDetail && key ? (ROUTE_ICON_MAP[key] ?? undefined) : undefined;

  return icon ? { title, subtitle, icon } : { title, subtitle };
}

/**
 * Xác định chính xác key của menu đang được chọn (highlight).
 */
export function getActiveMenuKey(pathname: string | null, ctx?: UserContext): string {
  return getActiveMenuKeyPolicy(pathname, ROUTE_POLICY_DEFINITIONS, ctx);
}
