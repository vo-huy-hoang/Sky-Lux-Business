'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  App,
  Button,
  Col,
  DatePicker,
  Divider,
  Form,
  InputNumber,
  Modal,
  Row,
  Select,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  useCreateKpiTarget,
  useUpdateKpiTarget,
  useAssignableUsers,
  useKpiMetrics,
} from '@/hooks/use-kpis';
import {
  KpiCalculationMode,
  KpiMetricCategory,
  KpiMetricDefinition,
  KpiMetricMetaSummary,
  KpiPeriodType,
  KpiTarget,
  KpiTargetSource,
  KpiValueFormat,
} from '@/types/kpi';
import { useAuthStore } from '@/lib/stores/auth-store';
import { canManageKpiCatalog } from '@/lib/authorization-policy';
import {
  DEFAULT_KPI_METRIC_DEFINITIONS,
  KPI_CATEGORY_ORDER,
  getKpiCategoryLabel,
  normalizeClientScopeFilters,
} from '@/lib/kpi-display';
import {
  getAntdPickerForPeriodType,
  resolveKpiPeriodBounds,
} from '@/lib/kpi-period';
import KpiMetricFormModal from './KpiMetricFormModal';
import KpiScopeFiltersFields from './KpiScopeFiltersFields';

export interface KpiTargetModalProps {
  open: boolean;
  editingTarget?: KpiTarget | null;
  mode?: 'manager' | 'self';
  currentUserId?: string;
  onCancel: () => void;
}

function getMetricValueAffixes(metric?: Partial<KpiMetricMetaSummary>) {
  if (!metric) {
    return { hint: undefined, suffix: undefined };
  }
  if (metric.valueFormat === KpiValueFormat.CURRENCY) {
    return {
      hint: `Đơn vị: ${metric.unitLabel || 'VNĐ'} (ví dụ: 50,000,000)`,
      suffix: metric.unitLabel || 'đ',
    };
  }
  if (metric.valueFormat === KpiValueFormat.PERCENT) {
    return {
      hint: `Đơn vị: Phần trăm (${metric.unitLabel || '%'})`,
      suffix: metric.unitLabel || '%',
    };
  }
  return {
    hint: `Đơn vị: ${metric.unitLabel || 'số lượng'}`,
    suffix: metric.unitLabel || undefined,
  };
}

export default function KpiTargetModal(props: KpiTargetModalProps) {
  if (!props.open) return null;
  return <KpiTargetModalInner {...props} />;
}

