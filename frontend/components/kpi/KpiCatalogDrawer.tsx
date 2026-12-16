'use client';

import React, { useMemo, useState } from 'react';
import { App, Button, Drawer, Empty, Input, Skeleton, Switch, Tag, Typography } from 'antd';
import { EditOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { useKpiMetrics, useUpdateKpiMetric } from '@/hooks/use-kpis';
import { KpiMetricDefinition } from '@/types/kpi';
import {
  getKpiCalculationModeMeta,
  getKpiCategoryLabel,
} from '@/lib/kpi-display';
import KpiMetricFormModal from './KpiMetricFormModal';

const { Text } = Typography;

export interface KpiCatalogDrawerProps {
  open: boolean;
  onClose: () => void;
}

export default function KpiCatalogDrawer({ open, onClose }: KpiCatalogDrawerProps) {
  const { message } = App.useApp();
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingMetric, setEditingMetric] = useState<KpiMetricDefinition | null>(null);
  const { data: metricsResp, isLoading } = useKpiMetrics(true, open);
  const updateMetric = useUpdateKpiMetric();

  const metrics = useMemo(() => {
    const raw = metricsResp?.data || [];
    const term = search.trim().toLowerCase();
    if (!term) return raw;
    return raw.filter(
      (item) =>
        item.name.toLowerCase().includes(term) ||
        item.code.toLowerCase().includes(term) ||
        item.unitLabel.toLowerCase().includes(term),
    );
  }, [metricsResp?.data, search]);

  const handleToggleActive = async (metric: KpiMetricDefinition, checked: boolean) => {
    try {
      await updateMetric.mutateAsync({
        id: metric.id,
        data: { isActive: checked },
      });
      message.success(
        checked
          ? `Đã bật hiển thị loại KPI "${metric.name}"`
          : `Đã ẩn loại KPI "${metric.name}" khỏi danh sách giao mới`,
      );
    } catch (error: any) {
      message.error(error?.message || 'Không thể cập nhật trạng thái loại KPI');
    }
  };

  return (
    <>
      <Drawer
        title="Quản lý danh mục loại KPI"
        open={open}
        onClose={onClose}
        size="large"
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setEditingMetric(null);
              setFormOpen(true);
            }}
          >
            Thêm loại KPI
          </Button>
        }
      >
        <div className="mb-4 space-y-2">
          <Text type="secondary" className="block text-xs">
            Tùy chỉnh tên gọi theo ngôn ngữ công ty, thêm chỉ số mới hoặc tắt các loại chưa dùng (các kỳ cũ vẫn được bảo toàn).
          </Text>
          <Input
            allowClear
            prefix={<SearchOutlined className="text-[14px] text-[var(--color-text-soft)]" />}
            placeholder="Tìm theo tên, mã hoặc đơn vị KPI..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {isLoading ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : metrics.length === 0 ? (
          <Empty description="Chưa có loại KPI phù hợp" />
        ) : (
          <div className="divide-y divide-[var(--color-divider)] border-y border-[var(--color-divider)]">
            {metrics.map((metric) => {
              const modeMeta = getKpiCalculationModeMeta(metric.calculationMode);
              return (
                <div
                  key={metric.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--color-text)]">
                        {metric.name}
                      </span>
                      <Tag className="skylux-status-neutral m-0 font-mono text-xs">
                        {metric.code}
                      </Tag>
                      <Tag className="skylux-status-neutral m-0 text-xs">
                        Đơn vị: {metric.unitLabel}
                      </Tag>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-muted)]">
                      <span>{getKpiCategoryLabel(metric.category)}</span>
                      <Tag className={`${modeMeta.className} m-0 text-xs`}>
                        {modeMeta.label}
                      </Tag>
                      {!metric.isActive && (
                        <Tag className="skylux-status-warning m-0 text-xs">Đang ẩn</Tag>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="small"
                      type="text"
                      icon={<EditOutlined />}
                      onClick={() => {
                        setEditingMetric(metric);
                        setFormOpen(true);
                      }}
                    >
                      Sửa
                    </Button>
                    <Switch
                      size="small"
                      checked={metric.isActive}
                      aria-label={`Trạng thái ${metric.name}`}
                      onChange={(checked) => handleToggleActive(metric, checked)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Drawer>

      <KpiMetricFormModal
        open={formOpen}
        editingMetric={editingMetric}
        onCancel={() => {
          setFormOpen(false);
          setEditingMetric(null);
        }}
      />
    </>
  );
}
