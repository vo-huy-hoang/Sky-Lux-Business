import { normalizeCustomerName } from './customer-contact-policy';

// Older imports can leave the customer code in the display name. Only that
// placeholder is safe to replace automatically when the code is reused.
export function matchCustomerCodeName(
  customer: { code: string; displayName?: string | null },
  importedName?: string | null,
): 'MATCH' | 'PLACEHOLDER' | 'CONFLICT' {
  const name = normalizeCustomerName(importedName);
  const stored = normalizeCustomerName(customer.displayName);
  const code = normalizeCustomerName(customer.code);
  if (!name || stored === name) return 'MATCH';
  if (code && (!stored || stored === code || stored === `khach hang ${code}`)) {
    return 'PLACEHOLDER';
  }
  return 'CONFLICT';
}
