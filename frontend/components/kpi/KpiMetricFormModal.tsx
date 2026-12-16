'use client';

import React, { useEffect } from 'react';
import { App, Form, Input, Modal, Select, Row, Col } from 'antd';
import {
  useCreateKpiMetric,
  useUpdateKpiMetric,
} from '@/hooks/use-kpis';
import {
  KpiCalculationMode,
  KpiCrmFormula,
  KpiMetricCategory,
  KpiMetricDefinition,
  KpiValueFormat,
} from '@/types/kpi';
import {
  getKpiCategoryLabel,
  normalizeClientScopeFilters,
} from '@/lib/kpi-display';
import KpiScopeFiltersFields from './KpiScopeFiltersFields';

export interface KpiMetricFormModalProps {
  open: boolean;
  editingMetric?: KpiMetricDefinition | null;
  onCancel: () => void;
  onSuccess?: (metric: KpiMetricDefinition) => void;
}

export default function KpiMetricFormModal(props: KpiMetricFormModalProps) {
  if (!props.open) return null;
  return <KpiMetricFormModalInner {...props} />;
}

function KpiMetricFormModalInner({
  open,
  editingMetric,
  onCancel,
  onSuccess,
}: KpiMetricFormModalProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const createMetric = useCreateKpiMetric();
  const updateMetric = useUpdateKpiMetric();
  const isEditing = Boolean(editingMetric?.id);
  const watchedMode = Form.useWatch('calculationMode', form) as KpiCalculationMode | undefined;
  const watchedFormulaKey = Form.useWatch('systemFormulaKey', form) as string | undefined;

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    if (editingMetric) {
      form.setFieldsValue({
        name: editingMetric.name,
        category: editingMetric.category,
        unitLabel: editingMetric.unitLabel,
        valueFormat: editingMetric.valueFormat,
        calculationMode: editingMetric.calculationMode,
        systemFormulaKey: editingMetric.systemFormulaKey ?? undefined,
        scopeFilters: editingMetric.scopeFilters ?? undefined,
      });
    } else {
      form.setFieldsValue({
        category: KpiMetricCategory.ACTIVITY,
        valueFormat: KpiValueFormat.COUNT,
        calculationMode: KpiCalculationMode.TASK_DRIVEN,
      });
    }
  }, [open, editingMetric, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const payload = {
        name: String(values.name).trim(),
        category: values.category,
        unitLabel: String(values.unitLabel).trim(),
        valueFormat: values.valueFormat,
        calculationMode: values.calculationMode,
        systemFormulaKey:
          values.calculationMode === KpiCalculationMode.AUTO_CRM
            ? values.systemFormulaKey
            : undefined,
        scopeFilters:
          values.calculationMode === KpiCalculationMode.AUTO_CRM
            ? normalizeClientScopeFilters(values.scopeFilters, values.systemFormulaKey) ?? null
            : null,
      };

      const resp =
        isEditing && editingMetric
          ? await updateMetric.mutateAsync({ id: editingMetric.id, data: payload })
          : await createMetric.mutateAsync(payload);

      message.success(
        isEditing ? 'Đã cập nhật loại KPI' : 'Đã thêm loại KPI mới cho công ty',
      );
      if (resp?.data) {
        onSuccess?.(resp.data);
      }
      onCancel();
    } catch (error: any) {
      if (error?.errorFields) return;
      message.error(error?.message || 'Không thể lưu loại KPI');
    }
  };

  return (
    <Modal
      title={isEditing ? 'Chỉnh sửa loại KPI' : 'Thêm loại KPI mới'}
      open={open}
      onOk={handleSubmit}
      onCancel={onCancel}
      confirmLoading={createMetric.isPending || updateMetric.isPending}
      okText="Lưu loại KPI"
      cancelText="Hủy"
      width={540}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" className="mt-4">
        <Form.Item
          name="name"
          label="Tên loại KPI"
          rules={[{ required: true, message: 'Vui lòng nhập tên loại KPI' }]}
        >
          <Input placeholder="VD: ĐỐI TÁC TA" maxLength={120} />
        </Form.Item>

        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="category"
              label="Nhóm KPI"
              rules={[{ required: true, message: 'Vui lòng chọn nhóm KPI' }]}
            >
              <Select
                options={[
                  KpiMetricCategory.FINANCIAL,
                  KpiMetricCategory.PARTNER_CUSTOMER,
                  KpiMetricCategory.ACTIVITY,
                ].map((cat) => ({
                  value: cat,
                  label: getKpiCategoryLabel(cat),
                }))}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="unitLabel"
              label="Đơn vị tính"
              rules={[{ required: true, message: 'Vui lòng nhập đơn vị tính' }]}
            >
              <Input placeholder="VD: đối tác, sự kiện, lần" maxLength={40} />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="valueFormat"
              label="Định dạng hiển thị"
              rules={[{ required: true }]}
            >
              <Select
                options={[
                  { value: KpiValueFormat.COUNT, label: 'Số lượng' },
                  { value: KpiValueFormat.CURRENCY, label: 'Tiền tệ (VNĐ)' },
                  { value: KpiValueFormat.PERCENT, label: 'Phần trăm (%)' },
                ]}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="calculationMode"
              label="Cơ chế tính số"
              rules={[{ required: true }]}
            >
              <Select
                options={[
                  { value: KpiCalculationMode.TASK_DRIVEN, label: 'Gắn Task / Bấm Hoàn tất' },
                  { value: KpiCalculationMode.MANUAL, label: 'Nhập tay / Đánh giá' },
                  { value: KpiCalculationMode.AUTO_CRM, label: 'Tự động từ hồ sơ CRM' },
                ]}
              />
            </Form.Item>
          </Col>
        </Row>

        {watchedMode === KpiCalculationMode.AUTO_CRM && (
          <>
            <Form.Item
              name="systemFormulaKey"
              label="Công thức CRM nền tảng"
              rules={[{ required: true, message: 'Vui lòng chọn công thức tự động' }]}
            >
              <Select
                disabled={Boolean(editingMetric?.isSystem)}
                placeholder="Chọn nguồn dữ liệu CRM..."
                options={[
                  { value: KpiCrmFormula.REVENUE, label: 'Doanh thu thực (dự toán duyệt)' },
                  { value: KpiCrmFormula.PROFIT, label: 'Lợi nhuận thực (dự toán duyệt)' },
                  { value: KpiCrmFormula.DOSSIER_COUNT, label: 'Số hồ sơ đã duyệt' },
                  { value: KpiCrmFormula.CLOSE_RATE, label: 'Tỉ lệ chốt hồ sơ (%)' },
                  { value: KpiCrmFormula.CUSTOMER_COUNT, label: 'Số khách hàng mới (CRM)' },
                  { value: KpiCrmFormula.SUPPLIER_COUNT, label: 'Số đối tác / NCC mới (CRM)' },
                ]}
              />
            </Form.Item>
            <KpiScopeFiltersFields
              open={open}
              formulaKey={watchedFormulaKey}
              hasInitialFilters={Boolean(editingMetric?.scopeFilters)}
            />
          </>
        )}
      </Form>
    </Modal>
  );
}
