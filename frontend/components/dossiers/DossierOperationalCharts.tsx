'use client';

import React, { useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Segmented, Skeleton } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { BarElement, ChartOptions, Plugin } from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import '@/lib/chart-setup';
import { DossierItem } from '@/types/dossier';
import { WidgetErrorBoundary } from '@/components/common/widget-error-boundary';
import { themeTokens } from '@/lib/theme/tokens.config';
import { getDossierStatusMeta } from '@/lib/dossier-status-metadata';
import { queryKeys } from '@/lib/query-keys';
import { dashboardsService } from '@/services/dashboards.service';
import type { SalesDossierTrendPeriod } from '@/types/dashboard';

const salesDossierValueLabels: Plugin<'bar'> = {
  id: 'salesDossierValueLabels',
  afterDatasetsDraw(chart) {
    const { ctx, chartArea } = chart;
    const bars = chart.getDatasetMeta(0).data as BarElement[];
    const values = chart.data.datasets[0]?.data || [];
    ctx.save();
    ctx.font = `${chart.width < 480 ? 10 : 12}px ${themeTokens.font.sans}`;
    ctx.fillStyle = themeTokens.neutral.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    let previousRight = -Infinity;
    bars.forEach((bar, index) => {
      const value = values[index];
      if (typeof value !== 'number') return;
      const label = value.toLocaleString('vi-VN');
      const halfWidth = ctx.measureText(label).width / 2;
      if (bar.x - halfWidth < previousRight + 4 || bar.x < chartArea.left || bar.x > chartArea.right) return;
      ctx.fillText(label, bar.x, bar.y - 4);
      previousRight = bar.x + halfWidth;
    });
    ctx.restore();
  },
};

function getStatus(status?: string) {
  return getDossierStatusMeta(status);
}

function buildDailyCounts(items: DossierItem[]) {
  const days = Array.from({ length: 14 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (13 - index));
    return date;
  });

  return days.map((day) => {
    const key = day.toISOString().split('T')[0];
    const count = items.filter((item) => {
      if (!item.createdAt) return false;
      return item.createdAt.split('T')[0] === key;
    }).length;

    return {
      label: new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
      }).format(day),
      count,
    };
  });
}

interface DossierOperationalChartsProps {
  dossiers: DossierItem[];
  isLoadingDossiers: boolean;
  salesUserId?: string;
}

