'use client';

import { useEffect } from 'react';
import { App, Button, Card, Form, InputNumber, Skeleton, Space, Typography, type InputNumberProps } from 'antd';
import { useUpdateOrganizationSetting } from '@/hooks/organizations';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  FINANCIAL_TAX_SETTING_KEY,
  resolveFinancialTaxRates,
  type FinancialTaxRates,
} from '@/lib/financial-tax-settings';

function PercentInput(props: InputNumberProps<number>) {
  return (
    <Space.Compact block>
      <InputNumber {...props} min={0} max={100} className="w-full" />
      <Space.Addon>%</Space.Addon>
    </Space.Compact>
  );
}

export function FinancialTaxSettingsCard({
  value,
  loading,
  error,
}: {
  value: unknown;
  loading: boolean;
  error: boolean;
}) {
  const { message } = App.useApp();
  const canEdit = useAuthStore((state) => state.isExecutiveAdmin());
  const update = useUpdateOrganizationSetting();
  const [form] = Form.useForm<FinancialTaxRates>();
  const rates = resolveFinancialTaxRates(value);

  useEffect(() => {
    if (loading || error) return;
    form.setFieldsValue({
      revenueVatPercent: rates.revenueVatPercent,
      costVatPercent: rates.costVatPercent,
    });
  }, [form, loading, error, rates.revenueVatPercent, rates.costVatPercent]);

  const save = async (values: FinancialTaxRates) => {
    try {
      await update.mutateAsync({ key: FINANCIAL_TAX_SETTING_KEY, value: values });
      message.success('Đã lưu tham số tài chính');
    } catch (err: any) {
      message.error(err?.message || 'Không thể lưu tham số tài chính');
    }
  };

  return (
    <Card className="ceo-card lg:col-span-2" title="Tham số tài chính">
      {loading ? <Skeleton active paragraph={{ rows: 2 }} /> : error ? (
        <Typography.Text type="danger">Không tải được cấu hình tài chính.</Typography.Text>
      ) : (
        <Form form={form} layout="vertical" onFinish={save} disabled={!canEdit}>
          <div className="grid grid-cols-1 gap-x-4 md:grid-cols-2">
            <Form.Item name="revenueVatPercent" label="VAT tổng hợp doanh thu"
              rules={[{ required: true, message: 'Nhập tỷ lệ VAT doanh thu' }, { type: 'number', min: 0, max: 100, message: 'Nhập số từ 0 đến 100' }]}>
              <PercentInput />
            </Form.Item>
            <Form.Item name="costVatPercent" label="VAT tổng hợp chi phí có VAT"
              rules={[{ required: true, message: 'Nhập tỷ lệ VAT chi phí' }, { type: 'number', min: 0, max: 100, message: 'Nhập số từ 0 đến 100' }]}>
              <PercentInput />
            </Form.Item>
          </div>
          <p className="mb-3 text-xs text-[var(--color-text-muted)]">
            Áp dụng khi tính tổng hợp và báo cáo của tổ chức, kể cả hồ sơ hiện có. Chi phí 0% giữ nguyên.
            Khi sửa dự toán, các dòng có VAT mặc định dùng tỷ lệ này trong bản nháp.
            Bạn có thể bỏ chọn để giữ VAT đã lưu. Thay đổi chỉ được lưu khi lưu dự toán.
          </p>
          {canEdit && <Button type="primary" htmlType="submit" loading={update.isPending}>Lưu tham số</Button>}
        </Form>
      )}
    </Card>
  );
}
