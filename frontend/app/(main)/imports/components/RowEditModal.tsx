'use client';

import React, { useEffect } from 'react';
import {
  App,
  Modal,
  Form,
  Input,
  Select,
  Button,
  Space,
  Typography,
  DatePicker,
} from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { importsService } from '@/services/imports.service';
import { ImportRow } from '@/types/import';
import { queryKeys } from '@/lib/query-keys';
import { useBusinessLines } from '@/hooks/use-master-data';
import { IMPORT_MARKET_TYPES, normalizeImportMarketType } from '@/lib/import-required-fields';
import {
  formatScheduleDateIso,
  isScheduleRangeOrderValid,
  parseScheduleDateInput,
  SCHEDULE_RANGE_ORDER_ERROR,
} from '@/lib/schedule-date-utils';
import {
  isValidImportEmailInput,
  isValidImportPhoneInput,
  normalizeImportEmailInput,
  normalizeImportPhoneInput,
} from '@/lib/customer-contact-validation';

const { Text } = Typography;
const { Option } = Select;

interface RowEditModalProps {
  visible: boolean;
  sessionId: string;
  row: ImportRow | null;
  mappingConfig?: Record<string, any>;
  onClose: () => void;
  onSuccess: () => void;
}

export const RowEditModal: React.FC<RowEditModalProps> = ({
  visible,
  sessionId,
  row,
  mappingConfig,
  onClose,
  onSuccess,
}) => {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const { data: businessLines } = useBusinessLines(
    { pageSize: 100 },
    { enabled: visible },
  );

  useEffect(() => {
    if (!row || !visible) return;

    const raw = row.rawData || {};
    const normalized = (row.normalizedData as Record<string, any>) || {};

    form.setFieldsValue({
      code: '',
      name: normalized.name || raw['Tên hồ sơ'] || raw.name || '',
      customerCode: raw['Mã khách hàng'] || raw.customerCode || '',
      customerName: raw[mappingConfig?.customerNameColumn || 'Tên khách hàng'] ?? raw.customerName ?? normalized.customerName ?? '',
      phone: raw[mappingConfig?.phoneColumn || 'Số điện thoại'] ?? raw['Số ĐT'] ?? raw.phone ?? normalized.phone ?? '',
      email: raw[mappingConfig?.emailColumn || 'Email'] ?? raw.email ?? normalized.email ?? '',
      marketType: normalizeImportMarketType(raw.__marketTypeName ?? raw[mappingConfig?.marketTypeColumn || 'Loại hình'] ?? raw['LOẠI HÌNH'] ?? raw.marketTypeName ?? raw.marketType ?? normalized.marketTypeName),
      businessLine: raw.__businessLineName ?? raw[mappingConfig?.businessLineColumn || 'MẢNG'] ?? raw.businessLineName ?? normalized.businessLineName ?? '',
      dob:
        normalized.dateOfBirth ||
        raw['Ngày sinh nhật'] ||
        raw['Ngày sinh'] ||
        raw.dateOfBirth ||
        '',
      startDate: parseScheduleDateInput(
        normalized.startDate || raw['Ngày bắt đầu'] || raw.startDate,
      ),
      endDate: parseScheduleDateInput(
        normalized.endDate || raw['Ngày kết thúc'] || raw.endDate,
      ),
      route: normalized.route || raw['Tuyến đường'] || raw.route || '',
      tourDuration:
        normalized.tourDuration || raw['Thời gian'] || raw.tourDuration || '',
      priority: raw['Mức độ ưu tiên'] || raw.priority || 'MEDIUM',
    });
  }, [row, visible, form, mappingConfig]);

  const updateMutation = useMutation({
    mutationFn: (values: any) => {
      const startDateIso = formatScheduleDateIso(values.startDate);
      const endDateIso = formatScheduleDateIso(values.endDate);
      const preservedDob =
        values.dob ??
        row?.rawData?.['Ngày sinh nhật'] ??
        row?.rawData?.['Ngày sinh'] ??
        row?.rawData?.dateOfBirth ??
        '';

      const normalizedPhone = normalizeImportPhoneInput(values.phone);
      const normalizedEmail = normalizeImportEmailInput(values.email);
      const selectedBusinessLine = businessLines?.data.find(
        (item) => item.name === values.businessLine || item.code === values.businessLine,
      );

      const rawData = {
        ...(row?.rawData || {}),
        'Tên hồ sơ': values.name,
        'Mã khách hàng': values.customerCode || '',
        'Tên khách hàng': values.customerName,
        'Số điện thoại': normalizedPhone,
        'Số ĐT': normalizedPhone,
        phone: normalizedPhone,
        'Email': normalizedEmail,
        email: normalizedEmail,
        [mappingConfig?.customerNameColumn || 'Tên khách hàng']: values.customerName,
        [mappingConfig?.phoneColumn || 'Số điện thoại']: normalizedPhone,
        [mappingConfig?.emailColumn || 'Email']: normalizedEmail,
        __businessLineName: values.businessLine || '',
        __businessLineCode: selectedBusinessLine?.code ||
          (values.businessLine === (row?.rawData?.__businessLineName ?? row?.normalizedData?.businessLineName)
            ? row?.rawData?.__businessLineCode || row?.normalizedData?.businessLineCode || ''
            : ''),
        __selectedBusinessLineCode: selectedBusinessLine?.code ||
          (values.businessLine === row?.rawData?.__businessLineName
            ? row?.rawData?.__selectedBusinessLineCode || ''
            : ''),
        ...(row?.rawData?.__importFormat === 'SKYLUX_CUSTOMER_BUDGET'
          ? { __marketTypeName: values.marketType }
          : { [mappingConfig?.marketTypeColumn || 'Loại hình']: values.marketType }),
        'Ngày sinh nhật': preservedDob,
        'Ngày bắt đầu': startDateIso,
        'Ngày kết thúc': endDateIso,
        startDate: startDateIso,
        endDate: endDateIso,
        'Tuyến đường': values.route,
        'Thời gian': values.tourDuration,
        tourDuration: values.tourDuration,
        'Mức độ ưu tiên': values.priority,
      };

      return importsService.updateRowStaging(sessionId, row!.id, { rawData });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.imports.all });
      message.success('Đã cập nhật dòng dữ liệu tạm và kích hoạt kiểm duyệt lại');
      onSuccess();
      onClose();
    },
    onError: (err: any) => {
      message.error(err?.message || 'Không thể cập nhật dòng dữ liệu');
    },
  });

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      updateMutation.mutate(values);
    } catch {
      // Form validation failed
    }
  };

  const isBudget =
    row?.rawData?.__importFormat === 'SKYLUX_CUSTOMER_BUDGET' ||
    row?.normalizedData?.importFormat === 'SKYLUX_CUSTOMER_BUDGET';

  return (
    <Modal
      title={
        <Space>
          <span>Chỉnh sửa thông tin hồ sơ #{row?.rowNumber}</span>
          <Text type="secondary">(Sheet: {row?.sheetName || 'Sheet1'})</Text>
        </Space>
      }
      open={visible}
      onCancel={onClose}
      width={680}
      footer={[
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
        <Button
          key="submit"
          type="primary"
          loading={updateMutation.isPending}
          onClick={handleSubmit}
        >
          Lưu & kiểm tra lại
        </Button>,
      ]}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Form.Item
            name="code"
            label="Mã hồ sơ"
          >
            <Input disabled />
          </Form.Item>

          <Form.Item
            name="customerCode"
            label="Mã khách hàng"
            rules={[{ required: !isBudget, message: 'Vui lòng nhập mã khách hàng' }]}
          >
            <Input placeholder={isBudget ? 'Tự tạo/Nhận diện theo SĐT' : 'Ví dụ: KH001'} disabled={isBudget} />
          </Form.Item>
        </div>

        <Form.Item
          name="name"
          label="Tên hồ sơ / Tour"
          rules={[{ required: true, message: 'Vui lòng nhập tên hồ sơ' }]}
        >
          <Input placeholder="Ví dụ: Tour Du Lịch Đà Nẵng 3N2Đ" />
        </Form.Item>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Form.Item name="customerName" label="Tên khách hàng" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập tên khách hàng' }]}>
            <Input placeholder="Ví dụ: Nguyễn Văn A" />
          </Form.Item>

          <Form.Item
            name="phone"
            label="Số điện thoại"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập số điện thoại' },
              {
                validator(_, value) {
                  if (!isValidImportPhoneInput(value)) {
                    return Promise.reject(
                      new Error(
                        'Số điện thoại không đúng định dạng (ví dụ: 0912345678 hoặc +84...)',
                      ),
                    );
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <Input placeholder="Ví dụ: 0912345678" />
          </Form.Item>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Form.Item
            name="email"
            label="Email"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập email' },
              {
                validator(_, value) {
                  if (!isValidImportEmailInput(value)) {
                    return Promise.reject(
                      new Error('Email không đúng định dạng (ví dụ: name@company.com)'),
                    );
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <Input placeholder="Ví dụ: customer@example.com" />
          </Form.Item>

          <Form.Item name="tourDuration" label="Thời gian tour">
            <Input placeholder="Ví dụ: 3 ngày 2 đêm" />
          </Form.Item>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Form.Item name="businessLine" label="Mảng">
            <Select
              showSearch
              allowClear
              placeholder="Chọn mảng"
              options={(businessLines?.data || []).map((item) => ({
                value: item.name,
                label: item.name,
              }))}
            />
          </Form.Item>
          <Form.Item name="marketType" label="Loại hình" rules={[{ required: true, message: 'Vui lòng chọn loại hình' }]}>
            <Select
              placeholder="Chọn loại hình"
              options={IMPORT_MARKET_TYPES.map((value) => ({ value, label: value }))}
            />
          </Form.Item>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Form.Item
            name="startDate"
            label="Ngày bắt đầu (DD/MM/YYYY)"
            dependencies={['endDate']}
          >
            <DatePicker
              style={{ width: '100%' }}
              format="DD/MM/YYYY"
              placeholder="Chọn hoặc nhập 02/12/2026"
              allowClear
            />
          </Form.Item>

          <Form.Item
            name="endDate"
            label="Ngày kết thúc (DD/MM/YYYY)"
            dependencies={['startDate']}
            rules={[
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!isScheduleRangeOrderValid(getFieldValue('startDate'), value)) {
                    return Promise.reject(new Error(SCHEDULE_RANGE_ORDER_ERROR));
                  }
                  return Promise.resolve();
                },
              }),
            ]}
          >
            <DatePicker
              style={{ width: '100%' }}
              format="DD/MM/YYYY"
              placeholder="Chọn hoặc nhập 15/12/2026"
              allowClear
            />
          </Form.Item>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Form.Item name="route" label="Tuyến đường">
            <Input placeholder="Ví dụ: Hà Nội - Đà Nẵng - Hội An" />
          </Form.Item>

          <Form.Item name="priority" label="Mức độ ưu tiên">
            <Select>
              <Option value="LOW">Thấp (LOW)</Option>
              <Option value="MEDIUM">Trung bình (MEDIUM)</Option>
              <Option value="HIGH">Cao (HIGH)</Option>
            </Select>
          </Form.Item>
        </div>
      </Form>
    </Modal>
  );
};