export default function DossierOperationalCharts({
  dossiers,
  isLoadingDossiers,
  salesUserId,
}: DossierOperationalChartsProps) {
  const [period, setPeriod] = useState<SalesDossierTrendPeriod>('DAILY');
  const salesTrend = useQuery({
    queryKey: queryKeys.dashboards.salesDossierTrend(salesUserId || '', period),
    queryFn: ({ signal }) => dashboardsService.getSalesDossierTrend(period, { signal }),
    enabled: Boolean(salesUserId),
  });
  const dailyCounts = useMemo(() => buildDailyCounts(dossiers), [dossiers]);
  const trendCounts = salesUserId ? salesTrend.data || [] : dailyCounts;
  const periodLabel = period === 'DAILY' ? 'ngày' : period === 'MONTHLY' ? 'tháng' : 'năm';
  const statusCounts = useMemo(() => {
    return dossiers.reduce<Record<string, number>>((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {});
  }, [dossiers]);

  const barOptions: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    layout: salesUserId ? { padding: { top: 20 } } : undefined,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (context: any) => `${context.parsed.y} hồ sơ`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: { color: themeTokens.neutral.textMuted, font: { size: 12 } },
      },
      y: {
        beginAtZero: true,
        grid: { color: themeTokens.neutral.divider },
        border: { display: false },
        ticks: { color: themeTokens.neutral.textMuted, precision: 0, font: { size: 12 } },
      },
    },
  };

  const barData = {
    labels: trendCounts.map((item) => item.label),
    datasets: [
      {
        data: trendCounts.map((item) => item.count),
        backgroundColor: salesUserId ? themeTokens.charts.salesDossierTrendBar : themeTokens.brand.primary[700],
        borderRadius: salesUserId ? 0 : 999,
        borderSkipped: false,
        ...(salesUserId
          ? { categoryPercentage: 0.82, barPercentage: 0.94, maxBarThickness: 64 }
          : { barThickness: 18 }),
      },
    ],
  };

  const doughnutLabels = Object.keys(statusCounts);
  const doughnutData = {
    labels: doughnutLabels.map((status) => getStatus(status).label),
    datasets: [
      {
        data: doughnutLabels.map((status) => statusCounts[status]),
        backgroundColor: doughnutLabels.map((status) => getStatus(status).color),
        borderColor: themeTokens.neutral.surface,
        borderWidth: 4,
        hoverOffset: 4,
      },
    ],
  };

  return (
    <>
      <Col xs={24} xl={14}>
        <WidgetErrorBoundary title="Hồ sơ tạo theo thời gian">
          <Card
            className="skylux-card h-full"
            title={<span className="font-bold text-slate-900">Hồ sơ tạo theo {periodLabel}</span>}
            extra={salesUserId && (
              <Segmented
                aria-label="Khoảng thời gian biểu đồ hồ sơ"
                size="small"
                value={period}
                onChange={(value) => setPeriod(value as SalesDossierTrendPeriod)}
                options={[
                  { label: 'Ngày', value: 'DAILY' },
                  { label: 'Tháng', value: 'MONTHLY' },
                  { label: 'Năm', value: 'YEARLY' },
                ]}
              />
            )}
          >
            <div className="h-[288px]">
              {(salesUserId ? salesTrend.isLoading : isLoadingDossiers) ? (
                <Skeleton active paragraph={{ rows: 8 }} />
              ) : salesUserId && salesTrend.isError ? (
                <Alert
                  type="error"
                  showIcon
                  title="Không thể tải thống kê hồ sơ"
                  action={<Button size="small" onClick={() => salesTrend.refetch()}>Thử lại</Button>}
                />
              ) : trendCounts.length && (salesUserId || dossiers.length) ? (
                <Bar
                  data={barData}
                  options={barOptions}
                  plugins={salesUserId ? [salesDossierValueLabels] : []}
                  aria-label={`Hồ sơ tạo theo ${periodLabel}`}
                  role="img"
                />
              ) : (
                <Empty description="Chưa có dữ liệu hồ sơ để hiển thị biểu đồ" />
              )}
            </div>
          </Card>
        </WidgetErrorBoundary>
      </Col>
      <Col xs={24} md={12} xl={5}>
        <WidgetErrorBoundary title="Hồ sơ theo trạng thái">
          <Card
            className="skylux-card h-full"
            title={<span className="font-bold text-slate-900">Hồ sơ theo trạng thái</span>}
          >
            <div className="relative h-[260px]">
              {isLoadingDossiers ? (
                <Skeleton active paragraph={{ rows: 6 }} />
              ) : doughnutLabels.length ? (
                <>
                  <Doughnut
                    data={doughnutData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      cutout: '66%',
                      plugins: { legend: { display: false } },
                    }}
                  />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="text-center">
                      <div className="text-xs text-slate-500">Tổng số</div>
                      <div className="text-3xl font-bold text-slate-900">{dossiers.length}</div>
                    </div>
                  </div>
                </>
              ) : (
                <Empty description="Chưa có dữ liệu trạng thái" />
              )}
            </div>
            <div className="mt-4 space-y-2">
              {doughnutLabels.map((status) => {
                const config = getStatus(status);
                return (
                  <div key={status} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: config.color }}
                      />
                      {config.label}
                    </span>
                    <span className="font-semibold text-slate-800">{statusCounts[status]}</span>
                  </div>
                );
              })}
            </div>
          </Card>
        </WidgetErrorBoundary>
      </Col>
    </>
  );
}
