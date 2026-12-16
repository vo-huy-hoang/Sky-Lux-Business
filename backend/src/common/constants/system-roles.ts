export const RESERVED_SYSTEM_ROLE_CODES = [
  'SUPER_ADMIN',
  'CEO_ADMIN',
] as const;

export const PROTECTED_BASELINE_ROLE_CODES = [
  'SALES',
  'OPERATOR',
  'ACCOUNTANT',
] as const;

const RESERVED_SYSTEM_SET = new Set<string>(RESERVED_SYSTEM_ROLE_CODES);
const PROTECTED_BASELINE_SET = new Set<string>(PROTECTED_BASELINE_ROLE_CODES);

export function normalizeRoleCode(code?: string | null): string {
  return String(code ?? '').trim().toUpperCase();
}

export function isReservedSystemRoleCode(code?: string | null): boolean {
  return RESERVED_SYSTEM_SET.has(normalizeRoleCode(code));
}

export function isProtectedBaselineRoleCode(code?: string | null): boolean {
  return PROTECTED_BASELINE_SET.has(normalizeRoleCode(code));
}

export function isAuthenticSystemRole(
  role: { code?: string | null; isSystem?: boolean } | null | undefined,
  expectedCode: string,
): boolean {
  return Boolean(
    role &&
      role.isSystem === true &&
      normalizeRoleCode(role.code) === normalizeRoleCode(expectedCode),
  );
}

export function hasAuthenticSuperAdmin(
  user?: { roles?: string[] | null; isSystem?: boolean } | null,
): boolean {
  return Boolean(
    user &&
      Array.isArray(user.roles) &&
      user.roles.includes('SUPER_ADMIN') &&
      user.isSystem === true,
  );
}

export function hasConfiguredTenantAdmin(
  user: { roles?: string[] | null } | null | undefined,
  adminRoles: readonly string[],
): boolean {
  return Boolean(
    user &&
      Array.isArray(user.roles) &&
      user.roles.some(
        (role) => role !== 'SUPER_ADMIN' && adminRoles.includes(role),
      ),
  );
}
