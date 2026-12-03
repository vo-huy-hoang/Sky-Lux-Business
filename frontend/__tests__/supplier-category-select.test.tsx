import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import {
  SupplierCategorySelect,
  SupplierOptionItem,
} from '@/components/suppliers/SupplierCategorySelect';

beforeAll(() => {
  if (typeof global.MessageChannel === 'undefined') {
    class MockMessagePort {
      onmessage: ((event: any) => void) | null = null;
      close() {}
    }
    class MockMessageChannel {
      port1 = new MockMessagePort();
      port2 = new MockMessagePort();
      constructor() {
        (this.port1 as any).postMessage = (data: any) => {
          setTimeout(() => {
            if (this.port2.onmessage) {
              this.port2.onmessage({ data });
            }
          }, 0);
        };
        (this.port2 as any).postMessage = (data: any) => {
          setTimeout(() => {
            if (this.port1.onmessage) {
              this.port1.onmessage({ data });
            }
          }, 0);
        };
      }
    }
    global.MessageChannel = MockMessageChannel as any;
  }

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: jest.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    })),
  });

  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('SupplierCategorySelect (Deep Module)', () => {
  const defaultOptions: SupplierOptionItem[] = [
    {
      id: 'sup-xe-1',
      value: 'sup-xe-1',
      label: 'Nhà Xe Phương Trang',
      code: 'XE-01',
      supplierTypeName: 'Dịch vụ xe',
    },
    {
      id: 'sup-ks-1',
      value: 'sup-ks-1',
      label: 'Khách sạn Mường Thanh',
      code: 'KS-01',
      supplierTypeName: 'Khách sạn',
    },
  ];

  it('debounces remote search and ignores out-of-order stale responses (race-condition guard)', async () => {
    const firstRequest = createDeferred<SupplierOptionItem[]>();
    const secondRequest = createDeferred<SupplierOptionItem[]>();

    const onSearchSuppliers = jest.fn((keyword: string) => {
      if (keyword === 'Ha') return firstRequest.promise;
      return secondRequest.promise;
    });

    render(
      <SupplierCategorySelect
        categoryTitle="KHÁCH SẠN"
        defaultOptions={defaultOptions}
        onSearchSuppliers={onSearchSuppliers}
        onChange={jest.fn()}
        debounceMs={50}
      />,
    );

    const combobox = screen.getByRole('combobox');
    fireEvent.mouseDown(combobox);

    // 1. Trigger first search "Ha"
    fireEvent.change(combobox, { target: { value: 'Ha' } });
    expect(onSearchSuppliers).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(onSearchSuppliers).toHaveBeenCalledWith('Ha');
    });

    // 2. While first request is still in-flight, trigger second search "Ha Long"
    fireEvent.change(combobox, { target: { value: 'Ha Long' } });

    await waitFor(() => {
      expect(onSearchSuppliers).toHaveBeenCalledWith('Ha Long');
    });

    // 3. Resolve second (newer) request FIRST
    await act(async () => {
      secondRequest.resolve([
        {
          id: 'remote-new',
          value: 'remote-new',
          label: 'Khách sạn Hạ Long Bay',
          supplierTypeName: 'Khách sạn',
        },
      ]);
    });

    await waitFor(() => {
      expect(screen.getByText('Khách sạn Hạ Long Bay')).toBeInTheDocument();
    });

    // 4. Resolve first (stale) request LATE — must be discarded!
    await act(async () => {
      firstRequest.resolve([
        {
          id: 'remote-stale',
          value: 'remote-stale',
          label: 'Nhà xe Hà Nội Cũ',
          supplierTypeName: 'Dịch vụ xe',
        },
      ]);
    });

    expect(screen.getByText('Khách sạn Hạ Long Bay')).toBeInTheDocument();
    expect(screen.queryByText('Nhà xe Hà Nội Cũ')).not.toBeInTheDocument();
  });

  it('discards in-flight remote search result when search input is cleared before resolution', async () => {
    const inFlightRequest = createDeferred<SupplierOptionItem[]>();
    const onSearchSuppliers = jest.fn().mockReturnValue(inFlightRequest.promise);

    render(
      <SupplierCategorySelect
        categoryTitle="XE VẬN CHUYỂN"
        defaultOptions={defaultOptions}
        onSearchSuppliers={onSearchSuppliers}
        onChange={jest.fn()}
        debounceMs={50}
      />,
    );

    const combobox = screen.getByRole('combobox');
    fireEvent.mouseDown(combobox);
    fireEvent.change(combobox, { target: { value: 'Delayed' } });

    await waitFor(() => {
      expect(onSearchSuppliers).toHaveBeenCalledWith('Delayed');
    });

    // Clear search while request is in-flight
    fireEvent.change(combobox, { target: { value: '' } });

    await waitFor(() => {
      expect(screen.getByText('Nhà Xe Phương Trang')).toBeInTheDocument();
    });

    // Late resolution must not overwrite restored default options
    await act(async () => {
      inFlightRequest.resolve([
        {
          id: 'stale-cleared',
          value: 'stale-cleared',
          label: 'Kết quả trễ sau khi xóa',
          supplierTypeName: 'Dịch vụ xe',
        },
      ]);
    });

    expect(screen.getByText('Nhà Xe Phương Trang')).toBeInTheDocument();
    expect(
      screen.queryByText('Kết quả trễ sau khi xóa'),
    ).not.toBeInTheDocument();
  });

  it('preserves selected supplier label even when option is absent from current default/remote page', async () => {
    const onSearchSuppliers = jest.fn().mockResolvedValue([
      {
        id: 'other-1',
        value: 'other-1',
        label: 'Nhà hàng Bến Thành',
        supplierTypeName: 'Nhà hàng',
      },
    ]);

    render(
      <SupplierCategorySelect
        supplierId="off-page-uuid"
        supplierName="Resort Phú Quốc Ngoài Trang"
        categoryTitle="KHÁCH SẠN"
        defaultOptions={defaultOptions}
        onSearchSuppliers={onSearchSuppliers}
        onChange={jest.fn()}
        debounceMs={50}
      />,
    );

    // Selected label renders immediately even though not in defaultOptions
    expect(screen.getByText('Resort Phú Quốc Ngoài Trang')).toBeInTheDocument();

    const combobox = screen.getByRole('combobox');
    fireEvent.mouseDown(combobox);
    fireEvent.change(combobox, { target: { value: 'Bến Thành' } });

    await waitFor(() => {
      expect(screen.getByText('Nhà hàng Bến Thành')).toBeInTheDocument();
    });

    // Selected label remains preserved after remote search replaces options
    expect(
      screen.getAllByText('Resort Phú Quốc Ngoài Trang').length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('groups matching category options first and emits clean selection objects via onChange', () => {
    const handleChange = jest.fn();

    render(
      <SupplierCategorySelect
        categoryTitle="XE VẬN CHUYỂN"
        defaultOptions={defaultOptions}
        onChange={handleChange}
      />,
    );

    const combobox = screen.getByRole('combobox');
    fireEvent.mouseDown(combobox);

    expect(
      screen.getByText('Đúng loại dịch vụ: Dịch vụ xe (1)'),
    ).toBeInTheDocument();
    expect(screen.getByText('Các nhà cung cấp khác (1)')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Khách sạn Mường Thanh'));

    expect(handleChange).toHaveBeenCalledWith({
      supplierId: 'sup-ks-1',
      supplierName: 'Khách sạn Mường Thanh',
    });
  });
});
