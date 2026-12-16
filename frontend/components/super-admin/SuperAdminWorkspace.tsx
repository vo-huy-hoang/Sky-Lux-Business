'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  BellOutlined,
  CustomerServiceOutlined,
  DownOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
} from '@ant-design/icons';
import { Avatar, Badge, Dropdown, Layout, Space } from 'antd';
import type { MenuProps } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useUIStore } from '@/lib/stores/ui-store';
import { useUnreadNotificationsCountQuery } from '@/hooks/useNotificationsRealtime';
import { teardownSession } from '@/lib/session-manager';
import { getAccessibleRoutes, type UserContext } from '@/lib/routes.config';
import { isRouteVisibleInNavigation } from '@/lib/authorization-policy';
import { BrandLogo } from '@/components/ui';
import { themeTokens } from '@/lib/theme/tokens.config';
import styles from './super-admin.module.css';

interface SuperAdminWorkspaceProps {
  children: ReactNode;
  routeMeta: { title: string; subtitle: string; icon?: ReactNode };
  userCtx: UserContext;
}

export function SuperAdminWorkspace({ children, routeMeta, userCtx }: SuperAdminWorkspaceProps) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const collapsed = useUIStore((state) => state.sidebarCollapsed);
  const setSidebarCollapsed = useUIStore((state) => state.setSidebarCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const setNotificationsDrawerOpen = useUIStore((state) => state.setNotificationsDrawerOpen);
  const { data: unreadCountData } = useUnreadNotificationsCountQuery();
  const unreadCount = unreadCountData?.unreadCount ?? 0;

  const navigation = useMemo(
    () =>
      getAccessibleRoutes(userCtx)
        .filter(
          (route) =>
            route.path !== '/messages' &&
            route.path !== '/profile' &&
            isRouteVisibleInNavigation(route, userCtx),
        )
        .map((route) => ({
          key: route.key,
          path: route.path,
          label:
            typeof route.label === 'function' ? route.label(userCtx) : route.label,
          icon: route.icon,
        })),
    [userCtx],
  );

  const handleLogout = async () => {
    await teardownSession({
      queryClient,
      callApiLogout: true,
      redirectTo: '/',
    });
  };

  const accountMenu: MenuProps['items'] = [
    { key: 'profile', label: 'Hồ sơ cá nhân', onClick: () => router.push('/profile') },
    { type: 'divider' },
    { key: 'logout', label: 'Đăng xuất', danger: true, onClick: handleLogout },
  ];

  const isSelected = (path: string) =>
    path === '/dashboard' ? pathname === path : pathname?.startsWith(path);

  return (
    <div className={styles.workspace}>
      {mobileOpen && <button className={styles.scrim} aria-label="Đóng menu" onClick={() => setMobileOpen(false)} />}
      <aside className={`${styles.sidebar} ${collapsed ? styles.sidebarCollapsed : ''} ${mobileOpen ? styles.sidebarMobileOpen : ''}`}>
        <div className={styles.brand}>
          {collapsed ? (
            <BrandLogo variant="mark" size="md" theme="dark" asLink={true} href="/dashboard" priority />
          ) : (
            <BrandLogo variant="full" size="xl" theme="dark" asLink={true} href="/dashboard" priority />
          )}
        </div>

        <nav className={styles.navigation} aria-label="Điều hướng quản trị">
          {navigation.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`${styles.navItem} ${isSelected(item.path) ? styles.navItemActive : ''}`}
              aria-current={isSelected(item.path) ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              onClick={() => { router.push(item.path); setMobileOpen(false); }}
            >
              <span className={styles.navIcon}>{item.icon}</span>
              {!collapsed && <span>{item.label}</span>}
            </button>
          ))}
        </nav>

        <div className={styles.sidebarBottom}>
          <button type="button" className={styles.navItem} onClick={() => router.push('/messages')} title={collapsed ? 'Hỗ trợ' : undefined}>
            <span className={styles.navIcon}><CustomerServiceOutlined /></span>
            {!collapsed && <span>Hỗ trợ</span>}
          </button>
          <button type="button" className={styles.navItem} onClick={() => setSidebarCollapsed(!collapsed)}>
            <span className={styles.navIcon}>{collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}</span>
            {!collapsed && <span>Thu gọn</span>}
          </button>
        </div>

        <div className={styles.account}>
          <Avatar size={38} src={user?.avatarUrl} className={styles.accountAvatar}>
            {user?.fullName?.charAt(0) || 'S'}
          </Avatar>
          {!collapsed && <div className={styles.accountCopy}><strong>{user?.fullName || 'Quản trị viên'}</strong><span>SUPER ADMIN</span></div>}
          {!collapsed && <Dropdown menu={{ items: accountMenu }} trigger={['click']} placement="topRight">
            <button className={styles.accountMore} aria-label="Tùy chọn tài khoản"><DownOutlined /></button>
          </Dropdown>}
        </div>
      </aside>

      <Layout className={styles.mainLayout}>
        <header className={styles.header}>
          <button className={styles.mobileMenuButton} onClick={() => setMobileOpen(true)} aria-label="Mở menu"><MenuUnfoldOutlined /></button>
          {pathname === '/dashboard' ? (
            <div className={styles.dashboardHeaderSpacer} aria-hidden="true" />
          ) : (
            <div className={styles.pageHeading}>
              <h1>{routeMeta.title}</h1>
              <p>{routeMeta.subtitle}</p>
            </div>
          )}
          <Space size={16} className={styles.headerActions}>
            <Badge count={unreadCount} size="small" color={themeTokens.brand.gold.chart}>
              <button className={styles.iconButton} aria-label="Thông báo" onClick={() => setNotificationsDrawerOpen(true)}><BellOutlined /></button>
            </Badge>
            <Dropdown menu={{ items: accountMenu }} trigger={['click']} placement="bottomRight">
              <button className={styles.headerAccount}>
                <Avatar size={36} src={user?.avatarUrl} className={styles.headerAvatar}>{user?.fullName?.charAt(0) || 'S'}</Avatar>
                <span className={styles.headerAccountName}>{user?.fullName || 'Quản trị viên'}</span>
                <DownOutlined className={styles.headerChevron} />
              </button>
            </Dropdown>
          </Space>
        </header>
        <main className={styles.content}>{children}</main>
      </Layout>
    </div>
  );
}

