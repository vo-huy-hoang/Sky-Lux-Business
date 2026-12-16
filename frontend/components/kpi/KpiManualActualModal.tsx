'use client';

import React, { useEffect } from 'react';
import { App, Form, InputNumber, Modal, Typography } from 'antd';
import { KpiResultData } from '@/types/kpi';
import { useRecordManualKpiActual } from '@/hooks/use-kpis';
import { getKpiMetricLabel } from '@/lib/kpi-display';

const { Text } = Typography;

export interface KpiManualActualModalProps {
  open: boolean;
  kpi: KpiResultData | null;
  onCancel: () => void;
}

export default function KpiManualActualModal(props: KpiManualActualModalProps) {
  if (!props.open) return null;
  return <KpiManualActualModalInner {...props} />;
}

function KpiManualActualModalInner({
  open,
  kpi,
  onCancel,
}: KpiManualActualModalProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const recordManualMutation = useRecordManualKpiActual();

  useEffect(() => {
    if (open && kpi) {
      form.setFieldsValue({
        actualValue: kpi.actualValue,
      });
    }
  }, [open, kpi, form]);

  const handleSubmit = async () => {
    if (!kpi) return;
    try {
      const values = await form.validateFields();
      await recordManualMutation.mutateAsync({
        targetId: kpi.target.id,
        data: { actualValue: Number(values.actualValue) },
      });
      message.success('Đã cập nhật số thực tế KPI');
      onCancel();
    } catch (error: any) {
      if (error?.errorFields) return;
      message.error(error?.message || 'Không thể cập nhật số thực tế KPI');
    }
  };

  return (
    <Modal
      title="Cập nhật thực tế KPI thủ công"
      open={open}
      onOk={handleSubmit}
      onCancel={onCancel}
      confirmLoading={recordManualMutation.isPending}
      okText="Cập nhật số"
      cancelText="Hủy"
      destroyOnHidden
    >
      {kpi && (
        <div className="mb-3 rounded-lg bg-[var(--color-surface-muted)] px-3 py-2 text-xs text-[var(--color-text-muted)]">
          <div className="font-semibold text-[var(--color-text)]">
            {getKpiMetricLabel(kpi.target.metricCode, kpi.target.metricMeta)}
          </div>
          {kpi.target.user?.fullName && (
            <Text type="secondary" className="text-xs">
              Nhân sự: {kpi.target.user.fullName}
            </Text>
          )}
        </div>
      )}

      <Form form={form} layout="vertical">
        <Form.Item
          name="actualValue"
          label="Giá trị thực tế đạt được"
          rules={[{ required: true, message: 'Vui lòng nhập giá trị thực tế' }]}
        >
          <InputNumber
            min={0}
            className="w-full font-mono tabular-nums"
            suffix={kpi?.target.metricMeta?.unitLabel}
            placeholder="Nhập số thực tế..."
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
