'use client';

import React from 'react';
import { Card, Col, Row, Skeleton, Typography } from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  FolderOpenOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import type { DossierListSummary } from './useDossiersListController';

const { Text } = Typography;

export interface DossierListKpiBarProps {
  summary: DossierListSummary;
  isLoading: boolean;
  isOperator: boolean;
}

export const DossierListKpiBar: React.FC<DossierListKpiBarProps> = ({
  summary,
  isLoading,
  isOperator,
}) => {
  const cardClass = isOperator ? 'op-card op-kpi-card' : 'skylux-card skylux-kpi';

  const kpis = [
    {
      key: 'total',
      label: 'Tổng hồ sơ',
      value: summary.total,
      icon: <FolderOpenOutlined />,
      bubbleClass: 'bg-(--color-primary-soft) text-(--color-primary-600)',
    },
    {
      key: 'waiting',
      label: 'Chờ xử lý',
      value: summary.waiting,
      icon: <ClockCircleOutlined />,
      bubbleClass: 'bg-(--color-gold-soft) text-(--color-gold)',
    },
    {
      key: 'needsChanges',
      label: 'Cần bổ sung',
      value: summary.needsChanges,
      icon: <WarningOutlined />,
      bubbleClass: 'bg-(--color-warning-soft) text-(--color-warning)',
    },
    {
      key: 'approved',
      label: 'Đã duyệt',
      value: summary.approved,
      icon: <CheckCircleOutlined />,
      bubbleClass: 'bg-(--color-primary-soft) text-(--color-primary-600)',
    },
  ];

  return (
    <Row gutter={[16, 16]} className={isOperator ? 'op-kpi-row' : undefined}>
      {kpis.map((item) => (
        <Col key={item.key} xs={24} sm={12} xl={6}>
          <Card className={cardClass}>
            <div className="flex items-center gap-4 sm:gap-5 min-w-0">
              <span className={`skylux-icon-bubble ${item.bubbleClass}`}>
                {item.icon}
              </span>
              <div className="min-w-0 overflow-hidden">
                <Text
                  title={item.label}
                  className="block truncate text-sm text-slate-500"
                >
                  {item.label}
                </Text>
                <div className="mt-1 text-2xl sm:text-[30px] font-bold tabular-nums text-(--color-primary-900)">
                  {isLoading ? (
                    <Skeleton.Input
                      active
                      size="small"
                      style={{ width: 72, minWidth: 0 }}
                    />
                  ) : (
                    item.value
                  )}
                </div>
              </div>
            </div>
          </Card>
        </Col>
      ))}
    </Row>
  );
};
