'use client';

import React, { useEffect } from 'react';
import {
  Alert,
  Empty,
  Form,
  Input,
  Modal,
  Skeleton,
  Tag,
  Timeline,
} from 'antd';
import { HistoryOutlined, LockOutlined, SafetyOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  DISPLAY_CODE_MAX_LENGTH,
  DISPLAY_CODE_MIN_LENGTH,
  DisplayCodeHistoryItem,
  isValidDisplayCodeFormat,
  normalizeDisplayCode,
} from '@/lib/display-code';

export interface DisplayCodeEditModalProps {
  open: boolean;
  entityType: 'DOSSIER' | 'CUSTOMER';
  entityId?: string;
  systemCode?: string;
  currentDisplayCode?: string;
  entityStatus?: string;
  canEdit?: boolean;
  isLocked?: boolean;
  isSubmitting?: boolean;
  history?: DisplayCodeHistoryItem[];
  isLoadingHistory?: boolean;
  onClose: () => void;
  onSubmit: (values: { displayCode: string; reason: string }) => Promise<void>;
}

export const DisplayCodeEditModal: React.FC<DisplayCodeEditModalProps> = ({
  open,
  entityType,
  systemCode,
  currentDisplayCode,
  entityStatus,
  canEdit = true,
  isLocked = false,
  isSubmitting = false,
  history = [],
  isLoadingHistory = false,
  onClose,
  onSubmit,
}) => {
  const [form] = Form.useForm<{ displayCode: string; reason: string }>();
  const entityLabel = entityType === 'DOSSIER' ? 'hồ sơ' : 'khách hàng';
  const effectiveCurrent = (currentDisplayCode || systemCode || '').trim();
  const isEditable = canEdit && !isLocked;

  useEffect(() => {
    if (open && isEditable) {
      form.setFieldsValue({
        displayCode: currentDisplayCode || systemCode || '',
        reason: '',
      });
    }
  }, [open, isEditable, currentDisplayCode, systemCode, form]);

  const handleOk = async () => {
    if (!isEditable) {
      onClose();
      return;
    }
    const values = await form.validateFields();
    const normalized = normalizeDisplayCode(values.displayCode);
    await onSubmit({
      displayCode: normalized,
      reason: values.reason.trim(),
    });
  };

  return (
    <Modal
      open={open}
      title={`Quản lý mã hiển thị ${entityLabel}`}
      onCancel={onClose}
      onOk={handleOk}
      okText={isEditable ? 'Lưu mã hiển thị' : 'Đóng'}
      cancelButtonProps={{ style: isEditable ? undefined : { display: 'none' } }}
      cancelText="Hủy"
      confirmLoading={isSubmitting}
      width={620}
      destroyOnHidden
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs space-y-1.5">
          {systemCode && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500">Mã hệ thống gốc:</span>
              <Tag className="m-0 font-mono">{systemCode}</Tag>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-500">Mã hiển thị hiện tại:</span>
            <Tag color="green" className="m-0 font-mono font-semibold">
              {effectiveCurrent || '-'}
            </Tag>
          </div>
        </div>

        <Alert
          type={isLocked ? 'error' : 'info'}
          showIcon
          icon={isLocked ? <LockOutlined /> : <SafetyOutlined />}
          title={
            isLocked
              ? 'Hồ sơ đã khóa sổ — không thể thay đổi mã hiển thị'
              : 'Kiểm soát kế toán, pháp lý & đối soát'
          }
          description={
            isLocked
              ? 'Mã hiển thị được khóa cố định sau khi khóa sổ.'
              : `Mã hiển thị phải duy nhất trong doanh nghiệp, dài ${DISPLAY_CODE_MIN_LENGTH}-${DISPLAY_CODE_MAX_LENGTH} ký tự (chỉ gồm A-Z, 0-9, -, _). Mọi thay đổi đều ghi lại người sửa, thời điểm, trạng thái (${entityStatus || 'ACTIVE'}) và lý do bắt buộc.`
          }
        />

        {isEditable && (
          <Form form={form} layout="vertical" preserve={false}>
            <Form.Item
              name="displayCode"
              label={`Mã hiển thị ${entityLabel} mới`}
              normalize={(val) =>
                typeof val === 'string' ? val.toUpperCase() : val
              }
              rules={[
                { required: true, message: 'Vui lòng nhập mã hiển thị mới' },
                {
                  validator: async (_, val) => {
                    const normalized = normalizeDisplayCode(val);
                    if (!isValidDisplayCodeFormat(normalized)) {
                      throw new Error(
                        `Mã hiển thị dài ${DISPLAY_CODE_MIN_LENGTH}-${DISPLAY_CODE_MAX_LENGTH} ký tự, chỉ gồm A-Z, 0-9, '-' hoặc '_', bắt đầu và kết thúc bằng chữ/số`,
                      );
                    }
                    if (normalized === normalizeDisplayCode(effectiveCurrent)) {
                      throw new Error('Mã hiển thị mới phải khác mã hiện tại');
                    }
                  },
                },
              ]}
            >
              <Input
                placeholder={
                  entityType === 'DOSSIER'
                    ? 'Ví dụ: 203696-MINH-HUY'
                    : 'Ví dụ: KH-MINH-HUY-01'
                }
                maxLength={DISPLAY_CODE_MAX_LENGTH}
                className="font-mono uppercase"
              />
            </Form.Item>

            <Form.Item
              name="reason"
              label="Lý do thay đổi (bắt buộc cho kiểm toán & kế toán)"
              rules={[
                {
                  required: true,
                  whitespace: true,
                  message: 'Vui lòng nhập lý do thay đổi mã',
                },
                {
                  validator: async (_, val) => {
                    const trimmed = String(val ?? '').trim();
                    if (!trimmed) return;
                    if (trimmed.length < 3) {
                      throw new Error('Lý do thay đổi tối thiểu 3 ký tự');
                    }
                    if (trimmed.length > 500) {
                      throw new Error('Lý do thay đổi tối đa 500 ký tự');
                    }
                  },
                },
              ]}
            >
              <Input.TextArea
                rows={2}
                maxLength={500}
                showCount
                placeholder="Ví dụ: Điều chỉnh mã hiển thị theo số hợp đồng / yêu cầu đối soát kế toán"
              />
            </Form.Item>
          </Form>
        )}

        <div className="border-t border-slate-100 pt-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 mb-2.5">
            <HistoryOutlined />
            <span>Lịch sử thay đổi mã hiển thị ({history.length})</span>
          </div>

          {isLoadingHistory ? (
            <Skeleton active paragraph={{ rows: 2 }} title={false} />
          ) : history.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Chưa có lần thay đổi mã hiển thị nào"
            />
          ) : (
            <div className="max-h-48 overflow-y-auto pr-1">
              <Timeline
                items={history.map((item) => ({
                  key: item.id,
                  color: 'green',
                  content: (
                    <div className="text-xs space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-800">
                          {item.oldDisplayCode || '-'} → {item.newDisplayCode}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {dayjs(item.createdAt).format('DD/MM/YYYY HH:mm')}
                        </span>
                      </div>
                      <div className="text-slate-600">Lý do: {item.reason}</div>
                      <div className="text-[11px] text-slate-400">
                        Người sửa:{' '}
                        {item.changedByUser?.fullName || 'Hệ thống'}
                        {item.entityStatusAtChange
                          ? ` • Trạng thái: ${item.entityStatusAtChange}`
                          : ''}
                      </div>
                    </div>
                  ),
                }))}
              />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
