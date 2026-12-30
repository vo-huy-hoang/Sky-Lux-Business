'use client';

import React, { useMemo, useState } from 'react';
import { App, Card, Tabs, Table, Button, Tag, Space, Progress, DatePicker, Select, Tooltip } from 'antd';
import {
  PlusOutlined,
  UserOutlined,
  TeamOutlined,
  ReloadOutlined,
  EditOutlined,
  AppstoreOutlined,
  LockOutlined,
  UnlockOutlined,
  PaperClipOutlined,
} from '@ant-design/icons';
import {
  useKpiMe,
  useAllKpis,
  useAssignableUsers,
  useRecordManualKpiActual,
  useToggleKpiResultLock,
} from '@/hooks/use-kpis';
import {
  KpiCalculationMode,
  KpiPeriodType,
  KpiResultData,
  KpiTarget,
  KpiTargetSource,
} from '@/types/kpi';
import { useAuthStore } from '@/lib/stores/auth-store';
import { canManageKpiCatalog } from '@/lib/authorization-policy';
import {
  KpiEmployeeOption,
  buildKpiEmployeeFilterOptions,
  buildKpiScopeFilterBadges,
  canSelfManageKpi,
  formatKpiMetricValue,
  getKpiAchievementStatus,
  getKpiMetricLabel,
  getKpiProgressStrokeColor,
  getKpiSourceMeta,
  getKpiTargetCalculationMode,
} from '@/lib/kpi-display';
import { useKpiScopeLookups } from '@/hooks/use-kpi-scope-lookups';
import {
  getAntdPickerForPeriodType,
  resolveKpiPeriodBounds,
} from '@/lib/kpi-period';
import PersonalKpiGrid from '@/components/kpi/PersonalKpiGrid';
import KpiTargetModal from '@/components/kpi/KpiTargetModal';
import KpiCatalogDrawer from '@/components/kpi/KpiCatalogDrawer';
import KpiEvidenceDrawer from '@/components/kpi/KpiEvidenceDrawer';
import KpiManualActualModal from '@/components/kpi/KpiManualActualModal';
import KpiCompleteModal from '@/components/kpi/KpiCompleteModal';
import dayjs from 'dayjs';

