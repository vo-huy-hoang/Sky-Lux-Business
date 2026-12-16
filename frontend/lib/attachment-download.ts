import { API_BASE_URL } from '@/lib/api-client';

export function resolveSignedDownloadHref(url: string): string {
  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('blob:')
  ) {
    return url;
  }

  const backendOrigin = API_BASE_URL.startsWith('/')
    ? ''
    : new URL(API_BASE_URL).origin;

  return `${backendOrigin}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function triggerSignedDownload(downloadUrl: string, fileName?: string): void {
  if (!downloadUrl || typeof window === 'undefined') {
    return;
  }
  const link = document.createElement('a');
  link.href = resolveSignedDownloadHref(downloadUrl);
  link.download = fileName || 'download';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function buildAttachmentFormData(
  fields: Record<string, string | number | undefined | null>,
  files: File[],
): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && String(value) !== '') {
      formData.append(key, String(value));
    }
  }
  for (const file of files) {
    formData.append('files', file);
  }
  return formData;
}

export function formatAttachmentFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / Math.pow(1024, index);
  return `${parseFloat(value.toFixed(1))} ${units[index]}`;
}
