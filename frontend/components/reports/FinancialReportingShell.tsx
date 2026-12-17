'use client';

import React, { createContext, useContext } from 'react';
import { FinancialReportingHubNav } from './FinancialReportingHubNav';

const FINANCIAL_HUB_PATHS = ['/reports', '/revenue', '/kpi'] as const;

const FinancialReportingHubContext = createContext(false);

export function isFinancialReportingHubPath(pathname?: string | null): boolean {
  if (!pathname) return false;
  return FINANCIAL_HUB_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

export function FinancialReportingHubProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <FinancialReportingHubContext.Provider value={true}>
      {children}
    </FinancialReportingHubContext.Provider>
  );
}

interface FinancialReportingShellProps {
  children: React.ReactNode;
  showNav?: boolean;
  className?: string;
}

/**
 * Shared layout container across /reports, /revenue, and /kpi.
 * Inside MainLayout, FinancialReportingHubNav is rendered once at the persistent
 * layout level so switching tabs never unmounts or shifts the navigation bar.
 * When a page is rendered standalone (e.g. unit tests), the shell renders it fallback.
 */
export function FinancialReportingShell({
  children,
  showNav = true,
  className = '',
}: FinancialReportingShellProps) {
  const isInsideHubLayout = useContext(FinancialReportingHubContext);

  return (
    <div className={`space-y-4 ${className}`.trim()}>
      {!isInsideHubLayout && showNav && <FinancialReportingHubNav />}
      {children}
    </div>
  );
}
