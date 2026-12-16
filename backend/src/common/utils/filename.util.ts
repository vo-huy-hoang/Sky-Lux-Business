import * as path from 'path';

/**
 * Fixes character encoding issues for filenames uploaded via multipart/form-data (Multer).
 * Multer often parses UTF-8 filenames as ISO-8859-1 (latin1).
 * Additionally, macOS sends decomposed Unicode (NFD).
 * This utility converts latin1 back to UTF-8 when needed and normalizes to NFC.
 */
export function sanitizeFileName(name: string): string {
  if (!name) return '';
  try {
    const decoded = Buffer.from(name, 'latin1').toString('utf8');
    if (Buffer.from(decoded, 'utf8').toString('latin1') === name) {
      return decoded.normalize('NFC');
    }
  } catch {}
  return name.normalize('NFC');
}

/**
 * Normalizes and strips path separators, ASCII control chars (\x00-\x1f, \x7f
 * including \r and \n), quotes ("), and semicolons (;) from a filename leaf.
 */
export function sanitizeLeafFilename(
  rawName?: string | null,
  unsafeReplacement = '_',
): string {
  const decoded = sanitizeFileName(String(rawName ?? ''));
  return path.posix
    .basename(decoded.replace(/\\/g, '/'))
    .replace(/[\x00-\x1f\x7f";]/g, unsafeReplacement)
    .trim();
}

/**
 * Sanitizes a filename for HTTP Content-Disposition download headers:
 * - Resolves basename across POSIX and Windows separators
 * - Strips ASCII control characters (\x00-\x1f, \x7f including \r and \n), quotes ("), and semicolons (;)
 * - Falls back cleanly when no meaningful characters remain
 */
export function sanitizeContentDispositionFilename(
  rawName?: string | null,
  fallback = 'file',
): string {
  const normalized = sanitizeLeafFilename(rawName);
  if (
    !normalized ||
    normalized === '.' ||
    normalized === '..' ||
    normalized.replace(/_/g, '').length === 0
  ) {
    return fallback;
  }
  return normalized;
}
