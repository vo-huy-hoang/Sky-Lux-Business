import { renderHook, waitFor } from '@testing-library/react';
import { masterDataService } from '@/services/master-data.service';
import {
  useBusinessLines,
  useMarketTypes,
  usePassengerTypes,
  useServiceCategories,
  useSupplierTypes,
  useUnits,
} from '@/hooks/use-master-data';
import {
  createHookWrapper,
  FakeHttpTransport,
  installFakeHttpTransport,
} from './test-utils';

describe('MasterDataService & Hooks (HttpTransport Seam Integration)', () => {
  let transport: FakeHttpTransport;
  let restoreTransport: () => void;

  const sampleItem = {
    id: 'mock-id-1',
    code: 'CODE_1',
    name: 'Name 1',
    status: 'ACTIVE',
    createdAt: '2026-08-24T00:00:00.000Z',
    updatedAt: '2026-08-24T00:00:00.000Z',
  };

  beforeEach(() => {
    const installed = installFakeHttpTransport();
    transport = installed.transport;
    restoreTransport = installed.restore;
  });

  afterEach(() => {
    restoreTransport();
  });

  it('normalizes raw arrays and legacy { items, total } responses across all 6 master-data endpoints', async () => {
    transport
      .on('GET', '/master-data/business-lines', () => ({
        items: [sampleItem],
        total: 1,
      }))
      .on('GET', '/master-data/market-types', () => [sampleItem])
      .on('GET', '/master-data/service-categories', () => [sampleItem])
      .on('GET', '/master-data/passenger-types', () => [sampleItem])
      .on('GET', '/master-data/supplier-types', () => [sampleItem])
      .on('GET', '/master-data/units', () => [sampleItem]);

    const controller = new AbortController();
    const bl = await masterDataService.getBusinessLines(
      { page: 1, pageSize: 20, status: 'ACTIVE', search: 'INBOUND' },
      { signal: controller.signal },
    );
    expect(bl).toEqual({
      data: [sampleItem],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });
    expect(transport.get).toHaveBeenCalledWith('/master-data/business-lines', {
      params: { page: 1, pageSize: 20, status: 'ACTIVE', search: 'INBOUND' },
      signal: controller.signal,
    });

    const allOthers = await Promise.all([
      masterDataService.getMarketTypes(),
      masterDataService.getServiceCategories(),
      masterDataService.getPassengerTypes(),
      masterDataService.getSupplierTypes(),
      masterDataService.getUnits(),
    ]);

    for (const res of allOthers) {
      expect(res.data).toEqual([sampleItem]);
      expect(res.meta.total).toBe(1);
    }
  });

  it('integrates all 6 master-data TanStack Query hooks with TestProviders', async () => {
    const { Wrapper } = createHookWrapper({ transport });
    transport.on('GET', /^\/master-data\//, () => ({
      data: [sampleItem],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    }));

    const hookCalls = [
      () => useBusinessLines({ page: 1 }),
      () => useMarketTypes(),
      () => useServiceCategories(),
      () => usePassengerTypes(),
      () => useSupplierTypes(),
      () => useUnits(),
    ];

    for (const useMasterHook of hookCalls) {
      const { result } = renderHook(useMasterHook, { wrapper: Wrapper });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(result.current.data?.data).toEqual([sampleItem]);
    }
  });
});