export default function KpiDashboard() {
  const { message } = App.useApp();
  const [activeTab, setActiveTab] = useState('me');
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [isCatalogVisible, setIsCatalogVisible] = useState(false);
  const [modalMode, setModalMode] = useState<'manager' | 'self'>('manager');
  const [editingTarget, setEditingTarget] = useState<KpiTarget | null>(null);
  const [inspectedKpi, setInspectedKpi] = useState<KpiResultData | null>(null);
  const [manualActualKpi, setManualActualKpi] = useState<KpiResultData | null>(null);
  const [completingKpi, setCompletingKpi] = useState<KpiResultData | null>(null);
  const [pendingFilesByTarget, setPendingFilesByTarget] = useState<Record<string, File[]>>({});
  const [selectedPeriod, setSelectedPeriod] = useState<KpiPeriodType>(KpiPeriodType.MONTHLY);
  const [selectedDate, setSelectedDate] = useState<dayjs.Dayjs | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<KpiEmployeeOption | null>(null);
  const [allPage, setAllPage] = useState(1);
  const teamPageSize = 20;
  const authUser = useAuthStore((state) => state.user);
  const currentUserId = authUser?.id;
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canManage = hasPermission('kpi.manage');
  const canSelfSetKpi = canSelfManageKpi(authUser);
  const canViewTeam = hasPermission('kpi.view.team') || hasPermission('kpi.view.all');
  const canEditCatalog = canManageKpiCatalog(authUser);

  // Parse filters using exact calendar bounds for MONTHLY / QUARTERLY / YEARLY
  const { periodStart, periodEnd } = resolveKpiPeriodBounds(selectedPeriod, selectedDate);

  const { data: myKpisResp, isLoading: isLoadingMe, refetch: refetchMe } = useKpiMe({
    periodType: selectedPeriod,
    periodStart,
    periodEnd,
  }, activeTab === 'me');

  const isTeamTabActive = canViewTeam && activeTab === 'all';
  const selectedUserId = selectedEmployee?.value;

  const { data: allKpisResp, isLoading: isLoadingAll, refetch: refetchAll } = useAllKpis({
    periodType: selectedPeriod,
    periodStart,
    periodEnd,
    userId: selectedUserId,
    page: allPage,
    pageSize: teamPageSize,
  }, isTeamTabActive);

  const { data: assigneesResp, isLoading: isLoadingAssignees } = useAssignableUsers(
    isTeamTabActive,
  );

  const myKpis: KpiResultData[] = myKpisResp?.data || [];
  const allKpis: KpiResultData[] = useMemo(
    () => allKpisResp?.data || [],
    [allKpisResp?.data],
  );
  const employeeFilterOptions = useMemo(
    () =>
      buildKpiEmployeeFilterOptions(
        assigneesResp?.data || [],
        allKpis,
        selectedEmployee,
      ),
    [assigneesResp?.data, allKpis, selectedEmployee],
  );
  const scopeLookups = useKpiScopeLookups(allKpis);
  const recordManualMutation = useRecordManualKpiActual();
  const toggleLockMutation = useToggleKpiResultLock();

  const handleQuickIncrement = async (record: KpiResultData) => {
    try {
      await recordManualMutation.mutateAsync({
        targetId: record.target.id,
        data: { incrementBy: 1 },
      });
      message.success('Đã cộng +1 cho chỉ tiêu KPI');
    } catch (error: any) {
      message.error(error?.message || 'Không thể cập nhật số KPI');
    }
  };

  const handleToggleLock = async (record: KpiResultData) => {
    const nextLocked = !Boolean(record.isLocked);
    try {
      await toggleLockMutation.mutateAsync({
        targetId: record.target.id,
        isLocked: nextLocked,
      });
      message.success(nextLocked ? 'Đã chốt & khóa kỳ KPI' : 'Đã mở khóa kỳ KPI');
    } catch (error: any) {
      message.error(error?.message || 'Không thể thay đổi trạng thái khóa KPI');
    }
  };

  const handleRefresh = () => {
    if (activeTab === 'me') {
      refetchMe();
    } else {
      refetchAll();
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
      render: (metric: string, record: KpiResultData) => {
        const scopeBadges = buildKpiScopeFilterBadges(
          record.target.scopeFilters ?? record.target.metricMeta?.scopeFilters,
          scopeLookups,
        );
        return (
          <div className="flex flex-wrap items-center gap-1">
            <Tag className="skylux-status-neutral m-0">
              {getKpiMetricLabel(metric, record.target.metricMeta)}
            </Tag>
            {scopeBadges.map((badge) => (
              <Tag key={badge.key} className="skylux-status-neutral m-0 text-[11px]">
                {badge.label}
              </Tag>
            ))}
          </div>
        );
      },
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
        <span className="font-mono tabular-nums">
          {formatKpiMetricValue(
            record.target.metricCode,
            record.target.targetValue,
            record.target.metricMeta,
          )}
        </span>
      ),
    },
    {
      title: 'Thực tế',
      key: 'actualValue',
      render: (_: any, record: KpiResultData) => (
        <span className="font-mono tabular-nums text-[var(--color-success)] font-semibold">
          {formatKpiMetricValue(
            record.target.metricCode,
            record.actualValue,
            record.target.metricMeta,
          )}
        </span>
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
        const strokeColor = getKpiProgressStrokeColor(record.achievementRate);

        return (
          <div className="space-y-1">
            <Progress
              percent={record.achievementRate}
              strokeColor={strokeColor}
              showInfo
              size="small"
              format={(percent) => (
                <span className="font-mono tabular-nums">{percent}%</span>
              )}
            />
            <Tag className={`${statusMeta.className} font-mono tabular-nums`}>
              {statusMeta.label}
            </Tag>
            {record.isLocked && (
              <Tag icon={<LockOutlined />} className="skylux-status-neutral m-0">
                Đã chốt
              </Tag>
            )}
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
        const calcMode = getKpiTargetCalculationMode(
          record.target.metricCode,
          record.target.metricMeta,
        );
        const isManualUnlocked =
          !record.isLocked && calcMode === KpiCalculationMode.MANUAL;

        return (
          <div
            className="flex flex-wrap items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {isManualUnlocked && (
              <>
                <Button
                  size="small"
                  loading={recordManualMutation.isPending}
                  onClick={() => handleQuickIncrement(record)}
                >
                  +1
                </Button>
                <Button
                  size="small"
                  onClick={() => setManualActualKpi(record)}
                >
                  Nhập số
                </Button>
              </>
            )}
            {isEditableByManager && (
              <Button
                type="link"
                size="small"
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
            )}
            <Tooltip
              title={
                record.attachmentCount && record.attachmentCount > 0
                  ? `Xem dẫn chứng & tải ${record.attachmentCount} tệp đính kèm`
                  : 'Xem hồ sơ, ghi chú & tệp đính kèm dẫn chứng'
              }
            >
              <Button
                size="small"
                type="link"
                icon={<PaperClipOutlined />}
                onClick={() => setInspectedKpi(record)}
              >
                {record.attachmentCount && record.attachmentCount > 0
                  ? `Dẫn chứng (${record.attachmentCount})`
                  : 'Dẫn chứng'}
              </Button>
            </Tooltip>
            <Tooltip
              title={
                record.isLocked
                  ? 'Mở khóa kỳ KPI để tiếp tục cập nhật'
                  : 'Chốt & khóa số liệu kỳ KPI'
              }
            >
              <Button
                size="small"
                type="text"
                icon={record.isLocked ? <UnlockOutlined /> : <LockOutlined />}
                loading={toggleLockMutation.isPending}
                onClick={() => handleToggleLock(record)}
              >
                {record.isLocked ? 'Mở khóa' : 'Chốt số'}
              </Button>
            </Tooltip>
          </div>
        );
      },
    }] : []),
  ];

  return (
    <Card className="shadow-xs border-[var(--color-border)]" styles={{ body: { padding: '20px 24px' } }}>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <Space wrap>
          <Select
            size="large"
            aria-label="Chu kỳ"
            value={selectedPeriod}
            onChange={(value) => {
              setSelectedPeriod(value);
              setAllPage(1);
            }}
            options={[
              { value: KpiPeriodType.MONTHLY, label: 'Hàng tháng' },
              { value: KpiPeriodType.QUARTERLY, label: 'Hàng quý' },
              { value: KpiPeriodType.YEARLY, label: 'Hàng năm' },
            ]}
            style={{ width: 130 }}
          />
          <DatePicker
            size="large"
            picker={getAntdPickerForPeriodType(selectedPeriod)}
            value={selectedDate ?? dayjs(periodStart)}
            onChange={(date) => {
              setSelectedDate(date);
              setAllPage(1);
            }}
            allowClear={false}
          />
          {isTeamTabActive && (
            <Select
              size="large"
              allowClear
              showSearch
              optionFilterProp="label"
              aria-label="Lọc theo nhân viên"
              placeholder="Tất cả nhân viên"
              loading={isLoadingAssignees}
              value={selectedUserId}
              onChange={(value, option) => {
                if (!value) {
                  setSelectedEmployee(null);
                } else {
                  const matched =
                    !Array.isArray(option) && option && 'label' in option
                      ? String(option.label)
                      : employeeFilterOptions.find((item) => item.value === value)
                          ?.label || value;
                  setSelectedEmployee({ value, label: matched });
                }
                setAllPage(1);
              }}
              options={employeeFilterOptions}
              style={{ minWidth: 220 }}
            />
          )}
          <Button size="large" icon={<ReloadOutlined />} onClick={handleRefresh}>
            Làm mới
          </Button>
        </Space>

        <Space wrap>
          {canEditCatalog && (
            <Button
              icon={<AppstoreOutlined />}
              onClick={() => setIsCatalogVisible(true)}
            >
              Danh mục loại KPI
            </Button>
          )}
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
          {canManage && isTeamTabActive && (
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
              <span className="font-semibold inline-flex items-center gap-2">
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
                  pendingFilesByTarget={pendingFilesByTarget}
                  onChangePendingFiles={(targetId, nextFiles) =>
                    setPendingFilesByTarget((prev) => {
                      const next = { ...prev };
                      if (nextFiles.length === 0) {
                        delete next[targetId];
                      } else {
                        next[targetId] = nextFiles;
                      }
                      return next;
                    })
                  }
                  onInspectTarget={(kpi) => setInspectedKpi(kpi)}
                  onCompleteTarget={(kpi) => setCompletingKpi(kpi)}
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
                    <span className="font-semibold inline-flex items-center gap-2">
                      <TeamOutlined /> Quản lý KPI Nhân viên
                    </span>
                  ),
                  children: (
                    <Table
                      dataSource={allKpis}
                      columns={columns}
                      rowKey={(record) => record.target.id}
                      loading={isLoadingAll}
                      onRow={(record) => ({
                        onClick: () => setInspectedKpi(record),
                        className: 'cursor-pointer',
                      })}
                      pagination={{
                        current: allPage,
                        pageSize: teamPageSize,
                        total: allKpisResp?.meta?.total ?? allKpis.length,
                        onChange: setAllPage,
                        showSizeChanger: false,
                      }}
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

      {canEditCatalog && (
        <KpiCatalogDrawer
          open={isCatalogVisible}
          onClose={() => setIsCatalogVisible(false)}
        />
      )}

      <KpiEvidenceDrawer
        open={Boolean(inspectedKpi)}
        kpi={inspectedKpi}
        onClose={() => setInspectedKpi(null)}
      />

      <KpiManualActualModal
        open={Boolean(manualActualKpi)}
        kpi={manualActualKpi}
        onCancel={() => setManualActualKpi(null)}
      />

      <KpiCompleteModal
        open={Boolean(completingKpi)}
        kpi={completingKpi}
        initialFiles={
          completingKpi ? pendingFilesByTarget[completingKpi.target.id] : undefined
        }
        onCompleted={(targetId) =>
          setPendingFilesByTarget((prev) => {
            if (!(targetId in prev)) return prev;
            const next = { ...prev };
            delete next[targetId];
            return next;
          })
        }
        onCancel={() => setCompletingKpi(null)}
      />
    </Card>
  );
}
