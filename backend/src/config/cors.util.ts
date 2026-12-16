export const DEFAULT_DEV_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
] as const;

export function normalizeOrigin(raw?: string | string[]): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'null') {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.origin === 'null'
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves configured CORS/CSRF origins. Fails closed (empty allowlist) in
 * production when `CORS_ORIGINS` is omitted or blank, while preserving local
 * dev origins outside production.
 */
export function resolveAllowedOrigins(
  rawOrigins?: string | null,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): string[] {
  const configured = String(rawOrigins ?? '').trim();
  if (!configured) {
    return nodeEnv === 'production' ? [] : [...DEFAULT_DEV_ALLOWED_ORIGINS];
  }

  const origins = new Set<string>();
  for (const entry of configured.split(',')) {
    const normalized = normalizeOrigin(entry);
    if (normalized) {
      origins.add(normalized);
    }
  }
  return Array.from(origins);
}
