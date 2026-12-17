'use client';

import React, { useState } from 'react';
import { Collapse, Col, Form, Row, Select } from 'antd';
import { KpiCrmFormula } from '@/types/kpi';
import { CUSTOMER_SEGMENT_LABELS } from '@/lib/kpi-display';
import {
  useBusinessLines,
  useMarketTypes,
  useSupplierTypes,
} from '@/hooks/use-master-data';

export interface KpiScopeFiltersFieldsProps {
  open: boolean;
  formulaKey?: string | null;
  hasInitialFilters?: boolean;
  panelLabel?: string;
}

export default function KpiScopeFiltersFields({
  open,
  formulaKey,
  hasInitialFilters = false,
  panelLabel = 'Phạm vi lọc dữ liệu CRM (tùy chọn)',
}: KpiScopeFiltersFieldsProps) {
  const [expanded, setExpanded] = useState(hasInitialFilters);
  const shouldLoad = open && (expanded || hasInitialFilters);

  const isSupplierFormula = formulaKey === KpiCrmFormula.SUPPLIER_COUNT;
  const isCustomerFormula = formulaKey === KpiCrmFormula.CUSTOMER_COUNT;

  const { data: businessLinesResp, isLoading: loadingBiz } = useBusinessLines(
    { pageSize: 100 },
    { enabled: shouldLoad && !isSupplierFormula && !isCustomerFormula },
  );
  const { data: marketTypesResp, isLoading: loadingMarket } = useMarketTypes(
    { pageSize: 100 },
    { enabled: shouldLoad && !isSupplierFormula && !isCustomerFormula },
  );
  const { data: supplierTypesResp, isLoading: loadingSupplier } = useSupplierTypes(
    { pageSize: 100 },
    { enabled: shouldLoad && isSupplierFormula },
  );

  const businessLines = businessLinesResp?.data || [];
  const marketTypes = marketTypesResp?.data || [];
  const supplierTypes = supplierTypesResp?.data || [];

  return (
    <Collapse
      ghost
      size="small"
      activeKey={expanded ? ['scope'] : []}
      onChange={(keys) => setExpanded(Array.isArray(keys) ? keys.includes('scope') : keys === 'scope')}
      className="mt-2 border-t border-[var(--color-divider)] pt-1"
      items={[
        {
          key: 'scope',
          label: <span className="text-xs font-semibold text-[var(--color-text)]">{panelLabel}</span>,
          children: (
            <div className="pt-1">
              {!isSupplierFormula && (
                <Form.Item
                  name={['scopeFilters', 'customerTypes']}
                  label="Phân khúc khách hàng"
                  className="mb-2"
                >
                  <Select
                    mode="multiple"
                    allowClear
                    placeholder="Tất cả phân khúc khách hàng"
                    options={Object.entries(CUSTOMER_SEGMENT_LABELS).map(([value, label]) => ({
                      value,
                      label,
                    }))}
                  />
                </Form.Item>
              )}

              {!isSupplierFormula && !isCustomerFormula && (
                <Row gutter={12}>
                  <Col span={12}>
                    <Form.Item
                      name={['scopeFilters', 'businessLineIds']}
                      label="Mảng kinh doanh"
                      className="mb-2"
                    >
                      <Select
                        mode="multiple"
                        allowClear
                        loading={loadingBiz}
                        placeholder="Tất cả mảng KD"
                        optionFilterProp="label"
                        options={businessLines.map((item) => ({
                          value: item.id,
                          label: item.name,
                        }))}
                      />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      name={['scopeFilters', 'marketTypeIds']}
                      label="Thị trường"
                      className="mb-2"
                    >
                      <Select
                        mode="multiple"
                        allowClear
                        loading={loadingMarket}
                        placeholder="Tất cả thị trường"
                        optionFilterProp="label"
                        options={marketTypes.map((item) => ({
                          value: item.id,
                          label: item.name,
                        }))}
                      />
                    </Form.Item>
                  </Col>
                </Row>
              )}

              {isSupplierFormula && (
                <Form.Item
                  name={['scopeFilters', 'supplierTypeIds']}
                  label="Loại nhà cung cấp / Đối tác"
                  className="mb-1"
                >
                  <Select
                    mode="multiple"
                    allowClear
                    loading={loadingSupplier}
                    placeholder="Tất cả loại đối tác"
                    optionFilterProp="label"
                    options={supplierTypes.map((item) => ({
                      value: item.id,
                      label: item.name,
                    }))}
                  />
                </Form.Item>
              )}
            </div>
          ),
        },
      ]}
    />
  );
}
