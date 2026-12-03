import { CustomerType } from '../../common/enums';

export const CORPORATE_CUSTOMER_TYPES: readonly CustomerType[] = [
  CustomerType.COMPANY,
  CustomerType.ORGANIZATION,
];

export const CUSTOMER_TYPE_GROUPS = ['CORPORATE', 'INDIVIDUAL'] as const;

export type CustomerTypeGroup = (typeof CUSTOMER_TYPE_GROUPS)[number];

export function resolveCustomerTypesForGroup(
  group: CustomerTypeGroup,
): CustomerType[] {
  return group === 'CORPORATE'
    ? [...CORPORATE_CUSTOMER_TYPES]
    : [CustomerType.INDIVIDUAL];
}
