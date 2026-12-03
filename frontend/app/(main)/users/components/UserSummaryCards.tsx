'use client';

import React from 'react';
import { Card, Row, Col, Typography } from 'antd';
import { TeamOutlined } from '@ant-design/icons';

const { Text } = Typography;

export interface UserSummaryCardsProps {
  totalUsers: number;
  activeUsers: number;
  salesUsers: number;
  operatorUsers: number;
  ceoAdminUsers: number;
  lockedUsers: number;
  isLoading?: boolean;
  isSuperAdmin?: boolean;
}

export default function UserSummaryCards({
  totalUsers,
  activeUsers,
  salesUsers,
  operatorUsers,
  ceoAdminUsers,
  lockedUsers,
  isLoading = false,
  isSuperAdmin = false,
}: UserSummaryCardsProps) {
  const metrics = isSuperAdmin ? [
    {
      label: 'CEO doanh nghiệp',
      value: totalUsers,
      tone: 'bg-[var(--color-purple-soft)] text-[var(--color-purple)]',
    },
    {
      label: 'Đang hoạt động',
      value: activeUsers,
      tone: 'bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]',
    },
    {
      label: 'Tài khoản tạm khóa',
      value: lockedUsers,
      tone: 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]',
    },
  ] : [
    {
      label: 'Tổng người dùng',
      value: totalUsers,
      tone: 'bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]',
    },
    {
      label: 'Đang hoạt động',
      value: activeUsers,
      tone: 'bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]',
    },
    {
      label: 'Sales',
      value: salesUsers,
      tone: 'bg-[var(--color-info-soft)] text-[var(--color-info)]',
    },
    {
      label: 'Điều hành',
      value: operatorUsers,
      tone: 'bg-[var(--color-gold-soft)] text-[var(--color-gold-strong)]',
    },
    {
      label: 'CEO/Admin',
      value: ceoAdminUsers,
      tone: 'bg-[var(--color-purple-soft)] text-[var(--color-purple)]',
    },
    {
      label: 'Tài khoản tạm khóa',
      value: lockedUsers,
      tone: 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]',
    },
  ];

  return (
    <Row gutter={[12, 12]}>
      {metrics.map((metric) => (
        <Col xs={24} sm={12} lg={8} xl={4} key={metric.label}>
          <Card className="ceo-card ceo-metric-card h-full">
            <div className="flex items-center gap-3">
              <span className={`ceo-metric-icon ${metric.tone}`}>
                <TeamOutlined />
              </span>
              <div>
                <Text className="text-xs text-[var(--color-text-muted)]">
                  {metric.label}
                </Text>
                <div className="text-[25px] font-bold">
                  {isLoading ? '-' : metric.value}
                </div>
              </div>
            </div>
          </Card>
        </Col>
      ))}
    </Row>
  );
}
