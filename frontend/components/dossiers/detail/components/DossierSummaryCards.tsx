'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { App, Button, Card, InputNumber, Typography } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarOutlined,
  DollarOutlined,
  LockOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { date, money } from '../types';
import { DossierScheduleInlineEditor } from './DossierScheduleInlineEditor';
import { useDossierFinanceSummary } from '@/hooks/use-payments';
import { paymentsService } from '@/services/payments.service';
import { queryKeys } from '@/lib/query-keys';
import { getDisplayCode } from '@/lib/display-code';

const { Text } = Typography;

function PaymentEntry({
  dossierId,
  isLocked,
  totalReceivable,
  remainingDebt,
  isSummaryReady,
  isSummaryLoading,
  isSummaryError,
  onRetry,
}: {
  dossierId: string;
  isLocked: boolean;
  totalReceivable: number;
  remainingDebt: number;
  isSummaryReady: boolean;
  isSummaryLoading: boolean;
  isSummaryError: boolean;
  onRetry: () => void;
}) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState<number | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      paymentsService.createPayment(dossierId, {
        amount: amount as number,
        method: 'BANK_TRANSFER',
        paymentDirection: 'CUSTOMER_RECEIPT',
      }),
    onSuccess: (response) => {
      const paidAmount = Number(response.data?.amount || amount || 0);
      queryClient.setQueryData(
        queryKeys.payments.financeSummary(dossierId),
        (current: any) => {
          if (!current?.data) return current;
          const totalPaid = Number(current.data.totalPaid || 0) + paidAmount;
          const nextReceivable = Number(
            current.data.totalReceivable ?? current.data.totalCost ?? 0,
          );
          return {
            ...current,
            data: {
              ...current.data,
              totalPaid,
              remainingDebt: Math.max(nextReceivable - totalPaid, 0),
            },
          };
        },
      );
      setAmount(null);
      message.success('Đã ghi nhận khoản khách thanh toán');
      queryClient.invalidateQueries({
        queryKey: queryKeys.payments.dossierPayments(dossierId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.payments.financeSummary(dossierId),
      });
    },
    onError: (error: unknown) => {
      message.error(
        error instanceof Error
          ? error.message
          : 'Không thể ghi nhận thanh toán',
      );
    },
  });

  const submit = () => {
    if (!amount || amount <= 0) {
      message.warning('Vui lòng nhập số tiền khách đã thanh toán');
      return;
    }
    if (!isSummaryReady) {
      message.warning('Đang đồng bộ công nợ, vui lòng thử lại sau giây lát');
      return;
    }
    if (amount > remainingDebt) {
      message.warning('Số tiền nhập không được vượt quá công nợ còn lại');
      return;
    }
    createMutation.mutate();
  };

  if (isSummaryError) {
    return (
      <Button size="small" onClick={onRetry}>
        Tải lại công nợ
      </Button>
    );
  }

  if (isLocked) return null;

  // Only show quick payment input when receivable exists and balance remains
  if (!isSummaryReady || totalReceivable <= 0 || remainingDebt <= 0) {
    return null;
  }

  return (
    <div
      role="group"
      className="flex flex-wrap items-center gap-1.5"
      aria-label="Nhập khoản thanh toán mới"
    >
      <InputNumber
        aria-label="Nhập khoản thanh toán mới"
        min={1}
        max={remainingDebt}
        value={amount}
        onChange={(value) => setAmount(value)}
        placeholder="Khoản thu mới"
        size="small"
        className="w-[136px]"
        controls={false}
        disabled={isSummaryLoading}
        formatter={(value) => (value ? Number(value).toLocaleString('vi-VN') : '')}
        parser={(value) => (value || '').replace(/\D/g, '') as unknown as number}
      />
      <Button
        size="small"
        type="primary"
        loading={createMutation.isPending}
        onClick={submit}
      >
        Ghi nhận
      </Button>
    </div>
  );
}

export interface DossierSummaryCardsProps {
  dossier: any;
  estimate: any;
  currentEstimate?: any;
  revenueGross?: number;
  revenue: number;
  cost?: number;
  profit?: number;
  margin?: string;
  meta?: { label: string; className: string; step: number };
  isDrawer?: boolean;
}

