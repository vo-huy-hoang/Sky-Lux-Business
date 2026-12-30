'use client';

import React from 'react';
import dayjs from 'dayjs';
import { Button, Card, DatePicker, Input, Select } from 'antd';
import { DossierStatus, getDossierStatusMeta } from '@/lib/dossier-status-metadata';
import {
  CheckCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';

const statusOptions = [
  { label: 'Tất cả', value: '' },
  { label: 'Mới nhập', value: 'DRAFT' },
  { label: 'Đã gửi', value: 'SUBMITTED' },
  { label: 'Đã gửi lại', value: 'RESUBMITTED' },
  { label: 'Đang xử lý', value: 'IN_REVIEW' },
  {
    label: getDossierStatusMeta(DossierStatus.NEED_CHANGES).label,
    value: DossierStatus.NEED_CHANGES,
  },
  { label: 'Đang sửa', value: 'EDITING' },
  { label: 'Đã duyệt', value: 'APPROVED' },
  { label: 'Thành công', value: 'COMPLETED' },
  { label: 'Đã khóa', value: 'LOCKED' },
  { label: 'Đã hủy', value: 'CANCELLED' },
];

export interface DossierFilterToolbarProps {
  isOperator: boolean;
  search: string;
  departureDates?: [string, string];
  status?: string;
  salesUserId?: string;
  salesUserName?: string;
  onSearchChange: (value: string) => void;
  onDepartureDateChange: (value?: [string, string]) => void;
  onStatusChange: (value: string | undefined) => void;
  onReset: () => void;
  onClearSalesFilter: () => void;
}

export const DossierFilterToolbar: React.FC<DossierFilterToolbarProps> = ({
  isOperator,
  search,
  departureDates,
  status,
  salesUserId,
  salesUserName,
  onSearchChange,
  onDepartureDateChange,
  onStatusChange,
  onReset,
  onClearSalesFilter,
}) => {
  return (
    <>
      <Card
        className={isOperator ? 'op-card op-filter-card' : 'skylux-card'}
        suppressHydrationWarning
      >
        <div
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(240px,1.5fr)_minmax(230px,260px)_170px_auto]"
          suppressHydrationWarning
        >
          <Input
            aria-label="Tìm kiếm hồ sơ"
            placeholder="Tìm kiếm hồ sơ, khách hàng, chương trình..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            allowClear
            className="w-full"
          />
          <DatePicker.RangePicker
            aria-label="Khoảng ngày đi"
            className="w-full"
            value={
              departureDates
                ? [dayjs(departureDates[0]), dayjs(departureDates[1])]
                : null
            }
            format="DD/MM/YYYY"
            placeholder={['Từ ngày đi', 'Đến ngày đi']}
            onChange={(dates) =>
              onDepartureDateChange(
                dates?.[0] && dates[1]
                  ? [dates[0].format('YYYY-MM-DD'), dates[1].format('YYYY-MM-DD')]
                  : undefined,
              )
            }
          />
          <Select
            aria-label="Lọc theo trạng thái hồ sơ"
            className="w-full"
            placeholder="Trạng thái"
            value={status}
            onChange={(value) => onStatusChange(value || undefined)}
            options={statusOptions}
          />
          <Button
            icon={<ReloadOutlined />}
            onClick={onReset}
            className="w-full sm:w-auto sm:justify-self-end xl:justify-self-auto"
          >
            Đặt lại
          </Button>
        </div>
      </Card>

      {salesUserId && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-emerald-50/90 border border-emerald-200 rounded-xl text-emerald-900 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium">
            <CheckCircleOutlined className="text-emerald-600 text-base" />
            <span>
              Đang hiển thị hồ sơ của nhân sự Sales:{' '}
              <strong className="text-emerald-800 underline">
                {salesUserName || 'Nhân sự đã chọn'}
              </strong>
            </span>
          </div>
          <Button
            size="small"
            type="primary"
            ghost
            danger
            onClick={onClearSalesFilter}
          >
            Xóa bộ lọc Sales ✕
          </Button>
        </div>
      )}
    </>
  );
};
