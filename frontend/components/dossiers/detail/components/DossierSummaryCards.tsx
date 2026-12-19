'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { App, Button, Card, Col, InputNumber, Row, Tag, Typography } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarOutlined,
  DollarOutlined,
  FolderOpenOutlined,
  TeamOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { date, money } from '../types';
import { DossierScheduleInlineEditor } from './DossierScheduleInlineEditor';
import { useDossierFinanceSummary } from '@/hooks/use-payments';
import { paymentsService } from '@/services/payments.service';
import { queryKeys } from '@/lib/query-keys';
import { getDisplayCode } from '@/lib/display-code';

const { Text } = Typography;

function SummaryCard({
  label,
  value,
  sub,
  details,
  testId,
  icon,
  tone = 'green',
  action,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  details?: React.ReactNode;
  testId?: string;
  icon: React.ReactNode;
  tone?: 'green' | 'gold' | 'blue';
  action?: React.ReactNode;
}) {
  const color =
    tone === 'gold'
      ? 'bg-[var(--color-gold-soft)] text-[var(--color-gold-strong)]'
      : tone === 'blue'
      ? 'bg-[var(--color-info-soft)] text-[var(--color-info)]'
      : 'bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]';
  return (
    <Card className="ceo-card h-full" data-testid={testId}>
      <div className="flex items-start gap-3">
        <span className={`ceo-metric-icon h-10 w-10 shrink-0 ${color}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <Text className="text-xs text-[var(--color-text-muted)]">{label}</Text>
          <div className="mt-1 truncate text-sm font-bold">{value}</div>
          {sub && (
            <div className="mt-1 truncate text-xs text-[var(--color-text-muted)]">
              {sub}
            </div>
          )}
          {details && (
            <div className="mt-1 space-y-0.5 text-xs text-[var(--color-text-muted)]">
              {details}
            </div>
          )}
          {action && <div className="mt-2">{action}</div>}
        </div>
      </div>
    </Card>
  );
}

function PaymentEntry({
  dossierId,
  isLocked,
  remainingDebt,
  isSummaryReady,
  isSummaryLoading,
  isSummaryError,
  onRetry,
}: {
  dossierId: string;
  isLocked: boolean;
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
          const totalReceivable = Number(
            current.data.totalReceivable ?? current.data.totalCost ?? 0,
          );
          return {
            ...current,
            data: {
              ...current.data,
              totalPaid,
              remainingDebt: Math.max(totalReceivable - totalPaid, 0),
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

  if (isLocked) return null;

  return (
    <div className="flex items-center gap-1.5" aria-label="Nhập khoản thanh toán mới">
      <InputNumber
        min={1}
        max={remainingDebt}
        value={amount}
        onChange={(value) => setAmount(value)}
        placeholder="Khoản thu mới"
        size="small"
        className="w-[140px]"
        controls={false}
        disabled={!isSummaryReady || remainingDebt <= 0}
        formatter={(value) => (value ? Number(value).toLocaleString('vi-VN') : '')}
        parser={(value) => (value || '').replace(/\D/g, '') as unknown as number}
      />
      <Button
        size="small"
        type="primary"
        loading={createMutation.isPending}
        disabled={isSummaryError ? false : !isSummaryReady || remainingDebt <= 0}
        onClick={isSummaryError ? onRetry : submit}
      >
        {isSummaryLoading
          ? 'Đang tải...'
          : isSummaryError
            ? 'Thử lại'
            : remainingDebt > 0
              ? 'Ghi nhận'
              : 'Đã đủ công nợ'}
      </Button>
    </div>
  );
}

export interface DossierSummaryCardsProps {
  dossier: any;
  estimate: any;
  currentEstimate: any;
  revenue: number;
  cost?: number;
  profit?: number;
  margin?: string;
  meta: { label: string; className: string; step: number };
  isDrawer?: boolean;
}

export function DossierSummaryCards({
  dossier,
  estimate,
  currentEstimate,
  revenue,
  meta,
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

  return (
    <div className="space-y-3">
      {/* Nhóm 1: Thông tin chính hồ sơ */}
      <Row gutter={[12, 12]}>
        <Col xs={24} md={12} xl={isDrawer ? 12 : 6}>
          <SummaryCard
            testId="dossier-customer-summary-card"
            label="Khách hàng"
            value={dossier?.customer?.displayName || 'Chưa liên kết khách hàng'}
            sub={
              <span className="inline-flex items-center gap-2">
                <span>{customerDisplayCode || '-'}</span>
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
              </span>
            }
            details={
              <>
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
              </>
            }
            icon={<TeamOutlined />}
          />
        </Col>

        <Col xs={24} md={12} xl={isDrawer ? 12 : 6}>
          <SummaryCard
            label="Tuyến / Chương trình"
            value={dossier?.route || dossier?.name || '-'}
            sub={
              dossier?.startDate && dossier?.endDate
                ? `${date(dossier.startDate)} - ${date(dossier.endDate)}`
                : undefined
            }
            details={
              dossier?.route && dossier?.name && dossier.route !== dossier.name ? (
                <div className="truncate" title={dossier.name}>
                  {dossier.name}
                </div>
              ) : undefined
            }
            icon={<FolderOpenOutlined />}
          />
        </Col>

        <Col xs={24} md={12} xl={isDrawer ? 12 : 6}>
          <SummaryCard
            label="Ngày đi - Ngày về"
            value={
              dossier?.startDate
                ? dossier?.endDate
                  ? `${date(dossier.startDate)} → ${date(dossier.endDate)}`
                  : `Từ ${date(dossier.startDate)}`
                : '-'
            }
            sub={
              dossier?.tourDuration
                ? `Thời lượng: ${dossier.tourDuration}`
                : 'Chưa có thời lượng'
            }
            icon={<CalendarOutlined />}
            action={<DossierScheduleInlineEditor dossier={dossier} />}
          />
        </Col>

        <Col xs={24} md={12} xl={isDrawer ? 12 : 6}>
          <SummaryCard
            label="Trạng thái & Sale phụ trách"
            value={
              <span className="inline-flex items-center gap-2">
                <Tag className={`${meta.className} m-0`}>{meta.label}</Tag>
                <span className="text-xs font-medium text-[var(--color-text-muted)]">
                  {currentEstimate ? `v${currentEstimate.versionNo}` : 'Chưa có DT'}
                </span>
              </span>
            }
            sub={`Sale: ${dossier?.salesUser?.fullName || '-'}`}
            details={
              dossier?.salesUser?.email ? (
                <div className="truncate">{dossier.salesUser.email}</div>
              ) : undefined
            }
            icon={<WarningOutlined />}
            tone="gold"
          />
        </Col>
      </Row>

      {/* Nhóm 2: Thanh toán gọn (Doanh thu - Đã thu - Còn phải thu) */}
      <Card
        className="ceo-card"
        data-testid="dossier-payment-summary-group"
        styles={{ body: { padding: '14px 18px' } }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6 sm:gap-10">
            <div className="flex items-center gap-2.5">
              <span className="ceo-metric-icon h-9 w-9 shrink-0 bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]">
                <DollarOutlined />
              </span>
              <div>
                <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
                  Doanh thu
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {money(revenue, estimate?.currency)}
                </div>
                <div className="text-[11px] text-[var(--color-text-muted)]">
                  Chưa VAT theo dự toán
                </div>
              </div>
            </div>

            <div className="border-l border-slate-200/80 pl-5">
              <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
                Đã thu (Khách trả)
              </div>
              <div className="text-sm font-bold text-emerald-700">
                {isFinanceSummaryReady
                  ? money(totalPaid, estimate?.currency)
                  : isFinanceSummaryError
                    ? 'Không tải được'
                    : 'Đang tải...'}
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)]">
                Thực thu từ khách
              </div>
            </div>

            <div className="border-l border-slate-200/80 pl-5">
              <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
                Còn phải thu
              </div>
              <div className="text-sm font-bold text-amber-700">
                {isFinanceSummaryReady
                  ? money(remainingDebt, estimate?.currency)
                  : isFinanceSummaryError
                    ? 'Không tải được'
                    : 'Đang tải...'}
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)]">
                Công nợ còn lại
              </div>
            </div>
          </div>

          <PaymentEntry
            dossierId={dossier?.id}
            isLocked={isLocked}
            remainingDebt={remainingDebt}
            isSummaryReady={isFinanceSummaryReady}
            isSummaryLoading={isFinanceSummaryLoading}
            isSummaryError={isFinanceSummaryError}
            onRetry={() => financeSummaryQuery.refetch()}
          />
        </div>
      </Card>
    </div>
  );
}
