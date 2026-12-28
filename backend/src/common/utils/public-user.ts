const PUBLIC_USER_ALLOWED_KEYS = [
  'id',
  'organizationId',
  'departmentId',
  'employeeCode',
  'fullName',
  'email',
  'avatarUrl',
  'status',
  'department',
  'roles',
] as const;

function projectPublicRef(ref: unknown): unknown {
  if (!ref || typeof ref !== 'object') return ref;
  const source = ref as Record<string, unknown>;
  const projected: Record<string, unknown> = {};
  if (source.id !== undefined) projected.id = source.id;
  if (source.code !== undefined) projected.code = source.code;
  if (source.name !== undefined) projected.name = source.name;
  return projected;
}

/**
 * User entities are frequently loaded through relations. Keep credentials and
 * internal security/account metadata (authVersion, mustChangePassword,
 * twoFactorEnabled, notificationPreferences, lastLoginAt, phone, nested
 * department/role internals, etc.) out of every API response that reuses those
 * relations by projecting an explicit public allowlist.
 */
export function toPublicUser<T extends Record<string, any>>(
  user: T | null | undefined,
): T | null | undefined {
  if (!user) return user;

  const source = user as Record<string, any>;
  const publicUser: Record<string, any> = {};

  for (const key of PUBLIC_USER_ALLOWED_KEYS) {
    if (source[key] !== undefined) {
      if (key === 'roles' && Array.isArray(source.roles)) {
        publicUser.roles = source.roles.map((role: unknown) =>
          projectPublicRef(role),
        );
      } else if (key === 'department') {
        publicUser.department = projectPublicRef(source.department);
      } else {
        publicUser[key] = source[key];
      }
    }
  }

  return publicUser as T;
}
