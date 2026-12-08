'use client';

import React, { useEffect } from 'react';
import { Modal, Form, Select, InputNumber, DatePicker, message, Row, Col } from 'antd';
import dayjs from 'dayjs';
import {
  useCreateKpiTarget,
  useUpdateKpiTarget,
  useAssignableUsers,
} from '@/hooks/use-kpis';
import { KpiMetric, KpiPeriodType, KpiTarget, KpiTargetSource } from '@/types/kpi';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  getAntdPickerForPeriodType,
  resolveKpiPeriodBounds,
} from '@/lib/kpi-period';

export interface KpiTargetModalProps {
  open: boolean;
  editingTarget?: KpiTarget | null;
  mode?: 'manager' | 'self';
  currentUserId?: string;
  onCancel: () => void;
}

export default function KpiTargetModal({
  open,
  editingTarget,
  mode,
  currentUserId,
  onCancel,
}: KpiTargetModalProps) {
  const [form] = Form.useForm();
  const createMutation = useCreateKpiTarget();
  const updateMutation = useUpdateKpiTarget();
  const authUserId = useAuthStore((state) => state.user?.id);
  const canViewTeam = useAuthStore((state) =>
    Boolean(state.hasPermission?.('kpi.view.team') || state.hasPermission?.('kpi.view.all')),
  );

  const isSelfMode = mode === 'self' || (mode !== 'manager' && !canViewTeam);
  const resolvedSelfUserId = editingTarget?.userId || currentUserId || authUserId;
  const isEditing = Boolean(editingTarget?.id);

  const { data: assigneesResponse, isLoading: isLoadingAssignees } = useAssignableUsers(
    open && !isSelfMode,
  );
  const assignees = assigneesResponse?.data || [];

  const watchedMetricCode = Form.useWatch('metricCode', form) as KpiMetric | undefined;
  const watchedPeriodType = Form.useWatch('periodType', form) as KpiPeriodType | undefined;
  const pickerMode = getAntdPickerForPeriodType(watchedPeriodType);
  const targetUnitHint =
    watchedMetricCode === KpiMetric.REVENUE || watchedMetricCode === KpiMetric.PROFIT
      ? 'Đơn vị: VNĐ (ví dụ: 50,000,000)'
      : watchedMetricCode === KpiMetric.CLOSE_RATE
      ? 'Đơn vị: Phần trăm (%)'
      : watchedMetricCode === KpiMetric.DOSSIER_COUNT
      ? 'Đơn vị: Số lượng hồ sơ'
      : undefined;
  const targetUnitSuffix =
    watchedMetricCode === KpiMetric.REVENUE || watchedMetricCode === KpiMetric.PROFIT
      ? 'đ'
      : watchedMetricCode === KpiMetric.CLOSE_RATE
      ? '%'
      : watchedMetricCode === KpiMetric.DOSSIER_COUNT
      ? 'hồ sơ'
      : undefined;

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
            }
          : {
              metricCode: editingTarget?.metricCode,
              targetValue: editingTarget?.targetValue,
              periodType: editingTarget?.periodType || KpiPeriodType.MONTHLY,
              periodDate: editingTarget?.periodStart
                ? dayjs(editingTarget.periodStart)
                : dayjs(),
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

      const payload = {
        metricCode: values.metricCode,
        periodType: values.periodType,
        periodStart,
        periodEnd,
        userId: targetUserId,
        source,
        targetValue: values.targetValue,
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

  const modalTitle = isSelfMode
    ? isEditing
      ? 'Cập nhật KPI cá nhân'
      : 'Lập chỉ tiêu KPI cá nhân'
    : isEditing
    ? 'Cập nhật chỉ tiêu KPI'
    : 'Giao chỉ tiêu KPI';

  return (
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
              <Select placeholder="-- Chọn loại --">
                <Select.Option value={KpiMetric.REVENUE}>Doanh thu</Select.Option>
                <Select.Option value={KpiMetric.PROFIT}>Lợi nhuận</Select.Option>
                <Select.Option value={KpiMetric.DOSSIER_COUNT}>Số lượng hồ sơ</Select.Option>
                <Select.Option value={KpiMetric.CLOSE_RATE}>Tỉ lệ chốt (%)</Select.Option>
              </Select>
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
              <Select>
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
              <DatePicker picker={pickerMode} className="w-full" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
}
