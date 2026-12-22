'use client';

import React, { useEffect } from 'react';
import { App, DatePicker, Form, Input, Modal, Select } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { customersService } from '@/services/customers.service';
import { queryKeys } from '@/lib/query-keys';
import { CustomerItem } from '@/types/customer';

export interface CustomerEditModalProps {
  open: boolean;
  customer: CustomerItem | null | undefined;
  onClose: () => void;
  onSuccess?: (updated: CustomerItem) => void;
}

const PHONE_REGEX = /^[0-9+\s().-]{8,20}$/;
type UpdateCustomerVariables = {
  customerId: string;
  payload: Partial<CustomerItem>;
};

export const CustomerEditModal: React.FC<CustomerEditModalProps> = ({
  open,
  customer,
  onClose,
  onSuccess,
}) => {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const queryClient = useQueryClient();

  useEffect(() => {
    form.resetFields();

    if (open && customer) {
      form.setFieldsValue({
        displayName: customer.displayName,
        phone: customer.phone || '',
        email: customer.email || '',
        address: customer.address || '',
        taxCode: customer.taxCode || '',
        dateOfBirth: customer.dateOfBirth ? dayjs(customer.dateOfBirth) : null,
        status: customer.status || 'ACTIVE',
      });
    }
    // Reset on open or customer switch; background refetches must not erase edits in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, customer?.id, form]);

  const updateMutation = useMutation({
    mutationFn: ({ customerId, payload }: UpdateCustomerVariables) =>
      customersService.updateCustomer(customerId, payload),
    onSuccess: (updated, variables) => {
      message.success('Đã cập nhật thông tin khách hàng');
      queryClient.invalidateQueries({
        queryKey: queryKeys.customers.detail(variables.customerId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.estimates.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboards.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.approvals.all });
      onSuccess?.(updated);
      onClose();
    },
    onError: (err: any) => {
      message.error(
        err?.response?.data?.message ||
          err?.message ||
          'Không thể cập nhật thông tin khách hàng',
      );
    },
  });

  const handleOk = async () => {
    if (!customer?.id) return;
    const values = await form.validateFields();
    const payload: Partial<CustomerItem> = {
      displayName: values.displayName?.trim(),
      phone: values.phone?.trim() || '',
      email: values.email?.trim() ? values.email.trim().toLowerCase() : '',
      address: values.address?.trim() || '',
      taxCode: values.taxCode?.trim() || '',
      dateOfBirth: values.dateOfBirth
        ? values.dateOfBirth.format('YYYY-MM-DD')
        : '',
      status: values.status,
    };
    await updateMutation.mutateAsync({ customerId: customer.id, payload });
  };

  return (
    <Modal
      open={open}
      title="Chỉnh sửa thông tin khách hàng"
      onCancel={onClose}
      onOk={handleOk}
      okText="Lưu thay đổi"
      cancelText="Hủy"
      confirmLoading={updateMutation.isPending}
      okButtonProps={{ disabled: !customer?.id }}
      width={560}
      destroyOnHidden
    >
      <Form
        key={customer?.id ?? 'no-customer'}
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={{
          displayName: customer?.displayName || '',
          phone: customer?.phone || '',
          email: customer?.email || '',
          address: customer?.address || '',
          taxCode: customer?.taxCode || '',
          dateOfBirth: customer?.dateOfBirth
            ? dayjs(customer.dateOfBirth)
            : null,
          status: customer?.status || 'ACTIVE',
        }}
      >
        <Form.Item
          name="displayName"
          label="Tên hiển thị khách hàng"
          rules={[{ required: true, message: 'Vui lòng nhập tên khách hàng' }]}
        >
          <Input placeholder="Ví dụ: Kim Chi / Công ty ABC" maxLength={255} />
        </Form.Item>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Form.Item
            name="phone"
            label="Số điện thoại"
            rules={[
              {
                validator: async (_, val) => {
                  const trimmed = String(val ?? '').trim();
                  if (!trimmed) return;
                  const digits = trimmed.replace(/\D/g, '');
                  if (
                    !PHONE_REGEX.test(trimmed) ||
                    digits.length < 8 ||
                    digits.length > 15
                  ) {
                    throw new Error(
                      'Số điện thoại không hợp lệ (8-15 chữ số)',
                    );
                  }
                },
              },
            ]}
          >
            <Input placeholder="Ví dụ: 0912345678" maxLength={20} />
          </Form.Item>

          <Form.Item
            name="email"
            label="Email"
            rules={[
              {
                type: 'email',
                message: 'Email không đúng định dạng',
              },
            ]}
          >
            <Input placeholder="Ví dụ: khachhang@company.vn" maxLength={255} />
          </Form.Item>
        </div>

        <Form.Item name="address" label="Địa chỉ">
          <Input placeholder="Nhập địa chỉ khách hàng" />
        </Form.Item>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Form.Item name="taxCode" label="Mã số thuế">
            <Input size="large" placeholder="Ví dụ: 0102030405" maxLength={50} />
          </Form.Item>

          <Form.Item name="dateOfBirth" label="Ngày sinh">
            <DatePicker
              size="large"
              format="DD/MM/YYYY"
              className="w-full"
              placeholder="Chọn ngày sinh"
            />
          </Form.Item>

          <Form.Item name="status" label="Trạng thái">
            <Select
              options={[
                { label: 'Đang chăm sóc', value: 'ACTIVE' },
                { label: 'Tạm dừng', value: 'INACTIVE' },
              ]}
            />
          </Form.Item>
        </div>
      </Form>
    </Modal>
  );
};
