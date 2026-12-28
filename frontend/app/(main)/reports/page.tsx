'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Drawer,
  Empty,
  Input,
  Popconfirm,
  Select,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  DeleteOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilePdfOutlined,
  FolderOpenOutlined,
  InfoCircleOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import { useDebounce } from '@/hooks/use-debounce';
import {
  useReport,
  useStyledReportExport,
  useReportMutations,
  useSavedReports,
} from '@/hooks/use-reports';
import { useUsersList } from '@/hooks/use-users';
import { formatCurrency } from '@/lib/financial-calculations';
import { downloadNamedReport, reportFilename, showPdfPreview } from '@/lib/report-download';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useReportStore } from '@/lib/stores/report-store';
import { reportTypeLabel, SavedReport } from '@/services/reports.service';
import { FinancialReportingShell } from '@/components/reports/FinancialReportingShell';
import {
  getCustomerTypeLabel,
  getCustomerTypeTagClassName,
} from '@/lib/customer-classification';
import type {
  ReportFormat,
  ReportQueryParams,
  ReportRow,
  ReportType,
} from '@/types/report';

const { RangePicker } = DatePicker;
const { Text } = Typography;
type ReportRecord = Record<string, unknown>;

const reportTypes: Array<{
  key: ReportType;
  label: string;
}> = [
  { key: 'revenue', label: 'Doanh thu' },
  { key: 'sales-performance', label: 'Hiệu suất Sales' },
  { key: 'customer', label: 'Khách hàng' },
  { key: 'supplier', label: 'Nhà cung cấp' },
];

function numberValue(value: unknown): number {
  return typeof value === 'number' ? value : Number(value || 0);
}

function money(value: unknown, currency?: unknown) {
  const curr = typeof currency === 'string' && currency.trim() ? currency.trim() : 'VND';
  return formatCurrency(numberValue(value), curr);
}

function dateLabel(value: unknown) {
  return value ? dayjs(String(value)).format('DD/MM/YYYY') : '—';
}

function statusLabel(value: unknown) {
  return value ? String(value).replaceAll('_', ' ') : '—';
}

function rowKey(row: ReportRecord) {
  return String(
    row.dossierId || row.salesUserId || row.customerId || row.supplierId,
  );
}

