'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { Avatar, Card, Empty, Skeleton, Table, Tag, Typography } from 'antd';
import {
  BarChartOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  FolderOpenOutlined,
  LineChartOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { TopSuppliersCard } from '@/components/dashboard/TopSuppliersCard';

import { useQuery } from '@tanstack/react-query';
import {
  useOperatorDashboard,
  useOperatorMonthlyTrend,
  useOperatorSalesSummary,
} from '@/hooks/dashboards';
import { useDossiersList } from '@/hooks/dossiers';
import { tasksService } from '@/services/tasks.service';
import { DossierItem } from '@/types/dossier';
import { TaskItem } from '@/types/task';
import { queryKeys } from '@/lib/query-keys';
import { formatCurrency } from '@/lib/financial-calculations';
import { WidgetErrorBoundary } from '@/components/common/widget-error-boundary';
import { RevenueBreakdownToggle, RevenueBreakdownMode } from '@/components/ceo/RevenueBreakdownToggle';
import { getRevenueDonutSlices, RevenueDonutChart } from '@/components/ceo/RevenueDonutChart';
import { themeTokens } from '@/lib/theme/tokens.config';
import OperatorMetricsGrid from './widgets/OperatorMetricsGrid';
import OperatorDossierStatusTable from './widgets/OperatorDossierStatusTable';
import OperatorQuickReminders from './widgets/OperatorQuickReminders';
import { getDossierStatusMeta } from '@/lib/dossier-status-metadata';
import { formatDate } from '@/lib/formatters';

const { Text } = Typography;

function getStatus(status?: string) {
  return getDossierStatusMeta(status);
}

function formatMoney(value?: number) {
  return formatCurrency(value);
}



export default function OperatorDashboard() {
  const [breakdownMode, setBreakdownMode] = React.useState<RevenueBreakdownMode>('MARKET_TYPE');

  // 1. Tiêu thụ 3 API Aggregations từ Backend (Siêu nhanh & có Cache)
  const { data: operatorData, isLoading: isLoadingOperator } = useOperatorDashboard();
  const { data: monthlyTrends = [], isLoading: isLoadingTrend } = useOperatorMonthlyTrend(6);
  const { data: salesSummary = [], isLoading: isLoadingSales } = useOperatorSalesSummary();

  // 2. Lấy 5 hồ sơ gần nhất & 5 việc khẩn cấp (Giới hạn limit: 5 thay vì 100)
  const { data: recentDossiersResponse, isLoading: isLoadingDossiers } = useDossiersList({
    page: 1,
    limit: 6,
  });
  const recentDossiers = recentDossiersResponse?.data || [];

  const { data: urgentTasksResponse, isLoading: isLoadingTasks } = useQuery({
    queryKey: queryKeys.tasks.list({ page: 1, limit: 5, status: 'IN_PROGRESS' }),
    queryFn: ({ signal }) => tasksService.getTasks({ page: 1, limit: 5, status: 'IN_PROGRESS' }, { signal }),
  });
  const urgentTasks = urgentTasksResponse?.data || [];

  // 3. Tính toán các chỉ số thống kê từ dữ liệu backend tổng hợp
  const totalMonthRevenue = useMemo(() => {
    if (!monthlyTrends.length) return 0;
    const latestMonth = monthlyTrends[monthlyTrends.length - 1];
    return latestMonth?.totalRevenue || 0;
  }, [monthlyTrends]);

  const activeDossiers = operatorData?.activeDossiersCount || 0;
  const overdueTasks = operatorData?.overdueTasksCount || 0;
  const totalSuppliers = operatorData?.totalSuppliers || 0;
  const priorityDossiers = useMemo(() => {
    return (
      operatorData?.priorityBreakdown
        ?.filter((p: { priority: string; count: number }) => ['HIGH', 'URGENT'].includes(p.priority))
        ?.reduce((sum: number, p: { priority: string; count: number }) => sum + p.count, 0) || 0
    );
  }, [operatorData?.priorityBreakdown]);

  // Top 5 Sales theo doanh thu và hồ sơ
  const topSalesRank = useMemo(() => {
    return [...salesSummary]
      .sort((a, b) => b.totalRevenue - a.totalRevenue || b.totalDossiers - a.totalDossiers)
      .slice(0, 5);
  }, [salesSummary]);

  const chartBreakdown = useMemo(
    () => breakdownMode === 'MARKET_TYPE'
      ? (operatorData?.revenueBreakdown || []).map((item) => ({ name: item.marketTypeName, amount: item.amount }))
      : (operatorData?.businessLineBreakdown || []).map((item) => ({ name: item.businessLineName, amount: item.amount })),
    [breakdownMode, operatorData?.businessLineBreakdown, operatorData?.revenueBreakdown],
  );
  const sortedChartBreakdown = useMemo(
    () => [...chartBreakdown].sort((a, b) => Number(b.amount) - Number(a.amount)),
    [chartBreakdown],
  );
  const chartBreakdownTotal = useMemo(
    () => sortedChartBreakdown.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [sortedChartBreakdown],
  );
  const donutSlices = useMemo(
    () => getRevenueDonutSlices(sortedChartBreakdown),
    [sortedChartBreakdown],
  );
  const supplierBreakdown = operatorData?.supplierBreakdown || [];

  const loading =
    isLoadingOperator ||
    isLoadingTrend ||
    isLoadingSales ||
    isLoadingDossiers ||
    isLoadingTasks;

  return (
    <div className="op-page space-y-4">
      {/* 1. THẺ KPI TỔNG QUAN */}
      <OperatorMetricsGrid
        totalDossiersCount={operatorData?.totalDossiersCount || 0}
        pendingApprovalsCount={operatorData?.pendingApprovalsCount || 0}
        activeDossiers={activeDossiers}
        priorityDossiers={priorityDossiers}
        totalSuppliers={totalSuppliers}
        isLoading={isLoadingOperator}
      />

      {/* 2. BẢNG XẾP HẠNG SALES */}
      <section className="grid gap-4 xl:grid-cols-4" aria-label="Báo cáo tiến độ và công việc">
        <Card
          className="op-card"
          title={<h2 className="text-[15px] font-bold text-slate-900 m-0 leading-normal">Top Sales theo Hiệu suất</h2>}
          extra={
            <Link href="/sales">
              Xem chi tiết <RightOutlined />
            </Link>
          }
        >
          {loading ? (
            <Skeleton active paragraph={{ rows: 6 }} />
          ) : topSalesRank.length ? (
            <div className="space-y-4">
              {topSalesRank.map((sales, index) => (
                <div key={sales.salesUserId} className="flex items-center gap-3">
                  <span className="op-rank">{index + 1}</span>
                  <Avatar size={32} style={{ backgroundColor: themeTokens.brand.primary[800] }}>
                    {sales.salesUserName.charAt(0)}
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <Text strong className="block truncate text-sm">
                      {sales.salesUserName}
                    </Text>
                    <Text className="text-xs text-[var(--color-text-muted)]">
                      {sales.totalDossiers} hồ sơ • {formatMoney(sales.totalRevenue)}
                    </Text>
                  </div>
                  <strong className="tabular-nums text-xs text-[var(--color-primary-600)]">
                    {sales.completionRate ? `${sales.completionRate}%` : `${sales.approvedDossiers} duyệt`}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu Sales" />
          )}
        </Card>

        <WidgetErrorBoundary title="Cơ cấu doanh thu theo cách phân loại">
          <div className="bg-white rounded-xl border border-[var(--color-border)] shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-5 flex flex-col justify-between h-full">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                <h2 className="text-[15px] font-bold text-slate-900 m-0 leading-normal">Cơ cấu doanh thu theo {breakdownMode === 'MARKET_TYPE' ? 'loại hình' : 'mảng'}</h2>
                <RevenueBreakdownToggle value={breakdownMode} onChange={setBreakdownMode} />
              </div>

              <div className="flex flex-col sm:flex-row items-center sm:justify-between gap-4 sm:gap-6 my-auto py-2">
                {chartBreakdown.length ? (
                  <RevenueDonutChart
                    items={sortedChartBreakdown}
                    total={chartBreakdownTotal}
                    ariaLabel="Cơ cấu doanh thu theo cách phân loại"
                    className="w-[132px] h-[132px] xl:w-[150px] xl:h-[150px] 2xl:w-[195px] 2xl:h-[195px] shrink-0"
                  />
                ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu doanh thu" />}

                <div className="w-full sm:flex-1 min-w-0 space-y-2 2xl:space-y-3">
                  {donutSlices.slice(0, 5).map((slice) => (
                    <div key={slice.name}>
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: slice.color }} />
                        <span className="text-[10px] 2xl:text-xs font-semibold text-slate-800 truncate" title={slice.name}>{slice.name}</span>
                      </div>
                      <div className="text-[9px] 2xl:text-[11px] text-slate-500 pl-4.5 font-medium tabular-nums">{formatCurrency(slice.amount)} ({Math.round(slice.percentage)}%)</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="text-xs text-slate-500 pt-3 border-t border-slate-100 mt-2">
              Tổng doanh thu: <span className="font-semibold text-slate-700 tabular-nums">{formatCurrency(chartBreakdownTotal)}</span>
            </div>
          </div>
        </WidgetErrorBoundary>

        <Card
          className="op-card"
          title={<h2 className="text-[15px] font-bold text-slate-900 m-0 leading-normal">Việc cần xử lý hôm nay</h2>}
          extra={
            <Link href="/tasks">
              Xem tất cả <RightOutlined />
            </Link>
          }
        >
          {loading ? (
            <Skeleton active />
          ) : urgentTasks.length ? (
            <div className="space-y-3">
              {urgentTasks.map((task: TaskItem) => (
                <div key={task.id} className="op-compact-row">
                  <ClockCircleOutlined
                    className={
                      task.priority === 'HIGH' || task.priority === 'URGENT'
                        ? 'text-[var(--color-danger)]'
                        : 'text-[var(--color-gold-strong)]'
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <Text strong className="block truncate text-sm">
                      {task.title}
                    </Text>
                    <Text className="text-xs text-[var(--color-text-muted)]">
                      {task.dueAt ? `Hạn: ${formatDate(task.dueAt)}` : 'Chưa đặt hạn'}
                    </Text>
                  </div>
                  <Tag
                    className={
                      task.priority === 'HIGH' || task.priority === 'URGENT'
                        ? 'skylux-status-danger'
                        : 'skylux-status-warning'
                    }
                  >
                    {task.priority === 'HIGH' || task.priority === 'URGENT' ? 'Cao' : 'Trung bình'}
                  </Tag>
                </div>
              ))}
            </div>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có công việc cần xử lý" />
          )}
        </Card>

        <OperatorQuickReminders
          overdueTasks={overdueTasks}
          priorityDossiers={priorityDossiers}
          totalSuppliers={totalSuppliers}
        />
      </section>

      {/* 3. BẢNG HỒ SƠ GẦN ĐÂY & NHẮC NHỞ */}
      <section className="grid gap-4 xl:grid-cols-[1.95fr_1.3fr]" aria-label="Hồ sơ và mạng lưới nhà cung cấp">
        <OperatorDossierStatusTable
          recentDossiers={recentDossiers}
          loading={loading}
        />

        <TopSuppliersCard suppliers={supplierBreakdown} titleAs="h2" />

      </section>
    </div>
  );
}