export function DossierSummaryCards({
  dossier,
  estimate,
  revenueGross,
  revenue,
  cost = 0,
  profit = 0,
  margin = '0.00',
  isDrawer = false,
}: DossierSummaryCardsProps) {
  const financeSummaryQuery = useDossierFinanceSummary(dossier?.id);
  const financeSummary = financeSummaryQuery.data?.data;
  const isLocked = dossier?.status === 'LOCKED';
  const isFinanceSummaryReady = Boolean(financeSummary);
  const isFinanceSummaryLoading = financeSummaryQuery.isLoading;
  const isFinanceSummaryError = financeSummaryQuery.isError;
  const totalPaid = Number(financeSummary?.totalPaid ?? 0);
  const totalReceivable = Number(financeSummary?.totalReceivable ?? 0);
  const remainingDebt = Math.max(
    Number(financeSummary?.remainingDebt ?? totalReceivable - totalPaid),
    0,
  );
  const currency = estimate?.currency || dossier?.currency || 'VND';
  const hasApprovedReceivable = totalReceivable > 0 || totalPaid > 0;

  const customerPhone =
    typeof dossier?.customer?.phone === 'string' ||
    typeof dossier?.customer?.phone === 'number'
      ? String(dossier.customer.phone).trim()
      : '';
  const customerEmail =
    typeof dossier?.customer?.email === 'string'
      ? dossier.customer.email.trim()
      : '';
  const customerId = dossier?.customer?.id || dossier?.customerId;
  const customerDisplayCode = getDisplayCode(dossier?.customer);

  const infoGridClass = isDrawer
    ? 'grid grid-cols-1 gap-4 md:grid-cols-2'
    : 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-0 xl:divide-x xl:divide-slate-200/80';

  const financialGridClass = isDrawer
    ? 'grid grid-cols-1 gap-4 sm:grid-cols-2'
    : 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 xl:gap-0 xl:divide-x xl:divide-slate-200/80';

  return (
    <div className="space-y-3">
      {/* 1. Dải Tài chính Thống nhất (Single Source of Truth: Doanh thu · Chi phí · Lợi nhuận · Công nợ) */}
      <Card
        className="ceo-card"
        data-testid="dossier-payment-summary-group"
        styles={{ body: { padding: '14px 18px' } }}
      >
        <div className={financialGridClass}>
          {/* Doanh thu thuần */}
          <div className="flex items-start gap-3 min-w-0 xl:pr-5">
            <span className="ceo-metric-icon h-9 w-9 shrink-0 bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]">
              <DollarOutlined aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
                Doanh thu
              </div>
              <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900">
                {money(revenue, currency)}
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)] tabular-nums">
                {revenueGross && Math.round(revenueGross) !== Math.round(revenue)
                  ? `Chưa VAT · Có VAT: ${money(revenueGross, currency)}`
                  : 'Chưa VAT theo dự toán'}
              </div>
            </div>
          </div>

          {/* Chi phí thuần */}
          <div className="min-w-0 xl:px-5">
            <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
              Chi phí dự toán
            </div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900">
              {money(cost, currency)}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)]">
              Quy đổi chưa VAT
            </div>
          </div>

          {/* Lợi nhuận gộp & Tỷ suất */}
          <div className="min-w-0 xl:px-5">
            <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
              Lợi nhuận gộp
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span
                className={`text-base font-bold tabular-nums ${
                  profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {money(profit, currency)}
              </span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                  profit >= 0
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-rose-50 text-rose-600'
                }`}
              >
                {margin}%
              </span>
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)]">
              Tỷ suất lợi nhuận thuần
            </div>
          </div>

          {/* Thanh toán & Công nợ */}
          <div className="min-w-0 xl:pl-5 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
                  Đã thu (Khách trả)
                </div>
                <div className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700">
                  {isFinanceSummaryReady
                    ? money(totalPaid, currency)
                    : isFinanceSummaryError
                      ? 'Lỗi tải'
                      : '...'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
                  Còn phải thu
                </div>
                <div className="mt-0.5 text-sm font-bold tabular-nums text-amber-700">
                  {isFinanceSummaryReady
                    ? money(remainingDebt, currency)
                    : isFinanceSummaryError
                      ? 'Lỗi tải'
                      : '...'}
                </div>
              </div>
            </div>

            {isFinanceSummaryReady && !hasApprovedReceivable ? (
              <div className="text-[11px] text-[var(--color-text-muted)]">
                Chưa phát sinh công nợ (chờ duyệt dự toán)
              </div>
            ) : isFinanceSummaryReady &&
              hasApprovedReceivable &&
              remainingDebt <= 0 ? (
              <div className="text-[11px] font-medium text-emerald-700">
                Đã thanh toán đủ công nợ
              </div>
            ) : (
              <PaymentEntry
                dossierId={dossier?.id}
                isLocked={isLocked}
                totalReceivable={totalReceivable}
                remainingDebt={remainingDebt}
                isSummaryReady={isFinanceSummaryReady}
                isSummaryLoading={isFinanceSummaryLoading}
                isSummaryError={isFinanceSummaryError}
                onRetry={() => financeSummaryQuery.refetch()}
              />
            )}
          </div>
        </div>
      </Card>

      {/* 2. Khung Thông tin Hồ sơ Thống nhất (1 Card sạch thay cho 4 Card rời + hộp Điều hành/Khóa sổ cũ) */}
      <Card className="ceo-card" styles={{ body: { padding: '14px 18px' } }}>
        <div className={infoGridClass}>
          {/* Cột 1: Khách hàng */}
          <div
            className="min-w-0 xl:pr-5"
            data-testid="dossier-customer-summary-card"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
              <TeamOutlined className="text-emerald-700" aria-hidden="true" />
              <span>Khách hàng</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Text strong className="truncate text-sm text-slate-900">
                {dossier?.customer?.displayName || 'Chưa liên kết khách hàng'}
              </Text>
              {customerId && (
                <Link href={`/customers/${customerId}`}>
                  <Button
                    size="small"
                    className="h-5 px-2 text-[11px] font-semibold border-emerald-600/60 text-emerald-800 hover:text-emerald-900"
                  >
                    Hồ sơ
                  </Button>
                </Link>
              )}
            </div>
            <div className="mt-1 space-y-0.5 text-xs text-[var(--color-text-muted)]">
              <div className="font-mono text-[11px]">
                {customerDisplayCode || '-'}
              </div>
              <div className="truncate">
                SĐT:{' '}
                {customerPhone ? (
                  <a
                    href={`tel:${customerPhone}`}
                    className="font-mono font-medium text-[var(--color-text)] hover:text-emerald-700 hover:underline"
                  >
                    {customerPhone}
                  </a>
                ) : (
                  <span className="text-[var(--color-text-soft)]">Chưa có</span>
                )}
              </div>
              <div className="truncate" title={customerEmail || undefined}>
                Email:{' '}
                {customerEmail ? (
                  <a
                    href={`mailto:${customerEmail}`}
                    className="font-medium text-[var(--color-text)] hover:text-emerald-700 hover:underline"
                  >
                    {customerEmail}
                  </a>
                ) : (
                  <span className="text-[var(--color-text-soft)]">Chưa có</span>
                )}
              </div>
            </div>
          </div>

          {/* Cột 2: Chương trình & Lịch trình (không lặp lại ngày đi) */}
          <div className="min-w-0 xl:px-5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
              <CalendarOutlined className="text-emerald-700" aria-hidden="true" />
              <span>Chương trình & Lịch trình</span>
            </div>
            <div
              className="mt-1.5 text-sm font-bold text-slate-900 break-words"
              title={dossier?.route || dossier?.name || undefined}
            >
              {dossier?.route || dossier?.name || '-'}
            </div>
            {dossier?.route && dossier?.name && dossier.route !== dossier.name && (
              <div
                className="mt-0.5 truncate text-xs text-[var(--color-text-muted)]"
                title={dossier.name}
              >
                {dossier.name}
              </div>
            )}
            <div className="mt-1.5 text-xs font-semibold tabular-nums text-slate-800">
              {dossier?.startDate
                ? dossier?.endDate
                  ? `${date(dossier.startDate)} → ${date(dossier.endDate)}`
                  : `Từ ${date(dossier.startDate)}`
                : 'Chưa có ngày đi'}
              {dossier?.tourDuration && (
                <span className="ml-1.5 font-normal text-[var(--color-text-muted)]">
                  ({dossier.tourDuration})
                </span>
              )}
            </div>
            <div className="mt-2">
              <DossierScheduleInlineEditor dossier={dossier} />
            </div>
          </div>

          {/* Cột 3: Sale phụ trách */}
          <div
            className="min-w-0 xl:px-5"
            data-testid="dossier-sales-summary-card"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
              <UserOutlined className="text-emerald-700" aria-hidden="true" />
              <span>Sale phụ trách</span>
            </div>
            <div className="mt-1.5 truncate text-sm font-bold text-slate-900">
              {dossier?.salesUser?.fullName || 'Chưa phân công'}
            </div>
            <div className="mt-1 space-y-0.5 text-xs text-[var(--color-text-muted)]">
              {dossier?.salesUser?.employeeCode && (
                <div>Mã NV: {dossier.salesUser.employeeCode}</div>
              )}
              {dossier?.salesUser?.email && (
                <div className="truncate" title={dossier.salesUser.email}>
                  {dossier.salesUser.email}
                </div>
              )}
            </div>
          </div>

          {/* Cột 4: Điều hành & Khóa sổ */}
          <div className="min-w-0 xl:pl-5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
              <LockOutlined className="text-emerald-700" aria-hidden="true" />
              <span>Điều hành & Khóa sổ</span>
            </div>
            <div className="mt-1.5 truncate text-sm font-bold text-slate-900">
              {dossier?.operatorUser?.fullName || 'Chưa phân công'}
            </div>
            {dossier?.operatorUser?.email && (
              <div
                className="mt-0.5 truncate text-xs text-[var(--color-text-muted)]"
                title={dossier.operatorUser.email}
              >
                {dossier.operatorUser.email}
              </div>
            )}
            <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-[var(--color-text-muted)]">
              Ngày khóa sổ:{' '}
              <strong className="tabular-nums text-slate-800">
                {dossier?.lockedAt
                  ? dayjs(dossier.lockedAt).format('DD/MM/YYYY')
                  : 'Chưa khóa'}
              </strong>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
