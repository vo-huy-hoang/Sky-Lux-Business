'use client';

import React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  FileTextOutlined,
  BarChartOutlined,
} from '@ant-design/icons';

export interface ReportingTab {
  key: string;
  path: string;
  label: string;
  description: string;
  icon: React.ReactNode;
}

export const REPORTING_TABS: ReportingTab[] = [
  {
    key: 'reports',
    path: '/reports',
    label: 'Báo cáo quản trị',
    description: 'Xuất dữ liệu & báo cáo tổng hợp',
    icon: <FileTextOutlined />,
  },
  {
    key: 'revenue',
    path: '/revenue',
    label: 'Doanh thu & Chi phí',
    description: 'Phân tích dòng tiền, doanh số & nhà cung cấp',
    icon: <BarChartOutlined />,
  },
];

interface FinancialReportingHubNavProps {
  className?: string;
}

export function FinancialReportingHubNav({ className = '' }: FinancialReportingHubNavProps) {
  const pathname = usePathname();
  const router = useRouter();

  const activeTabKey = React.useMemo(() => {
    if (!pathname) return 'reports';
    if (pathname === '/revenue' || pathname.startsWith('/revenue/')) return 'revenue';
    return 'reports';
  }, [pathname]);

  const handleTabClick = (path: string) => {
    if (pathname !== path) {
      router.push(path);
    }
  };

  return (
    <div
      data-testid="financial-reporting-hub-nav"
      className={`mb-6 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 shadow-xs ${className}`}
    >
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 px-2 py-1">
        {/* Navigation Tabs Pill Container */}
        <nav
          className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 overflow-x-auto"
          aria-label="Điều hướng Báo cáo & Tài chính"
        >
          {REPORTING_TABS.map((tab) => {
            const isActive = tab.key === activeTabKey;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabClick(tab.path)}
                data-testid={`tab-${tab.key}`}
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-[var(--color-primary-950)] text-white shadow-xs'
                    : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="text-base" aria-hidden="true">{tab.icon}</span>
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default FinancialReportingHubNav;
