'use client';

import React from 'react';
import Link from 'next/link';
import { Card, Tag, Typography } from 'antd';
import {
  EditOutlined,
  MailOutlined,
  PhoneOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { getDisplayCode } from '@/lib/display-code';
import { formatDateTime } from '@/lib/formatters';
import type { EstimateItem } from '@/types/estimate';

const { Text } = Typography;

export interface EstimateCustomerContactCardProps {
  dossier: any;
  estimate?: Partial<EstimateItem> | null;
}

export const EstimateCustomerContactCard: React.FC<
  EstimateCustomerContactCardProps
> = ({ dossier, estimate }) => {
  const customer = dossier?.customer || estimate?.dossier?.customer;
  const customerId = customer?.id || dossier?.customerId;
  const customerName = customer?.displayName || 'Chưa liên kết khách hàng';
  const customerCode = getDisplayCode(customer);

  const livePhone =
    typeof customer?.phone === 'string' || typeof customer?.phone === 'number'
      ? String(customer.phone).trim()
      : '';
  const liveEmail =
    typeof customer?.email === 'string' && customer.email.trim()
      ? customer.email.trim()
      : '';
  const snapshotPhone = estimate?.customerPhoneSnapshot?.trim() || '';
  const snapshotEmail = estimate?.customerEmailSnapshot?.trim() || '';
  const hasContactSnapshot = Boolean(estimate?.contactSnapshotAt);
  const contactChangedSinceSnapshot =
    Boolean(customer) &&
    hasContactSnapshot &&
    (livePhone.replace(/\D/g, '') !== snapshotPhone.replace(/\D/g, '') ||
      liveEmail.toLowerCase() !== snapshotEmail.toLowerCase());

  return (
    <Card
      className="rounded-2xl border-slate-100 shadow-sm bg-white"
      styles={{ body: { padding: '14px 18px' } }}
      data-testid="estimate-customer-contact-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        {/* Left: Canonical Customer Info & Quick Contact Actions */}
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <UserOutlined className="text-base" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Khách hàng (Nguồn chuẩn)
              </span>
              {customerCode && (
                <Tag color="blue" className="m-0 font-mono text-[11px]">
                  {customerCode}
                </Tag>
              )}
            </div>

            <div className="text-sm font-bold text-slate-900 truncate">
              {customerName}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-0.5 text-xs">
              <span className="inline-flex items-center gap-1.5">
                <PhoneOutlined className="text-emerald-600" />
                <span className="text-slate-500">SĐT:</span>
                {livePhone ? (
                  <a
                    href={`tel:${livePhone}`}
                    className="font-mono font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                  >
                    {livePhone}
                  </a>
                ) : (
                  <Text type="secondary">Chưa có</Text>
                )}
              </span>

              <span className="inline-flex items-center gap-1.5 min-w-0">
                <MailOutlined className="text-emerald-600 shrink-0" />
                <span className="text-slate-500 shrink-0">Email:</span>
                {liveEmail ? (
                  <a
                    href={`mailto:${liveEmail}`}
                    className="font-medium text-emerald-700 hover:text-emerald-900 hover:underline truncate max-w-[260px]"
                    title={liveEmail}
                  >
                    {liveEmail}
                  </a>
                ) : (
                  <Text type="secondary">Chưa có</Text>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Link to the canonical customer record */}
        <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
          {customerId && (
            <Link
              href={`/customers/${customerId}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
            >
              <EditOutlined />
              <span>Chỉnh sửa tại hồ sơ khách hàng</span>
            </Link>
          )}

        </div>
      </div>

      <div
        className="mt-3 border-t border-slate-100 pt-3"
        data-testid="estimate-contact-snapshot"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Bản chụp liên hệ lúc tạo/gửi duyệt
            {hasContactSnapshot && (
              <span className="ml-2 font-normal normal-case tracking-normal text-slate-400">
                {formatDateTime(estimate?.contactSnapshotAt)}
              </span>
            )}
          </div>
          {contactChangedSinceSnapshot && (
            <Tag color="gold" className="m-0">
              Hồ sơ khách hàng đã cập nhật mới hơn
            </Tag>
          )}
        </div>

        {hasContactSnapshot ? (
          <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
            <span>
              SĐT: <span className="font-medium">{snapshotPhone || 'Chưa có'}</span>
            </span>
            <span>
              Email: <span className="font-medium">{snapshotEmail || 'Chưa có'}</span>
            </span>
          </div>
        ) : (
          <Text type="secondary" className="mt-1 block text-xs">
            Dự toán này chưa có bản chụp liên hệ.
          </Text>
        )}
      </div>
    </Card>
  );
};
