'use client';

import React, { useState } from 'react';
import { Card, Tabs, Table, Button, Tag, Space, Progress, DatePicker, Select } from 'antd';
import { PlusOutlined, UserOutlined, TeamOutlined, ReloadOutlined, EditOutlined } from '@ant-design/icons';
import { useKpiMe, useAllKpis, useSalesKpis } from '@/hooks/use-kpis';
import { KpiMetric, KpiPeriodType, KpiResultData, KpiTarget, KpiTargetSource } from '@/types/kpi';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  canSelfManageKpi,
  formatKpiMetricValue,
  getKpiAchievementStatus,
  getKpiMetricLabel,
  getKpiSourceMeta,
} from '@/lib/kpi-display';
import {
  getAntdPickerForPeriodType,
  resolveKpiPeriodBounds,
} from '@/lib/kpi-period';
import PersonalKpiGrid from '@/components/kpi/PersonalKpiGrid';
import KpiTargetModal from '@/components/kpi/KpiTargetModal';
import dayjs from 'dayjs';

export default function KpiDashboard() {
  const [activeTab, setActiveTab] = useState('me');
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [modalMode, setModalMode] = useState<'manager' | 'self'>('manager');
  const [editingTarget, setEditingTarget] = useState<KpiTarget | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<KpiPeriodType>(KpiPeriodType.MONTHLY);
  const [selectedDate, setSelectedDate] = useState<dayjs.Dayjs | null>(null);
  const authUser = useAuthStore((state) => state.user);
  const currentUserId = authUser?.id;
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canManage = hasPermission('kpi.manage');
  const canSelfSetKpi = canSelfManageKpi(authUser);
  const canViewTeam = hasPermission('kpi.view.team') || hasPermission('kpi.view.all');

  // Parse filters using exact calendar bounds for MONTHLY / QUARTERLY / YEARLY
  const { periodStart, periodEnd } = resolveKpiPeriodBounds(selectedPeriod, selectedDate);

  const { data: myKpisResp, isLoading: isLoadingMe, refetch: refetchMe } = useKpiMe({
    periodType: selectedPeriod,
    periodStart,
    periodEnd,
  }, activeTab === 'me');

  const { data: allKpisResp, isLoading: isLoadingAll, refetch: refetchAll } = useAllKpis({
    periodType: selectedPeriod,
    periodStart,
    periodEnd,
  }, canViewTeam && activeTab === 'all');

  const { data: salesKpisResp, isLoading: isLoadingSales, refetch: refetchSales } = useSalesKpis({
    periodType: selectedPeriod,
    periodStart,
    periodEnd,
  }, canViewTeam && activeTab === 'sales');

  const myKpis: KpiResultData[] = myKpisResp?.data || [];
  const allKpis: KpiResultData[] = allKpisResp?.data || [];
  const salesKpis: KpiResultData[] = salesKpisResp?.data || [];

  const handleRefresh = () => {
    if (activeTab === 'me') {
      refetchMe();
    } else if (activeTab === 'all') {
      refetchAll();
    } else {
      refetchSales();
    }
  };

  const columns = [
    {
      title: 'Nhân viên',
      key: 'user',
      render: (_: any, record: KpiResultData) => (
        <span className="font-semibold text-[var(--color-text)]">{record.target.user?.fullName || record.target.userId}</span>
      ),
    },
    {
      title: 'Loại KPI',
      dataIndex: ['target', 'metricCode'],
      key: 'metricCode',
      render: (metric: KpiMetric) => (
        <Tag className="skylux-status-neutral">{getKpiMetricLabel(metric)}</Tag>
      ),
    },
    {
      title: 'Nguồn',
      key: 'source',
      render: (_: any, record: KpiResultData) => {
        const meta = getKpiSourceMeta(record.target.source);
        return <Tag className={meta.className}>{meta.label}</Tag>;
      },
    },
    {
      title: 'Chỉ tiêu',
      key: 'targetValue',
      render: (_: any, record: KpiResultData) => (
        <span className="font-mono tabular-nums">{formatKpiMetricValue(record.target.metricCode, record.target.targetValue)}</span>
      ),
    },
    {
      title: 'Thực tế',
      key: 'actualValue',
      render: (_: any, record: KpiResultData) => (
        <span className="font-mono tabular-nums text-[var(--color-success)] font-semibold">{formatKpiMetricValue(record.target.metricCode, record.actualValue)}</span>
      ),
    },
    {
      title: 'Tiến độ',
      key: 'achievementRate',
      render: (_: any, record: KpiResultData) => {
        const statusMeta = getKpiAchievementStatus(
          record.actualValue,
          record.achievementRate,
        );
        let color = 'active';
        if (record.achievementRate >= 100) color = 'success';
        else if (record.achievementRate < 50) color = 'exception';

        return (
          <div className="space-y-1">
            <Progress
              percent={record.achievementRate}
              status={color as any}
              size="small"
              format={(percent) => (
                <span className="font-mono tabular-nums">{percent}%</span>
              )}
            />
            <Tag className={`${statusMeta.className} font-mono tabular-nums`}>
              {statusMeta.label}
            </Tag>
          </div>
        );
      },
    },
    ...(canManage ? [{
      title: 'Thao tác',
      key: 'actions',
      render: (_: any, record: KpiResultData) => {
        const isEditableByManager =
          !record.isLocked &&
          ((record.target.source || KpiTargetSource.COMPANY_ASSIGNED) !== KpiTargetSource.SELF_SET ||
            record.target.userId === currentUserId);

        if (!isEditableByManager) {
          return null;
        }

        return (
          <Button
            type="link"
            icon={<EditOutlined />}
            onClick={() => {
              setModalMode(
                record.target.source === KpiTargetSource.SELF_SET ? 'self' : 'manager',
              );
              setEditingTarget(record.target);
              setIsModalVisible(true);
            }}
          >
            Sửa
          </Button>
        );
      },
    }] : []),
  ];

  return (
    <Card className="shadow-xs border-[var(--color-border)]" styles={{ body: { padding: '20px 24px' } }}>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <Space wrap>
          <Select
            aria-label="Chu kỳ"
            value={selectedPeriod}
            onChange={(value) => setSelectedPeriod(value)}
            options={[
              { value: KpiPeriodType.MONTHLY, label: 'Hàng tháng' },
              { value: KpiPeriodType.QUARTERLY, label: 'Hàng quý' },
              { value: KpiPeriodType.YEARLY, label: 'Hàng năm' },
            ]}
            style={{ width: 130 }}
          />
          <DatePicker
            picker={getAntdPickerForPeriodType(selectedPeriod)}
            value={selectedDate ?? dayjs(periodStart)}
            onChange={(date) => setSelectedDate(date)}
            allowClear={false}
          />
          <Button icon={<ReloadOutlined />} onClick={handleRefresh}>Làm mới</Button>
        </Space>

        <Space wrap>
          {canSelfSetKpi && activeTab === 'me' && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setModalMode('self');
                setEditingTarget(null);
                setIsModalVisible(true);
              }}
            >
              Lập KPI cá nhân
            </Button>
          )}
          {canManage && canViewTeam && (activeTab === 'all' || activeTab === 'sales') && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setModalMode('manager');
                setEditingTarget(null);
                setIsModalVisible(true);
              }}
            >
              Giao KPI mới
            </Button>
          )}
        </Space>
      </div>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'me',
            label: (
              <span className="font-semibold flex items-center gap-2">
                <UserOutlined /> KPI Cá nhân
              </span>
            ),
            children: (
              <div className="mt-4">
                <PersonalKpiGrid
                  items={myKpis}
                  isLoading={isLoadingMe}
                  canEditSelfTargets={canSelfSetKpi}
                  currentUserId={currentUserId}
                  onEditSelfTarget={(target) => {
                    setModalMode('self');
                    setEditingTarget(target);
                    setIsModalVisible(true);
                  }}
                />
              </div>
            ),
          },
          ...(canViewTeam
            ? [
                {
                  key: 'all',
                  label: (
                    <span className="font-semibold flex items-center gap-2">
                      <TeamOutlined /> Quản lý KPI Nhân viên
                    </span>
                  ),
                  children: (
                    <Table
                      dataSource={allKpis}
                      columns={columns}
                      rowKey={(record) => record.target.id}
                      loading={isLoadingAll}
                      pagination={{ pageSize: 10, showSizeChanger: false }}
                      className="mt-4 border border-[var(--color-border)] rounded-lg overflow-hidden"
                    />
                  ),
                },
                {
                  key: 'sales',
                  label: (
                    <span className="font-semibold flex items-center gap-2">
                      <TeamOutlined /> KPI Sales
                    </span>
                  ),
                  children: (
                    <Table
                      dataSource={salesKpis}
                      columns={columns}
                      rowKey={(record) => record.target.id}
                      loading={isLoadingSales}
                      pagination={{ pageSize: 10, showSizeChanger: false }}
                      className="mt-4 border border-[var(--color-border)] rounded-lg overflow-hidden"
                    />
                  ),
                },
              ]
            : []),
        ]}
      />

      <KpiTargetModal
        open={isModalVisible}
        mode={modalMode}
        currentUserId={currentUserId}
        editingTarget={editingTarget}
        onCancel={() => {
          setIsModalVisible(false);
          setEditingTarget(null);
        }}
      />
    </Card>
  );
}
