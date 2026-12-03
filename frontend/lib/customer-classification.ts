export const CUSTOMER_TYPES = [
  'INDIVIDUAL',
  'COMPANY',
  'ORGANIZATION',
] as const;

export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const CUSTOMER_TYPE_GROUPS = ['CORPORATE', 'INDIVIDUAL'] as const;

export type CustomerTypeGroup = (typeof CUSTOMER_TYPE_GROUPS)[number];

export const CORPORATE_CUSTOMER_TYPES: readonly CustomerType[] = [
  'COMPANY',
  'ORGANIZATION',
];

const CORPORATE_CUSTOMER_TYPE_SET = new Set<string>(CORPORATE_CUSTOMER_TYPES);

export const CUSTOMER_TYPE_FILTER_OPTIONS: ReadonlyArray<{
  label: string;
  value: CustomerTypeGroup;
}> = [
  { label: 'Cá nhân', value: 'INDIVIDUAL' },
  { label: 'Doanh nghiệp', value: 'CORPORATE' },
];

/**
 * Returns true when a customer type belongs to the corporate group (COMPANY or ORGANIZATION).
 */
export function isCorporateCustomerType(type?: string | null): boolean {
  if (typeof type !== 'string') return false;
  return CORPORATE_CUSTOMER_TYPE_SET.has(type.trim().toUpperCase());
}

/**
 * Maps canonical customer types to their Vietnamese display label.
 */
export function getCustomerTypeLabel(type?: string | null): string {
  return isCorporateCustomerType(type) ? 'Doanh nghiệp' : 'Cá nhân';
}

/**
 * Maps canonical customer types to their Sky-Lux semantic tag class name.
 */
export function getCustomerTypeTagClassName(type?: string | null): string {
  return isCorporateCustomerType(type)
    ? 'skylux-status-info'
    : 'skylux-status-valid';
}