function KpiTargetModalInner({
  open,
  editingTarget,
  mode,
  currentUserId,
  onCancel,
}: KpiTargetModalProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [quickMetricOpen, setQuickMetricOpen] = useState(false);
  const createMutation = useCreateKpiTarget();
  const updateMutation = useUpdateKpiTarget();
  const authUser = useAuthStore((state) => state.user);
  const authUserId = authUser?.id;
  const canViewTeam = useAuthStore((state) =>
    Boolean(state.hasPermission?.('kpi.view.team') || state.hasPermission?.('kpi.view.all')),
  );

  const isSelfMode = mode === 'self' || (mode !== 'manager' && !canViewTeam);
  const canManageCatalog = !isSelfMode && canManageKpiCatalog(authUser);
  const resolvedSelfUserId = editingTarget?.userId || currentUserId || authUserId;
  const isEditing = Boolean(editingTarget?.id);

  const { data: assigneesResponse, isLoading: isLoadingAssignees } = useAssignableUsers(
    open && !isSelfMode,
  );
  const assignees = assigneesResponse?.data || [];

  const metricsQuery = useKpiMetrics?.(false, open);
  const activeMetrics: KpiMetricMetaSummary[] = useMemo(() => {
    const list = metricsQuery?.data?.data;
    return Array.isArray(list) && list.length > 0 ? list : DEFAULT_KPI_METRIC_DEFINITIONS;
  }, [metricsQuery?.data?.data]);

  const groupedMetricOptions = useMemo(() => {
    const groups: Array<{
      label: string;
      options: Array<{ value: string; label: string; metric: KpiMetricMetaSummary }>;
    }> = [];

    const orderedCategories: KpiMetricMetaSummary['category'][] = [];
    for (const metric of activeMetrics) {
      if (
        KPI_CATEGORY_ORDER.includes(metric.category) &&
        !orderedCategories.includes(metric.category)
      ) {
        orderedCategories.push(metric.category);
      }
    }
    for (const fallbackCategory of KPI_CATEGORY_ORDER) {
      if (!orderedCategories.includes(fallbackCategory)) {
        orderedCategories.push(fallbackCategory);
      }
    }

    for (const category of orderedCategories) {
      const items = activeMetrics.filter((m) => m.category === category);
      if (items.length > 0) {
        groups.push({
          label: getKpiCategoryLabel(category),
          options: items.map((m) => ({
            value: m.code,
            label: m.name,
            metric: m,
          })),
        });
      }
    }

    const otherItems = activeMetrics.filter(
      (m) => !KPI_CATEGORY_ORDER.includes(m.category),
    );
    if (otherItems.length > 0) {
      groups.push({
        label: 'Chỉ số khác',
        options: otherItems.map((m) => ({
          value: m.code,
          label: m.name,
          metric: m,
        })),
      });
    }

    if (
      isEditing &&
      editingTarget &&
      !activeMetrics.some((m) => m.code === editingTarget.metricCode)
    ) {
      groups.push({
        label: 'Chỉ số ngừng sử dụng (lịch sử)',
        options: [
          {
            value: editingTarget.metricCode,
            label: editingTarget.metricMeta?.name || editingTarget.metricCode,
            metric:
              editingTarget.metricMeta ?? {
                code: editingTarget.metricCode,
                name: editingTarget.metricCode,
                category: KpiMetricCategory.ACTIVITY,
                unitLabel: '',
                valueFormat: KpiValueFormat.COUNT,
                calculationMode: KpiCalculationMode.MANUAL,
                isSystem: false,
                isActive: false,
              },
          },
        ],
      });
    }

    return groups;
  }, [activeMetrics, isEditing, editingTarget]);

  const watchedMetricCode = Form.useWatch('metricCode', form) as string | undefined;
  const watchedPeriodType = Form.useWatch('periodType', form) as KpiPeriodType | undefined;
  const pickerMode = getAntdPickerForPeriodType(watchedPeriodType);

  const selectedMetric = useMemo(() => {
    if (!watchedMetricCode) return undefined;
    return (
      activeMetrics.find((m) => m.code === watchedMetricCode) ||
      (editingTarget?.metricCode === watchedMetricCode ? editingTarget.metricMeta : undefined)
    );
  }, [watchedMetricCode, activeMetrics, editingTarget]);

  const { hint: targetUnitHint, suffix: targetUnitSuffix } =
    getMetricValueAffixes(selectedMetric);

  useEffect(() => {
    if (open) {
      form.resetFields();
      form.setFieldsValue(
        isEditing && editingTarget
          ? {
              userId: editingTarget.userId,
              metricCode: editingTarget.metricCode,
              targetValue: editingTarget.targetValue,
              periodType: editingTarget.periodType,
              periodDate: dayjs(editingTarget.periodStart),
              scopeFilters: editingTarget.scopeFilters ?? undefined,
            }
          : {
              metricCode: editingTarget?.metricCode,
              targetValue: editingTarget?.targetValue,
              periodType: editingTarget?.periodType || KpiPeriodType.MONTHLY,
              periodDate: editingTarget?.periodStart
                ? dayjs(editingTarget.periodStart)
                : dayjs(),
              scopeFilters: editingTarget?.scopeFilters ?? undefined,
            },
      );
    }
  }, [open, form, editingTarget, isEditing]);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      const { periodStart, periodEnd } = resolveKpiPeriodBounds(
        values.periodType,
        values.periodDate,
      );

      const targetUserId = isSelfMode ? resolvedSelfUserId : values.userId;
      if (isSelfMode && !targetUserId) {
        message.error('Không xác định được tài khoản Sales để lập KPI');
        return;
      }

      const source = isSelfMode
        ? KpiTargetSource.SELF_SET
        : (editingTarget?.source ?? KpiTargetSource.COMPANY_ASSIGNED);

      const normalizedScopeFilters =
        !isSelfMode && selectedMetric?.calculationMode === KpiCalculationMode.AUTO_CRM
          ? normalizeClientScopeFilters(
              values.scopeFilters,
              selectedMetric?.systemFormulaKey ?? selectedMetric?.code,
            ) ?? (isEditing ? null : undefined)
          : isEditing
          ? null
          : undefined;

      const payload = {
        metricCode: values.metricCode,
        periodType: values.periodType,
        periodStart,
        periodEnd,
        userId: targetUserId,
        source,
        targetValue: values.targetValue,
        ...(normalizedScopeFilters !== undefined
          ? { scopeFilters: normalizedScopeFilters }
          : {}),
      };

      if (isEditing && editingTarget) {
        await updateMutation.mutateAsync({ id: editingTarget.id, data: payload });
      } else {
        await createMutation.mutateAsync(payload);
      }

      message.success(
        isEditing ? 'Cập nhật chỉ tiêu KPI thành công' : 'Tạo chỉ tiêu KPI thành công',
      );
      onCancel();
    } catch (error: any) {
      if (error?.errorFields) return;
      message.error(
        error?.message ||
          (isEditing ? 'Lỗi khi cập nhật KPI target' : 'Lỗi khi tạo KPI target'),
      );
    }
  };

  const handleQuickMetricCreated = (created: KpiMetricDefinition) => {
    form.setFieldValue('metricCode', created.code);
  };

  const modalTitle = isSelfMode
    ? isEditing
      ? 'Cập nhật KPI cá nhân'
      : 'Lập chỉ tiêu KPI cá nhân'
    : isEditing
    ? 'Cập nhật chỉ tiêu KPI'
    : 'Giao chỉ tiêu KPI';

  return (
    <>
      <Modal
        title={modalTitle}
        open={open}
        onOk={handleOk}
        onCancel={onCancel}
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        width={600}
        okText="Lưu"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="mt-4">
          {!isSelfMode && (
            <Form.Item
              name="userId"
              label="Nhân viên Sales"
              rules={[{ required: true, message: 'Vui lòng chọn nhân viên' }]}
            >
              <Select
                placeholder="-- Chọn nhân viên --"
                loading={isLoadingAssignees}
                showSearch
                optionFilterProp="label"
                options={assignees.map((user) => ({
                  value: user.id,
                  label: `${user.fullName} (${user.employeeCode})`,
                }))}
              />
            </Form.Item>
          )}

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="metricCode"
                label="Loại KPI"
                rules={[{ required: true, message: 'Vui lòng chọn loại KPI' }]}
              >
                <Select
                  size="large"
                  placeholder="-- Chọn loại --"
                  showSearch
                  optionFilterProp="label"
                  options={groupedMetricOptions}
                  optionRender={(option) => {
                    const metric = (option.data as { metric?: KpiMetricMetaSummary } | undefined)
                      ?.metric;
                    if (!metric) return option.label;
                    return (
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">{metric.name}</span>
                        <span className="shrink-0 text-xs text-[var(--color-text-muted)]">
                          {metric.unitLabel}
                        </span>
                      </div>
                    );
                  }}
                  popupRender={(menu) => (
                    <>
                      {menu}
                      {canManageCatalog && (
                        <>
                          <Divider className="my-1" />
                          <div className="px-2 pb-1">
                            <Button
                              type="text"
                              block
                              icon={<PlusOutlined />}
                              className="text-left font-medium text-[var(--color-primary-700)]"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => setQuickMetricOpen(true)}
                            >
                              Thêm loại KPI mới
                            </Button>
                          </div>
                        </>
                      )}
                    </>
                  )}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="targetValue"
                label="Chỉ tiêu (Target)"
                extra={targetUnitHint}
                rules={[{ required: true, message: 'Vui lòng nhập chỉ tiêu' }]}
              >
                <InputNumber
                  size="large"
                  className="w-full"
                  min={0}
                  suffix={targetUnitSuffix}
                  formatter={(value) => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                  parser={(value) => (value ? value.replace(/\$\s?|(,*)/g, '') : '') as any}
                  placeholder="Nhập giá trị mục tiêu..."
                />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="periodType"
                label="Chu kỳ"
                rules={[{ required: true }]}
              >
                <Select size="large">
                  <Select.Option value={KpiPeriodType.MONTHLY}>Hàng tháng</Select.Option>
                  <Select.Option value={KpiPeriodType.QUARTERLY}>Hàng quý</Select.Option>
                  <Select.Option value={KpiPeriodType.YEARLY}>Hàng năm</Select.Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="periodDate"
                label="Kỳ áp dụng"
                rules={[{ required: true, message: 'Vui lòng chọn thời gian' }]}
              >
                <DatePicker size="large" picker={pickerMode} className="w-full" />
              </Form.Item>
            </Col>
          </Row>

          {!isSelfMode && selectedMetric?.calculationMode === KpiCalculationMode.AUTO_CRM && (
            <KpiScopeFiltersFields
              open={open}
              formulaKey={selectedMetric.systemFormulaKey ?? selectedMetric.code}
              hasInitialFilters={Boolean(editingTarget?.scopeFilters)}
              panelLabel="Phạm vi lọc dữ liệu CRM (tùy chọn)"
            />
          )}
        </Form>
      </Modal>

      {canManageCatalog && (
        <KpiMetricFormModal
          open={quickMetricOpen}
          onCancel={() => setQuickMetricOpen(false)}
          onSuccess={handleQuickMetricCreated}
        />
      )}
    </>
  );
}
