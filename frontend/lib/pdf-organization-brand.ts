import { organizationsService } from '@/services/organizations.service';
import type { OrganizationBranding } from '@/types/organization';
import { useAuthStore } from '@/lib/stores/auth-store';

export interface PdfOrganizationBrand {
  logoDataUrl?: string;
  organizationName: string;
}

export interface ResolvePdfOrganizationBrandDeps {
  fetchBranding?: () => Promise<OrganizationBranding>;
  getFallbackOrganizationName?: () => string | undefined;
  loadCustomLogo?: (logoUrl: string) => Promise<string>;
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_LOGO_BASE64_CHARS = Math.ceil((MAX_LOGO_BYTES * 4) / 3) + 64;
const LOGO_FETCH_TIMEOUT_MS = 5000;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg']);
const DATA_URL_PATTERN = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/i;

function isValidImageDataUrl(value: string): boolean {
  if (value.length > MAX_LOGO_BASE64_CHARS) return false;
  const match = DATA_URL_PATTERN.exec(value);
  if (!match) return false;
  const mime = match[1].toLowerCase();
  const payload = match[2];
  if (payload.length < 16) return false;
  // Validate PNG (\x89PNG\r\n\x1a\n -> iVBORw0KGgo) or JPEG (\xFF\xD8\xFF -> /9j/) magic bytes
  if (mime === 'image/png') return payload.startsWith('iVBORw0KGgo');
  if (mime === 'image/jpeg') return payload.startsWith('/9j/');
  return false;
}

function isSafeLogoFetchUrl(url: string): boolean {
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Loads ONLY an explicit custom organization logo URL (validated PNG/JPEG data URL
 * or safe HTTPS/same-origin relative path, capped at 2 MB with 5s timeout).
 * Intentionally does NOT fall back to any static stock image.
 */
export async function loadCustomLogoDataUrl(logoUrl: string): Promise<string> {
  const trimmed = logoUrl.trim();
  if (!trimmed) {
    throw new Error('Logo tùy chỉnh trống');
  }
  if (trimmed.toLowerCase().startsWith('data:')) {
    if (!isValidImageDataUrl(trimmed)) {
      throw new Error('Dữ liệu logo PNG hoặc JPEG không hợp lệ');
    }
    return trimmed;
  }
  if (!isSafeLogoFetchUrl(trimmed)) {
    throw new Error('Đường dẫn logo tùy chỉnh không hợp lệ');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LOGO_FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(trimmed, {
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error('Không tải được logo tùy chỉnh của tổ chức');
    }
    const blob = await response.blob();
    if (!ALLOWED_MIME_TYPES.has(blob.type) || blob.size === 0 || blob.size > MAX_LOGO_BYTES) {
      throw new Error('Logo tùy chỉnh phải là ảnh PNG hoặc JPEG dưới 2 MB');
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Không đọc được logo tùy chỉnh'));
      reader.onerror = () => reject(new Error('Không đọc được logo tùy chỉnh'));
      reader.readAsDataURL(blob);
    });

    if (!isValidImageDataUrl(dataUrl)) {
      throw new Error('Nội dung tệp logo không phải ảnh PNG hoặc JPEG hợp lệ');
    }
    return dataUrl;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Resolves organization branding for PDF headers with strict precedence:
 *   1. Custom logo uploaded in System Settings (`organization.logoUrl`)
 *   2. Organization display name (`organization.name` -> session `organizationName`)
 * Never falls back to a default stock image or hardcoded tenant name.
 */
export async function resolvePdfOrganizationBrand(
  deps?: ResolvePdfOrganizationBrandDeps,
): Promise<PdfOrganizationBrand> {
  const fetchBranding = deps?.fetchBranding ?? (() => organizationsService.getBranding());
  const getFallbackName =
    deps?.getFallbackOrganizationName ??
    (() => useAuthStore.getState().user?.organizationName);
  const loadLogo = deps?.loadCustomLogo ?? loadCustomLogoDataUrl;

  let organizationName = '';
  let customLogoUrl = '';

  try {
    const branding = await fetchBranding();
    organizationName = branding?.name?.trim() || '';
    customLogoUrl = branding?.logoUrl?.trim() || '';
  } catch {
    // Degrade gracefully to authenticated session's organizationName.
  }

  if (!organizationName) {
    organizationName = getFallbackName()?.trim() || '';
  }

  if (!customLogoUrl) {
    return { organizationName };
  }

  try {
    const logoDataUrl = await loadLogo(customLogoUrl);
    return { logoDataUrl, organizationName };
  } catch {
    return { organizationName };
  }
}

/**
 * Builds the top-left pdfMake brand cell:
 * - Renders the custom organization logo image when available.
 * - Otherwise renders the organization's real name (adaptive font size for long names).
 */
export function buildPdfBrandHeaderCell(
  brand: PdfOrganizationBrand | undefined,
  options: { width: number; fit: [number, number] },
) {
  const logoDataUrl = brand?.logoDataUrl?.trim();
  if (logoDataUrl) {
    return {
      width: options.width,
      stack: [{ image: logoDataUrl, fit: options.fit }],
    };
  }

  const organizationName = brand?.organizationName?.trim() || '';
  if (organizationName) {
    return {
      text: organizationName,
      bold: true,
      fontSize: organizationName.length > 28 ? 9.5 : 11,
      color: '#075d49',
      lineHeight: 1.2,
      margin: [0, 0, 8, 0],
      width: options.width,
    };
  }

  return { text: '', width: options.width };
}

export interface RenderBrandedPdfDeps {
  resolveBrand?: () => Promise<PdfOrganizationBrand>;
  createBlob?: (docDefinition: any) => Promise<Blob>;
}

/**
 * Shared pdfMake bootstrapper for branded PDF exports (/reports and /revenue).
 * If pdfMake rejects a corrupt custom logo image, automatically retries with
 * the organization name only so PDF export never breaks due to bad logo bytes.
 */
export async function renderBrandedPdfBlob(
  buildDocDefinition: (brand: PdfOrganizationBrand) => any,
  deps?: RenderBrandedPdfDeps,
): Promise<Blob> {
  const brand = await (deps?.resolveBrand ?? resolvePdfOrganizationBrand)();

  const createBlob =
    deps?.createBlob ??
    (async (docDefinition: any) => {
      const [{ default: pdfMake }, { default: vfs }] = await Promise.all([
        import('pdfmake/build/pdfmake'),
        import('pdfmake/build/vfs_fonts'),
      ]);
      pdfMake.addVirtualFileSystem(vfs);
      return pdfMake.createPdf(docDefinition).getBlob();
    });

  try {
    return await createBlob(buildDocDefinition(brand));
  } catch (error) {
    if (!brand.logoDataUrl) throw error;
    return createBlob(
      buildDocDefinition({ organizationName: brand.organizationName }),
    );
  }
}

export const PDF_TABLE_LAYOUT = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => '#d7e4dd',
  vLineColor: () => '#d7e4dd',
  paddingLeft: () => 5,
  paddingRight: () => 5,
  paddingTop: () => 4.5,
  paddingBottom: () => 4.5,
};

export function formatExportedAtVi(date: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function buildPdfFooter(exportedAt: string, horizontalMargin = 28) {
  return (page: number, pages: number) => ({
    columns: [
      { text: `Ngày xuất: ${exportedAt}`, fontSize: 7.5, color: '#64748b' },
      { text: `Trang ${page} / ${pages}`, alignment: 'right', fontSize: 7.5, color: '#64748b' },
    ],
    margin: [horizontalMargin, 10, horizontalMargin, 0],
  });
}
