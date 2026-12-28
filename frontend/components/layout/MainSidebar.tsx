'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BrandLogo } from '@/components/ui';
import { Layout, Menu } from 'antd';
import type { MenuProps } from 'antd';
import { useUIStore } from '@/lib/stores/ui-store';
import {
  getAccessibleRoutes,
  getActiveMenuKey,
  type UserContext,
} from '@/lib/routes.config';
import { isRouteVisibleInNavigation } from '@/lib/authorization-policy';
import { themeTokens } from '@/lib/theme/tokens.config';

const { Sider } = Layout;


interface MainSidebarProps {
  userCtx: UserContext;
}

export function MainSidebar({ userCtx }: MainSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const collapsed = useUIStore((state) => state.sidebarCollapsed);
  const setSidebarCollapsed = useUIStore((state) => state.setSidebarCollapsed);
  const [isMobile, setIsMobile] = useState(false);
  const prefetchedRoutesRef = useRef<Set<string>>(new Set());


  // Prefetch only the route the user is about to open. Eagerly prefetching
  // every route makes Next.js compile every page in development on mount.
  const prefetchRoute = useCallback(
    (path: string) => {
      if (prefetchedRoutesRef.current.has(path)) return;
      prefetchedRoutesRef.current.add(path);
      router.prefetch(path);
    },
    [router],
  );

  const menuItems: MenuProps['items'] = useMemo(() => {
    const navigationRoutes = getAccessibleRoutes(userCtx).filter(
      (route) =>
        route.path !== '/messages' &&
        isRouteVisibleInNavigation(route, userCtx),
    );
    return navigationRoutes.map((r) => ({
      key: r.key,
      icon: r.icon,
      label: (
        <Link
          href={r.path}
          prefetch={false}
          className="skylux-side-menu-link"
          onMouseEnter={() => prefetchRoute(r.path)}
          onFocus={() => prefetchRoute(r.path)}
        >
          {typeof r.label === 'function' ? r.label(userCtx) : r.label}
        </Link>
      ),
    }));
  }, [prefetchRoute, userCtx]);

  const selectedKey = useMemo(() => {
    return getActiveMenuKey(pathname, userCtx);
  }, [pathname, userCtx]);

  const handleMenuClick: MenuProps['onClick'] = ({ key, domEvent }) => {
    if (domEvent.metaKey || domEvent.ctrlKey || domEvent.shiftKey || domEvent.altKey) return;
    const target = domEvent.target;
    const clickedLink = target instanceof Element && Boolean(target.closest('a'));
    if (!clickedLink && key && key !== pathname) {
      router.push(key);
    }
    if (isMobile) {
      setSidebarCollapsed(true);
    }
  };

  return (
    <>
      {isMobile && !collapsed && (
        <div
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs transition-opacity"
          onClick={() => setSidebarCollapsed(true)}
          aria-hidden="true"
        />
      )}
      <Sider
        trigger={null}
        collapsible
        collapsed={collapsed}
        width={238}
        collapsedWidth={isMobile ? 0 : 72}
        breakpoint="lg"
        onBreakpoint={(broken) => {
          setIsMobile(broken);
          setSidebarCollapsed(broken);
        }}
        theme="dark"
        className="skylux-sidebar"
        style={{
          overflow: 'auto',
          height: '100dvh',
          position: isMobile ? 'fixed' : 'sticky',
          top: 0,
          left: 0,
          zIndex: isMobile ? 40 : undefined,
          backgroundColor: themeTokens.brand.primary[950],
        }}
      >
        <div
          className={`pt-5 pb-5 transition-all duration-200 ${
            collapsed ? 'px-0 flex justify-center items-center' : 'px-5 flex items-center'
          }`}
        >
          {collapsed ? (
            <BrandLogo variant="mark" size="md" theme="dark" asLink={true} href="/dashboard" priority />
          ) : (
            <BrandLogo variant="full" size="xl" theme="dark" asLink={true} href="/dashboard" priority />
          )}
        </div>

        <Menu
          mode="inline"
          selectedKeys={[selectedKey]}
          items={menuItems}
          onClick={handleMenuClick}
          className="skylux-side-menu border-r-0 px-3 pb-6 font-semibold"
          style={{ background: 'transparent' }}
        />
      </Sider>
    </>
  );
}

export default MainSidebar;
