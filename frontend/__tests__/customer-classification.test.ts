import { resolveCustomerDirectorySummary } from '@/app/(main)/customers/directory-state';
import {
  CORPORATE_CUSTOMER_TYPES,
  CUSTOMER_TYPE_FILTER_OPTIONS,
  getCustomerTypeLabel,
  getCustomerTypeTagClassName,
  isCorporateCustomerType,
} from '@/lib/customer-classification';
import { queryKeys } from '@/lib/query-keys';
import { customersService } from '@/services/customers.service';
import { http } from '@/lib/http-transport';
import type { CustomerItem } from '@/types/customer';

describe('CustomerClassification canonical contract', () => {
  it('defines canonical corporate customer types without BUSINESS', () => {
    expect(CORPORATE_CUSTOMER_TYPES).toEqual(['COMPANY', 'ORGANIZATION']);
    expect(CORPORATE_CUSTOMER_TYPES).not.toContain('BUSINESS');
  });

  it('identifies COMPANY and ORGANIZATION as corporate customer types and rejects INDIVIDUAL or BUSINESS', () => {
    expect(isCorporateCustomerType('COMPANY')).toBe(true);
    expect(isCorporateCustomerType('ORGANIZATION')).toBe(true);
    expect(isCorporateCustomerType('INDIVIDUAL')).toBe(false);
    expect(isCorporateCustomerType('BUSINESS')).toBe(false);
    expect(isCorporateCustomerType(null)).toBe(false);
    expect(isCorporateCustomerType(undefined)).toBe(false);
    expect(isCorporateCustomerType('')).toBe(false);
  });

  it('maps COMPANY and ORGANIZATION to Doanh nghiệp and INDIVIDUAL to Cá nhân', () => {
    expect(getCustomerTypeLabel('COMPANY')).toBe('Doanh nghiệp');
    expect(getCustomerTypeLabel('ORGANIZATION')).toBe('Doanh nghiệp');
    expect(getCustomerTypeLabel('INDIVIDUAL')).toBe('Cá nhân');
  });

  it('maps corporate vs individual to canonical SkyLux tag classes', () => {
    expect(getCustomerTypeTagClassName('COMPANY')).toBe('skylux-status-info');
    expect(getCustomerTypeTagClassName('ORGANIZATION')).toBe('skylux-status-info');
    expect(getCustomerTypeTagClassName('INDIVIDUAL')).toBe('skylux-status-valid');
  });

  it('exposes the 2-option filter contract mapped to INDIVIDUAL and CORPORATE groups', () => {
    expect(CUSTOMER_TYPE_FILTER_OPTIONS).toEqual([
      { label: 'Cá nhân', value: 'INDIVIDUAL' },
      { label: 'Doanh nghiệp', value: 'CORPORATE' },
    ]);
  });

  it('preserves customerTypeGroup in queryKeys.customers.list and customersService.getCustomers', async () => {
    const key = queryKeys.customers.list({
      page: 1,
      limit: 10,
      customerTypeGroup: 'CORPORATE',
    });
    expect(key).toEqual([
      'customers',
      'list',
      { page: 1, limit: 10, customerTypeGroup: 'CORPORATE' },
    ]);

    const spy = jest
      .spyOn(http, 'getPaginated')
      .mockResolvedValueOnce({
        data: [],
        meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 },
      });

    await customersService.getCustomers({
      page: 1,
      limit: 10,
      customerTypeGroup: 'CORPORATE',
    });

    expect(spy).toHaveBeenCalledWith('/customers', {
      params: { page: 1, limit: 10, customerTypeGroup: 'CORPORATE' },
      signal: undefined,
    });
    spy.mockRestore();
  });

  it('counts both COMPANY and ORGANIZATION under business in directory fallback summary', () => {
    const baseItem: Omit<CustomerItem, 'id' | 'code' | 'customerType' | 'displayName'> = {
      organizationId: 'org-1',
      status: 'ACTIVE',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };

    const summary = resolveCustomerDirectorySummary({
      isError: false,
      summaryData: {
        data: [
          { ...baseItem, id: '1', code: 'KH-1', customerType: 'COMPANY', displayName: 'Công ty A' },
          { ...baseItem, id: '2', code: 'KH-2', customerType: 'ORGANIZATION', displayName: 'Tổ chức B' },
          { ...baseItem, id: '3', code: 'KH-3', customerType: 'INDIVIDUAL', displayName: 'Cá nhân C' },
        ],
        meta: { page: 1, pageSize: 100, total: 3, totalPages: 1 },
      },
    });

    expect(summary).toEqual({
      total: 3,
      active: 3,
      business: 2,
      individual: 1,
    });
  });
});
