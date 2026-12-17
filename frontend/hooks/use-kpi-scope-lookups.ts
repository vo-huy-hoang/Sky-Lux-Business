import { useMemo } from 'react';
import { KpiResultData } from '@/types/kpi';
import {
  useBusinessLines,
  useMarketTypes,
  useSupplierTypes,
} from '@/hooks/use-master-data';

export function useKpiScopeLookups(items: KpiResultData[]) {
  const { needBiz, needMkt, needSup } = useMemo(() => {
    let biz = false;
    let mkt = false;
    let sup = false;
    for (const item of items) {
      const filters = item.target.scopeFilters ?? item.target.metricMeta?.scopeFilters;
      if (filters?.businessLineIds?.length) biz = true;
      if (filters?.marketTypeIds?.length) mkt = true;
      if (filters?.supplierTypeIds?.length) sup = true;
    }
    return { needBiz: biz, needMkt: mkt, needSup: sup };
  }, [items]);

  const { data: bizResp } = useBusinessLines({ pageSize: 100 }, { enabled: needBiz });
  const { data: mktResp } = useMarketTypes({ pageSize: 100 }, { enabled: needMkt });
  const { data: supResp } = useSupplierTypes({ pageSize: 100 }, { enabled: needSup });

  return useMemo(
    () => ({
      businessLines: bizResp?.data,
      marketTypes: mktResp?.data,
      supplierTypes: supResp?.data,
    }),
    [bizResp?.data, mktResp?.data, supResp?.data],
  );
}