export default function ReportsPage() {
  const [messageApi, contextHolder] = message.useMessage();
  const [isSavedDrawerOpen, setIsSavedDrawerOpen] = useState(false);
  const [lastPdf, setLastPdf] = useState<{ blob: Blob; filename: string } | null>(null);

  const hasPermission = useAuthStore((state) => state.hasPermission);
  const isExecutiveAdmin = useAuthStore((state) => state.isExecutiveAdmin);
  const isAccountant = useAuthStore((state) => state.isAccountant);

  const reportType = useReportStore((state) => state.reportType);
  const periodStart = useReportStore((state) => state.periodStart);
  const periodEnd = useReportStore((state) => state.periodEnd);
  const salesUserId = useReportStore((state) => state.salesUserId);
  const searchInput = useReportStore((state) => state.searchInput);
  const page = useReportStore((state) => state.page);
  const pageSize = useReportStore((state) => state.pageSize);

  const setReportType = useReportStore((state) => state.setReportType);
  const setDateRange = useReportStore((state) => state.setDateRange);
  const setSalesUserId = useReportStore((state) => state.setSalesUserId);
  const setSearchInput = useReportStore((state) => state.setSearchInput);
  const setPage = useReportStore((state) => state.setPage);
  const applySavedFilters = useReportStore((state) => state.applySavedFilters);

  const debouncedSearch = useDebounce(searchInput, 350);
  const canViewReports = hasPermission('report.view');
  const canExportReports = hasPermission('report.export');
  const canFilterSales =
    hasPermission('report.view.all') ||
    isExecutiveAdmin() ||
    isAccountant();

  const dates = useMemo<[Dayjs, Dayjs]>(
    () => [dayjs(periodStart), dayjs(periodEnd)],
    [periodStart, periodEnd],
  );

  const queryParams = useMemo<ReportQueryParams>(
    () => ({
      periodStart,
      periodEnd,
      page,
      pageSize,
      ...(salesUserId ? { userId: salesUserId } : {}),
      ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
    }),
    [periodStart, periodEnd, page, pageSize, salesUserId, debouncedSearch],
  );

  const reportQuery = useReport<ReportRow>(reportType, queryParams, {
    enabled: canViewReports,
  });

  const exportMutation = useStyledReportExport();
  const savedReports = useSavedReports(
    { page: 1, pageSize: 20 },
    { enabled: canViewReports },
  );
  const { createSavedMutation, deleteSavedMutation, isCreatingSaved, isDeletingSaved } =
    useReportMutations();

  const usersQuery = useUsersList(
    { pageSize: 100, status: 'ACTIVE' },
    { enabled: canViewReports && canFilterSales },
  );

  const salesOptions = useMemo(() => {
    const base = [{ label: 'Tất cả nhân viên (Toàn quyền)', value: 'ALL' }];
    if (!usersQuery.users?.length) return base;
    return [
      ...base,
      ...usersQuery.users.map((u) => ({
        label: `${u.fullName} (${u.employeeCode || u.email})`,
        value: u.id,
      })),
    ];
  }, [usersQuery.users]);

  const rows = (reportQuery.data?.data || []) as unknown as ReportRecord[];
  const summary = reportQuery.data?.meta.summary;
  const reportTitle = reportTypeLabel(reportType);
  const savedCount = savedReports.data?.data?.length || 0;

  const columns = useMemo<ColumnsType<ReportRecord>>(() => {
    const right = { align: 'right' as const };
    if (reportType === 'revenue') {
      return [
        {
          title: 'Hồ sơ',
          dataIndex: 'dossierCode',
          render: (value: unknown, record: ReportRecord) => {
            const code = String(value || '—');
            const dossierId = record.dossierId as string | undefined;
            if (!dossierId) return code;
            return (
              <Link
                href={`/dossiers/${dossierId}`}
                className="font-semibold text-[var(--color-primary-700)] hover:underline"
              >
                {code}
              </Link>
            );
          },
        },
        {
          title: 'Khách hàng',
          dataIndex: 'customerName',
          render: (value: unknown) => value || '—',
        },
        {
          title: 'Sales',
          dataIndex: 'salesUserName',
          render: (value: unknown) => value || 'Chưa gán',
        },
        {
          title: 'Ngày duyệt',
          dataIndex: 'approvedAt',
          render: (value: unknown, record: ReportRecord) =>
            dateLabel(value || record.lockedAt),
        },
        {
          title: 'Doanh thu',
          dataIndex: 'revenueNet',
          render: (value: unknown, record: ReportRecord) =>
            money(value, record.currency),
          ...right,
        },
        {
          title: 'Chi phí',
          dataIndex: 'costNet',
          render: (value: unknown, record: ReportRecord) =>
            money(value, record.currency),
          ...right,
        },
        {
          title: 'Lợi nhuận',
          dataIndex: 'profit',
          render: (value: unknown, record: ReportRecord) =>
            money(value, record.currency),
          ...right,
        },
        {
          title: 'Còn phải thu',
          dataIndex: 'customerOutstanding',
          render: (value: unknown, record: ReportRecord) =>
            money(value, record.currency),
          ...right,
        },
      ];
    }
    if (reportType === 'sales-performance') {
      return [
        {
          title: 'Sales',
          dataIndex: 'salesUserName',
          render: (value: unknown) => value || '—',
        },
        {
          title: 'Mã NV',
          dataIndex: 'employeeCode',
          render: (value: unknown) => value || '—',
        },
        { title: 'Số hồ sơ', dataIndex: 'dossierCount', ...right },
        {
          title: 'Hồ sơ thành công',
          dataIndex: 'successfulDossierCount',
          ...right,
        },
        {
          title: 'Tỷ lệ chốt',
          dataIndex: 'closeRate',
          render: (value) => `${numberValue(value).toFixed(2)}%`,
          ...right,
        },
        {
          title: 'Doanh thu',
          dataIndex: 'revenueNet',
          render: (val) => money(val),
          ...right,
        },
        {
          title: 'Lợi nhuận',
          dataIndex: 'profit',
          render: (val) => money(val),
          ...right,
        },
      ];
    }
    if (reportType === 'customer') {
      return [
        {
          title: 'Mã KH',
          dataIndex: 'customerCode',
          render: (value: unknown) => value || '—',
        },
        {
          title: 'Khách hàng',
          dataIndex: 'customerName',
          render: (value: unknown) => value || '—',
        },
        {
          title: 'Loại',
          dataIndex: 'customerType',
          render: (value: unknown) => {
            if (typeof value !== 'string' || !value.trim()) return '—';
            return (
              <Tag className={getCustomerTypeTagClassName(value)}>
                {getCustomerTypeLabel(value)}
              </Tag>
            );
          },
        },
        { title: 'Số hồ sơ', dataIndex: 'dossierCount', ...right },
        {
          title: 'Doanh thu',
          dataIndex: 'revenueNet',
          render: (val) => money(val),
          ...right,
        },
        {
          title: 'Lợi nhuận',
          dataIndex: 'profit',
          render: (val) => money(val),
          ...right,
        },
        {
          title: 'Còn phải thu',
          dataIndex: 'customerOutstanding',
          render: (val) => money(val),
          ...right,
        },
      ];
    }
    return [
      {
        title: 'Mã NCC',
        dataIndex: 'supplierCode',
        render: (value: unknown) => value || '—',
      },
      {
        title: 'Nhà cung cấp',
        dataIndex: 'supplierName',
        render: (value: unknown) => value || '—',
      },
      { title: 'Trạng thái', dataIndex: 'supplierStatus', render: statusLabel },
      { title: 'Số hồ sơ', dataIndex: 'dossierCount', ...right },
      {
        title: 'Chi phí',
        dataIndex: 'costNet',
        render: (val) => money(val),
        ...right,
      },
    ];
  }, [reportType]);

  const handleSaveReport = async () => {
    let rangeLabel = `${dates[0].format('DD/MM/YYYY')} - ${dates[1].format('DD/MM/YYYY')}`;
    if (periodStart.endsWith('-01-01') && periodEnd.endsWith('-12-31') && dates[0].year() === dates[1].year()) {
      rangeLabel = `Năm ${dates[0].year()}`;
    } else if (
      dates[0].isSame(dates[0].startOf('month'), 'day') &&
      dates[1].isSame(dates[1].endOf('month'), 'day') &&
      dates[0].month() === dates[1].month()
    ) {
      rangeLabel = `Tháng ${dates[0].format('MM/YYYY')}`;
    }

    try {
      await createSavedMutation.mutateAsync({
        name: `${reportTitle} - ${rangeLabel}`,
        reportType: reportType.toUpperCase(),
        filters: { ...queryParams },
      });
      messageApi.success('Đã lưu báo cáo thành công');
    } catch (error) {
      messageApi.error(
        error instanceof Error ? error.message : 'Không thể lưu báo cáo',
      );
    }
  };

  const handleExport = async (requestedFormat: ReportFormat) => {
    if (!canExportReports) {
      messageApi.warning('Bạn không có quyền xuất báo cáo');
      return;
    }
    let preview: Window | null = null;
    if (requestedFormat === 'PDF') {
      preview = window.open('', '_blank');
      if (!preview) {
        messageApi.warning('Vui lòng cho phép mở cửa sổ mới để xem PDF');
        return;
      }
      preview.document.write(
        '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Báo cáo PDF</title><body style="font:16px Arial;padding:32px">Đang tạo báo cáo PDF…</body></html>',
      );
      preview.document.close();
    }
    try {
      const filename = reportFilename(reportType, dates[0].format('YYYYMMDD'), dates[1].format('YYYYMMDD'), requestedFormat);
      const blob = await exportMutation.mutateAsync({
        payload: {
          reportType,
          format: requestedFormat,
          filters: {
            periodStart: queryParams.periodStart,
            periodEnd: queryParams.periodEnd,
            ...(queryParams.userId ? { userId: queryParams.userId } : {}),
            ...(queryParams.search ? { search: queryParams.search } : {}),
          },
        },
        filename,
      });
      if (requestedFormat === 'PDF') {
        if (!preview || preview.closed) return;
        showPdfPreview(preview, blob);
        setLastPdf({ blob, filename });
        messageApi.success('Đã mở bản xem trước PDF');
      } else {
        messageApi.success(`Đã xuất báo cáo ${requestedFormat}`);
      }
    } catch (error) {
      if (preview && !preview.closed) preview.close();
      messageApi.error(
        error instanceof Error ? error.message : 'Không thể xuất báo cáo',
      );
    }
  };

  const handleApplySavedReport = (saved: SavedReport) => {
    if (saved.reportType) {
      const type = saved.reportType.toLowerCase() as ReportType;
      if (['revenue', 'sales-performance', 'customer', 'supplier'].includes(type)) {
        setReportType(type);
      }
    }
    if (saved.filters) {
      applySavedFilters(saved.filters);
    }
    setIsSavedDrawerOpen(false);
    messageApi.info(`Đã áp dụng bộ lọc: ${saved.name}`);
  };

  return (
    <>
      {contextHolder}
      <FinancialReportingShell>
        {!canViewReports ? (
        <Card className="ceo-card">
          <Empty description="Bạn không có quyền xem báo cáo" />
        </Card>
      ) : (
        <div className="reports-page space-y-4">
          {/* 2. Bộ Lọc Báo Cáo Tinh Gọn Full-Width */}
          <Card className="ceo-card" title="Bộ lọc báo cáo">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              <label className="space-y-2">
                <span className="block text-xs font-semibold">Loại báo cáo</span>
                <Select
                  className="w-full"
                  value={reportType}
                  onChange={(value: ReportType) => setReportType(value)}
                  options={reportTypes.map((type) => ({
                    label: type.label,
                    value: type.key,
                  }))}
                />
              </label>

              <label className="space-y-2">
                <span className="block text-xs font-semibold">Khoảng thời gian</span>
                <RangePicker
                  className="w-full"
                  value={dates}
                  onChange={(value) =>
                    value?.[0] &&
                    value?.[1] &&
                    setDateRange(
                      value[0].format('YYYY-MM-DD'),
                      value[1].format('YYYY-MM-DD'),
                    )
                  }
                  format="DD/MM/YYYY"
                  allowClear={false}
                />
              </label>

              <label className="space-y-2">
                <span className="block text-xs font-semibold">Nhân viên Sales</span>
                <Select
                  className="w-full"
                  value={salesUserId || 'ALL'}
                  disabled={!canFilterSales}
                  onChange={(value) => setSalesUserId(value)}
                  options={salesOptions}
                  loading={usersQuery.isLoading}
                  placeholder="Lọc theo nhân viên Sales"
                />
              </label>

              <label className="space-y-2 md:col-span-2 xl:col-span-2">
                <span className="block text-xs font-semibold">Tìm kiếm từ khóa</span>
                <Input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Mã hồ sơ, tên khách hàng, mã NCC..."
                  allowClear
                />
              </label>

              <div className="space-y-2">
                <span className="block text-xs font-semibold">Phạm vi bảo mật</span>
                <Tag color="green" className="mt-1 py-1">
                  {canFilterSales
                    ? 'Toàn quyền công ty (CEO / Admin)'
                    : 'Backend tự giới hạn theo RBAC cá nhân'}
                </Tag>
              </div>
            </div>

            {/* Thanh Nút Thao Tác Sạch Đẹp & Sang Trọng */}
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--color-divider)] pt-4">
              <Button
                icon={<EyeOutlined />}
                className="skylux-primary-button"
                onClick={() => reportQuery.refetch()}
                loading={reportQuery.isFetching}
              >
                Xem trước
              </Button>
              <Button
                icon={<SaveOutlined />}
                onClick={handleSaveReport}
                loading={isCreatingSaved}
              >
                Lưu bộ lọc
              </Button>
              <Button
                icon={<FolderOpenOutlined />}
                onClick={() => setIsSavedDrawerOpen(true)}
              >
                Báo cáo đã lưu ({savedCount})
              </Button>
              <Button
                icon={<FileExcelOutlined />}
                onClick={() => handleExport('XLSX')}
                loading={exportMutation.isPending && exportMutation.variables?.payload.format === 'XLSX'}
                disabled={!canExportReports}
              >
                Xuất Excel (.xlsx)
              </Button>
              <Button
                icon={<FilePdfOutlined />}
                onClick={() => handleExport('PDF')}
                loading={exportMutation.isPending && exportMutation.variables?.payload.format === 'PDF'}
                disabled={!canExportReports}
              >
                Xuất PDF (.pdf)
              </Button>
              {lastPdf && canExportReports && (
                <Button
                  icon={<DownloadOutlined />}
                  title={lastPdf.filename}
                  onClick={() => downloadNamedReport(lastPdf.blob, lastPdf.filename)}
                >
                  Tải PDF đã xuất
                </Button>
              )}
            </div>
          </Card>

          {/* 3. Bảng Dữ Liệu Xem Trước 100% Full-Width */}
          <Card
            className="ceo-card w-full"
            title={
              <div className="flex items-center gap-2">
                <span>Xem trước: {reportTitle}</span>
                <Tooltip title="Doanh thu và chi phí được ghi nhận từ lúc hồ sơ và dự toán được phê duyệt (APPROVED trở lên).">
                  <InfoCircleOutlined className="cursor-pointer text-sm text-[var(--color-text-muted)] hover:text-[var(--color-primary-700)]" />
                </Tooltip>
              </div>
            }
            extra={
              <Text className="text-xs text-[var(--color-text-muted)]">
                Kỳ lọc: {dates[0].format('DD/MM/YYYY')} - {dates[1].format('DD/MM/YYYY')}
              </Text>
            }
          >
            {reportQuery.isError ? (
              <Alert
                type="error"
                showIcon
                title="Không thể tải báo cáo"
                description={
                  reportQuery.error instanceof Error
                    ? reportQuery.error.message
                    : 'Vui lòng thử lại sau.'
                }
              />
            ) : (
              <>
                <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-md bg-[var(--color-primary-soft)] p-3">
                    <Text type="secondary">Doanh thu ròng</Text>
                    <div className="mt-1 text-lg font-bold text-[var(--color-primary-900)]">
                      {money(summary?.revenueNet)}
                    </div>
                  </div>
                  <div className="rounded-md bg-[var(--color-gold-soft)] p-3">
                    <Text type="secondary">Chi phí ròng</Text>
                    <div className="mt-1 text-lg font-bold">
                      {money(summary?.costNet)}
                    </div>
                  </div>
                  <div className="rounded-md bg-[var(--color-primary-soft)] p-3">
                    <Text type="secondary">Lợi nhuận</Text>
                    <div className="mt-1 text-lg font-bold text-[var(--color-primary-600)]">
                      {money(summary?.profit)}
                    </div>
                  </div>
                </div>

                <Table<ReportRecord>
                  rowKey={rowKey}
                  dataSource={rows}
                  loading={reportQuery.isLoading || reportQuery.isFetching}
                  pagination={{
                    current: reportQuery.data?.meta.page || page,
                    pageSize: reportQuery.data?.meta.pageSize || 20,
                    total: reportQuery.data?.meta.total || 0,
                    showSizeChanger: false,
                    onChange: (nextPage) => setPage(nextPage),
                  }}
                  scroll={{ x: 1000 }}
                  className="ceo-table"
                  columns={columns}
                  locale={{
                    emptyText: (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description="Không có dữ liệu phù hợp trong khoảng thời gian đã chọn"
                      />
                    ),
                  }}
                />
              </>
            )}
          </Card>
        </div>
      )}

      {/* 4. Drawer Báo Cáo Đã Lưu (Ngăn kéo sang trọng, không chiếm dụng diện tích) */}
      <Drawer
        title={
          <div className="flex items-center gap-2">
            <FolderOpenOutlined className="text-[var(--color-primary-700)]" />
            <span>Báo cáo đã lưu ({savedCount})</span>
          </div>
        }
        placement="right"
        size={420}
        open={isSavedDrawerOpen}
        onClose={() => setIsSavedDrawerOpen(false)}
      >
        {savedReports.isLoading ? (
          <div className="ceo-empty-panel min-h-[200px]">Đang tải...</div>
        ) : savedReports.data?.data?.length ? (
          <div className="space-y-3">
            {savedReports.data.data.map((report) => (
              <div
                key={report.id}
                onClick={() => handleApplySavedReport(report)}
                className="group flex cursor-pointer items-center justify-between rounded-lg border border-[var(--color-divider)] p-3.5 transition-all hover:border-[var(--color-primary-700)] hover:bg-[var(--color-primary-soft)] hover:shadow-sm"
              >
                <div className="min-w-0 flex-1 pr-2">
                  <div className="truncate font-semibold text-sm group-hover:text-[var(--color-primary-700)]">
                    {report.name}
                  </div>
                  <div className="mt-1 text-xs text-[var(--color-text-muted)]">
                    {reportTypeLabel(
                      (report.reportType?.toLowerCase() || 'revenue') as ReportType,
                    )}{' '}
                    · Lưu ngày {dayjs(report.createdAt).format('DD/MM/YYYY')}
                  </div>
                </div>
                <Popconfirm
                  title="Xóa bộ lọc này?"
                  description="Bạn có chắc muốn xóa báo cáo đã lưu này?"
                  onConfirm={(e) => {
                    e?.stopPropagation();
                    deleteSavedMutation.mutate(report.id);
                  }}
                  onCancel={(e) => e?.stopPropagation()}
                  okText="Xóa"
                  cancelText="Hủy"
                  okButtonProps={{ danger: true }}
                >
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={(e) => e.stopPropagation()}
                    loading={
                      isDeletingSaved &&
                      deleteSavedMutation.variables === report.id
                    }
                    className="opacity-0 transition-opacity group-hover:opacity-100"
                  />
                </Popconfirm>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Chưa có báo cáo đã lưu nào"
          />
        )}
      </Drawer>
      </FinancialReportingShell>
    </>
  );
}
