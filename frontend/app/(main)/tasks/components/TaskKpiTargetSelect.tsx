'use client';

import React, { useMemo } from 'react';
import { Select } from 'antd';
import { KpiCalculationMode, KpiPeriodType, KpiResultData } from '@/types/kpi';
import { useAllKpis, useKpiMe } from '@/hooks/use-kpis';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  getKpiMetricLabel,
  getKpiPeriodLabel,
  getKpiTargetCalculationMode,
} from '@/lib/kpi-display';

export interface TaskKpiTargetSelectProps {
  id?: string;
  'aria-label'?: string;
  value?: string | null;
  onChange?: (nextTargetId: string | null | undefined) => void;
  assignedTo?: string | null;
  disabled?: boolean;
  allowClear?: boolean;
  placeholder?: string;
}

export default function TaskKpiTargetSelect({
  id,
  'aria-label': ariaLabel,
  value,
  onChange,
  assignedTo,
  disabled = false,
  allowClear = true,
  placeholder = 'Gắn vào chỉ tiêu KPI nếu công việc phục vụ KPI',
}: TaskKpiTargetSelectProps) {
  const authUser = useAuthStore((state) => state.user);
  const canViewTeamKpis = useAuthStore(
    (state) =>
      Boolean(state.isExecutiveAdmin?.()) ||
      Boolean(state.hasPermission?.('kpi.view.team')) ||
      Boolean(state.hasPermission?.('kpi.view.all')) ||
      Boolean(
        state.isOperator?.() && state.hasPermission?.('dashboard.operator'),
      ),
  );
  const effectiveAssigneeId = assignedTo || authUser?.id;
  const isViewingOtherAssignee = Boolean(
    canViewTeamKpis && assignedTo && assignedTo !== authUser?.id,
  );

  // Query active current-month, current-quarter, and current-year targets so non-monthly KPIs remain selectable
  const monthlyMe = useKpiMe(
    { periodType: KpiPeriodType.MONTHLY, pageSize: 50 },
    !isViewingOtherAssignee,
  );
  const quarterlyMe = useKpiMe(
    { periodType: KpiPeriodType.QUARTERLY, pageSize: 50 },
    !isViewingOtherAssignee,
  );
  const yearlyMe = useKpiMe(
    { periodType: KpiPeriodType.YEARLY, pageSize: 50 },
    !isViewingOtherAssignee,
  );

  const monthlyTeam = useAllKpis(
    { periodType: KpiPeriodType.MONTHLY, userId: effectiveAssigneeId, pageSize: 50 },
    isViewingOtherAssignee,
  );
  const quarterlyTeam = useAllKpis(
    { periodType: KpiPeriodType.QUARTERLY, userId: effectiveAssigneeId, pageSize: 50 },
    isViewingOtherAssignee,
  );
  const yearlyTeam = useAllKpis(
    { periodType: KpiPeriodType.YEARLY, userId: effectiveAssigneeId, pageSize: 50 },
    isViewingOtherAssignee,
  );

  const isLoading = isViewingOtherAssignee
    ? monthlyTeam.isLoading || quarterlyTeam.isLoading || yearlyTeam.isLoading
    : monthlyMe.isLoading || quarterlyMe.isLoading || yearlyMe.isLoading;

  const options = useMemo(() => {
    const merged: KpiResultData[] = isViewingOtherAssignee
      ? [
          ...(monthlyTeam.data?.data || []),
          ...(quarterlyTeam.data?.data || []),
          ...(yearlyTeam.data?.data || []),
        ]
      : [
          ...(monthlyMe.data?.data || []),
          ...(quarterlyMe.data?.data || []),
          ...(yearlyMe.data?.data || []),
        ];

    const byTargetId = new Map<string, KpiResultData>();
    for (const item of merged) {
      if (!item.isLocked && !byTargetId.has(item.target.id)) {
        byTargetId.set(item.target.id, item);
      }
    }

    return Array.from(byTargetId.values())
      .sort((a, b) => {
        const aTask =
          getKpiTargetCalculationMode(a.target.metricCode, a.target.metricMeta) ===
          KpiCalculationMode.TASK_DRIVEN
            ? 0
            : 1;
        const bTask =
          getKpiTargetCalculationMode(b.target.metricCode, b.target.metricMeta) ===
          KpiCalculationMode.TASK_DRIVEN
            ? 0
            : 1;
        return aTask - bTask;
      })
      .map((item) => ({
        value: item.target.id,
        label: `${getKpiMetricLabel(item.target.metricCode, item.target.metricMeta)} · ${getKpiPeriodLabel(item.target.periodType)} (${item.target.periodStart} → ${item.target.periodEnd})`,
      }));
  }, [
    isViewingOtherAssignee,
    monthlyTeam.data?.data,
    quarterlyTeam.data?.data,
    yearlyTeam.data?.data,
    monthlyMe.data?.data,
    quarterlyMe.data?.data,
    yearlyMe.data?.data,
  ]);

  return (
    <Select
      id={id}
      aria-label={ariaLabel}
      value={value ?? undefined}
      onChange={(next) => onChange?.(next ?? null)}
      allowClear={allowClear}
      showSearch
      disabled={disabled}
      optionFilterProp="label"
      loading={isLoading}
      placeholder={placeholder}
      options={options}
    />
  );
}
