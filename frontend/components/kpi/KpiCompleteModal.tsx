'use client';

import React, { useEffect, useState } from 'react';
import { App, Form, Input, InputNumber, Modal, Typography } from 'antd';
import { KpiResultData } from '@/types/kpi';
import { useCompleteKpiTarget } from '@/hooks/use-kpis';
import { formatKpiMetricValue, getKpiMetricLabel } from '@/lib/kpi-display';
import AttachmentUploadField from '@/components/attachments/AttachmentUploadField';

const { Text } = Typography;

export interface KpiCompleteModalProps {
  open: boolean;
  kpi: KpiResultData | null;
  initialFiles?: File[];
  onCompleted?: (targetId: string) => void;
  onCancel: () => void;
}

export default function KpiCompleteModal(props: KpiCompleteModalProps) {
  if (!props.open) return null;
  return <KpiCompleteModalInner {...props} />;
}

function KpiCompleteModalInner({
  open,
  kpi,
  initialFiles,
  onCompleted,
  onCancel,
}: KpiCompleteModalProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [files, setFiles] = useState<File[]>(() => initialFiles ?? []);
  const completeMutation = useCompleteKpiTarget();
  const showIncrement = Number(kpi?.target.targetValue ?? 1) > 1;

  useEffect(() => {
    if (open && kpi) {
      form.setFieldsValue({
        incrementBy: 1,
        note: '',
      });
      setFiles(initialFiles ?? []);
    }
  }, [open, kpi, initialFiles, form]);

  const handleClose = () => {
    setFiles([]);
    onCancel();
  };

  const handleSubmit = async () => {
    if (!kpi) return;
    try {
      const values = await form.validateFields();
      await completeMutation.mutateAsync({
        targetId: kpi.target.id,
        data: {
          incrementBy: showIncrement ? Number(values.incrementBy || 1) : 1,
          note: values.note ? String(values.note).trim() : undefined,
          ...(files.length > 0 ? { files } : {}),
        },
      });
      message.success('Đã ghi nhận hoàn tất KPI và gửi thông báo tới CEO');
      onCompleted?.(kpi.target.id);
      handleClose();
    } catch (error: any) {
      if (error?.errorFields) return;
      message.error(error?.message || 'Không thể ghi nhận hoàn tất KPI');
    }
  };

  return (
    <Modal
      title="Xác nhận hoàn tất KPI"
      open={open}
      onOk={handleSubmit}
      onCancel={handleClose}
      confirmLoading={completeMutation.isPending}
      okText="Xác nhận hoàn tất"
      cancelText="Hủy"
      destroyOnHidden
    >
      {kpi && (
        <div className="mb-3 rounded-lg bg-[var(--color-surface-muted)] px-3 py-2 text-xs text-[var(--color-text-muted)]">
          <div className="font-semibold text-[var(--color-text)]">
            {getKpiMetricLabel(kpi.target.metricCode, kpi.target.metricMeta)}
          </div>
          <Text type="secondary" className="font-mono text-xs tabular-nums">
            Hiện tại:{' '}
            {formatKpiMetricValue(
              kpi.target.metricCode,
              kpi.actualValue,
              kpi.target.metricMeta,
            )}{' '}
            /{' '}
            {formatKpiMetricValue(
              kpi.target.metricCode,
              kpi.target.targetValue,
              kpi.target.metricMeta,
            )}
          </Text>
        </div>
      )}

      <Form form={form} layout="vertical">
        {showIncrement && (
          <Form.Item
            name="incrementBy"
            label="Số lượng hoàn tất ghi nhận thêm"
            rules={[{ required: true, message: 'Vui lòng nhập số lượng' }]}
          >
            <InputNumber
              min={0.01}
              className="w-full font-mono tabular-nums"
              suffix={kpi?.target.metricMeta?.unitLabel}
            />
          </Form.Item>
        )}

        <Form.Item name="note" label="Ghi chú ngắn cho CEO / Quản lý (tùy chọn)">
          <Input.TextArea
            rows={2}
            maxLength={500}
            placeholder="Ví dụ: Đã kết nối 1 đối tác TA mới / Đã hoàn tất gửi báo cáo..."
          />
        </Form.Item>

        <Form.Item label="Tài liệu / báo cáo đính kèm (tùy chọn — không bắt buộc)">
          <AttachmentUploadField
            value={files}
            onChange={setFiles}
            disabled={completeMutation.isPending}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
