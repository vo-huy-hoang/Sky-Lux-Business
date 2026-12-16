import { DossierStatus, getDossierStatusMeta } from '@/lib/dossier-status-metadata';
import {
  formatDate,
  formatDateTime,
  formatDateTimeWithSeconds,
  formatDateTimeLocale,
  compactDate,
  formatDateOnly,
  formatVND,
  formatPreviewAmount,
  formatCurrency,
} from '@/lib/formatters';
import {
  getDossierDeleteEligibility,
  getDossierRestoreEligibility,
  getDossierPurgeEligibility,
} from '@/lib/dossier-delete-policy';

describe('Ticket 04: Canonical Dossier Metadata, Formatters & Shared Policies', () => {
  describe('DossierStatusMetadata (Pure Domain Helper)', () => {
    it('covers all defined DossierStatus enum values with complete metadata', () => {
      const statuses = Object.values(DossierStatus);
      expect(statuses.length).toBeGreaterThanOrEqual(10);

      statuses.forEach((status) => {
        const meta = getDossierStatusMeta(status);
        expect(meta).toBeDefined();
        expect(typeof meta.label).toBe('string');
        expect(meta.label.length).toBeGreaterThan(0);
        expect(typeof meta.className).toBe('string');
        expect(meta.className).toMatch(/skylux-status-/);
        expect(typeof meta.color).toBe('string');
        expect(typeof meta.dotColor).toBe('string');
        expect(typeof meta.step).toBe('number');
      });
    });

    it('is case-insensitive for status inputs', () => {
      const lower = getDossierStatusMeta('draft');
      const upper = getDossierStatusMeta('DRAFT');
      const mixed = getDossierStatusMeta('DrAfT');

      expect(lower.label).toBe('Mới nhập');
      expect(upper.label).toBe('Mới nhập');
      expect(mixed.label).toBe('Mới nhập');
      expect(lower.className).toBe(upper.className);
    });

    it('handles null, undefined, empty string, and unknown status gracefully', () => {
      const nullMeta = getDossierStatusMeta(null);
      const undefinedMeta = getDossierStatusMeta(undefined);
      const emptyMeta = getDossierStatusMeta('');
      const unknownMeta = getDossierStatusMeta('SOMETHING_UNKNOWN');

      expect(nullMeta.label).toBe('Chưa rõ');
      expect(undefinedMeta.label).toBe('Chưa rõ');
      expect(emptyMeta.label).toBe('Chưa rõ');

      expect(unknownMeta.label).toBe('SOMETHING_UNKNOWN');
      expect(unknownMeta.className).toBe('skylux-status-info');
    });
  });

  describe('Shared Formatters (Pure In-Process Functions)', () => {
    describe('formatDate & formatDateTime', () => {
      it('formats valid dates with day, month, year, hour, and minute', () => {
        const iso = '2026-11-28T14:30:00.000Z';
        const formatted = formatDateTime(iso);
        expect(formatted).toMatch(/\d{2}\/\d{2}\/\d{4}/);
        expect(formatDate(iso)).toBe(formatted);
      });

      it('accepts Date objects and numeric timestamps', () => {
        const date = new Date(2026, 10, 28, 10, 15);
        expect(formatDateTime(date)).toMatch(/\d{2}\/\d{2}\/\d{4}/);
        expect(formatDateTime(date.getTime())).toMatch(/\d{2}\/\d{2}\/\d{4}/);
      });

      it('returns fallback for null, undefined, or invalid dates', () => {
        expect(formatDateTime(null)).toBe('-');
        expect(formatDateTime(undefined, 'N/A')).toBe('N/A');
        expect(formatDateTime('invalid-date-string')).toBe('-');
        expect(formatDate(null)).toBe('-');
      });
    });

    describe('compactDate & formatDateOnly', () => {
      it('formats date to compact DD/MM/YYYY without time', () => {
        const iso = '2026-11-28T14:30:00.000Z';
        const compact = compactDate(iso);
        expect(compact).toMatch(/\d{2}\/\d{2}\/\d{4}/);
        expect(formatDateOnly(iso)).toBe(compact);
      });

      it('returns fallback for null, undefined, or invalid dates', () => {
        expect(compactDate(null)).toBe('-');
        expect(compactDate(undefined, '—')).toBe('—');
        expect(compactDate('not-a-date')).toBe('-');
        expect(formatDateOnly(null)).toBe('-');
      });
    });

    describe('formatVND', () => {
      it('formats valid numbers with dots separator and currency symbol', () => {
        expect(formatVND(1500000)).toMatch(/1[.,]500[.,]000\s*₫/);
        expect(formatVND('2,500,000')).toMatch(/2[.,]500[.,]000\s*₫/);
        expect(formatVND(0)).toMatch(/0\s*₫/);
      });

      it('returns fallback for null, undefined, or invalid amounts', () => {
        expect(formatVND(null)).toBe('0 ₫');
        expect(formatVND(undefined)).toBe('0 ₫');
        expect(formatVND('', '-')).toBe('-');
        expect(formatVND('invalid', '—')).toBe('—');
      });
    });

    describe('formatCurrency', () => {
      it('formats VND amounts by default', () => {
        const res = formatCurrency(5000000);
        expect(res).toMatch(/5[.,]000[.,]000/);
      });

      it('supports options object like showSymbol: false and fallback', () => {
        const withoutSymbol = formatCurrency(1000000, { showSymbol: false });
        expect(withoutSymbol).toMatch(/1[.,]000[.,]000/);
        expect(withoutSymbol).not.toContain('₫');
        expect(withoutSymbol).not.toContain('đ');
      });

      it('supports other ISO currency codes like USD', () => {
        const usd = formatCurrency(100, 'USD');
        expect(usd).toContain('100');
      });

      it('handles null and undefined gracefully', () => {
        expect(formatCurrency(null, 'VND')).toBe('0 đ');
        expect(formatCurrency(undefined, { fallback: 'Chưa có' })).toBe('Chưa có');
      });
    });

    describe('formatDateTimeWithSeconds & formatDateTimeLocale & formatPreviewAmount', () => {
      it('formats audit-log timestamps with seconds and guards invalid inputs', () => {
        const expected = new Date('2026-08-19T14:05:09Z').toLocaleString('vi-VN', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        expect(formatDateTimeWithSeconds('2026-08-19T14:05:09Z')).toBe(expected);
        expect(formatDateTimeWithSeconds(null)).toBe('-');
        expect(formatDateTimeWithSeconds('not-a-date', 'N/A')).toBe('N/A');
      });

      it('formats change-request timestamps preserving locale formatting and empty fallback', () => {
        const iso = '2026-08-19T14:05:09Z';
        expect(formatDateTimeLocale(iso, '')).toBe(
          new Date(iso).toLocaleString('vi-VN'),
        );
        expect(formatDateTimeLocale(null, '')).toBe('');
        expect(formatDateTimeLocale('invalid', '')).toBe('');
      });

      it('formats preview numeric cells without symbol while preserving non-numeric labels', () => {
        expect(formatPreviewAmount(null)).toBe('-');
        expect(formatPreviewAmount(undefined)).toBe('-');
        expect(formatPreviewAmount('')).toBe('-');
        expect(formatPreviewAmount(1500000)).toMatch(/1[.,]500[.,]000/);
        expect(formatPreviewAmount('145.800.000')).toMatch(/145[.,]800[.,]000/);
        expect(formatPreviewAmount('Ghi chú tự do')).toBe('Ghi chú tự do');
        expect(formatPreviewAmount('Tour 3N2Đ')).toBe('Tour 3N2Đ');
        expect(formatVND('145.800.000')).toMatch(/145[.,]800[.,]000\s*₫/);
      });
    });
  });

  describe('Dossier Delete & Restore Policies (authorization-policy parity)', () => {
    const validDossier = {
      id: 'dos-100',
      code: 'DOS-2026-001',
      status: 'DRAFT',
      salesUserId: 'user-sales-1',
      createdBy: 'user-sales-1',
      totalPaid: 0,
    };

    describe('getDossierDeleteEligibility', () => {
      it('blocks delete when dossier is missing', () => {
        const res = getDossierDeleteEligibility(null, { id: 'admin-1', roles: ['SUPER_ADMIN'] });
        expect(res.canDelete).toBe(false);
        expect(res.disableReason).toBe('Hồ sơ không hợp lệ');
      });

      it('blocks delete when user lacks dossier.delete permission', () => {
        const res = getDossierDeleteEligibility(validDossier, {
          id: 'user-1',
          permissions: ['dossier.view'],
          roles: ['SALES'],
        });
        expect(res.canDelete).toBe(false);
        expect(res.disableReason).toContain('không có quyền xóa');
      });

      it('blocks delete when dossier has active payments', () => {
        const paidDossier = { ...validDossier, totalPaid: 5000000 };
        const res = getDossierDeleteEligibility(paidDossier, {
          id: 'admin-1',
          roles: ['SUPER_ADMIN'],
          permissions: ['dossier.delete'],
        });
        expect(res.canDelete).toBe(false);
        expect(res.disableReason).toContain('đã phát sinh phiếu thu tiền');
      });

      it('blocks delete for locked dossiers if not Executive Admin (CEO_ADMIN / SUPER_ADMIN)', () => {
        const lockedDossier = { ...validDossier, status: 'LOCKED' };
        const operatorRes = getDossierDeleteEligibility(lockedDossier, {
          id: 'op-1',
          roles: ['OPERATOR'],
          permissions: ['dossier.delete'],
        });
        expect(operatorRes.canDelete).toBe(false);
        expect(operatorRes.disableReason).toContain(
          'Hồ sơ đã khóa, chỉ Ban Giám Đốc hoặc Quản trị viên cấp cao mới có thể xóa',
        );

        const ceoAdminRes = getDossierDeleteEligibility(lockedDossier, {
          id: 'ceo-1',
          roles: ['CEO_ADMIN'],
          permissions: ['dossier.delete'],
        });
        expect(ceoAdminRes.canDelete).toBe(true);
        expect(ceoAdminRes.requiresDangerConfirmation).toBe(true);

        const superAdminRes = getDossierDeleteEligibility(lockedDossier, {
          id: 'super-1',
          roles: ['SUPER_ADMIN'],
          permissions: ['dossier.delete'],
        });
        expect(superAdminRes.canDelete).toBe(true);
        expect(superAdminRes.requiresDangerConfirmation).toBe(true);
      });

      it('blocks delete for approved/completed dossiers if not Executive Admin', () => {
        const approvedDossier = { ...validDossier, status: 'APPROVED' };
        const operatorRes = getDossierDeleteEligibility(approvedDossier, {
          id: 'op-1',
          roles: ['OPERATOR'],
          permissions: ['dossier.delete'],
        });
        expect(operatorRes.canDelete).toBe(false);
        expect(operatorRes.disableReason).toContain('Chỉ Ban Giám Đốc');

        const ceoRes = getDossierDeleteEligibility(approvedDossier, {
          id: 'ceo-1',
          roles: ['CEO_ADMIN'],
          permissions: ['dossier.delete'],
        });
        expect(ceoRes.canDelete).toBe(true);
      });

      it('allows sales to delete own draft dossier with permission', () => {
        const res = getDossierDeleteEligibility(validDossier, {
          id: 'user-sales-1',
          roles: ['SALES'],
          permissions: ['dossier.delete'],
        });
        expect(res.canDelete).toBe(true);
      });

      it('blocks sales from deleting another user draft dossier', () => {
        const res = getDossierDeleteEligibility(validDossier, {
          id: 'user-sales-other',
          roles: ['SALES'],
          permissions: ['dossier.delete'],
        });
        expect(res.canDelete).toBe(false);
        expect(res.disableReason).toContain('chỉ được xóa hồ sơ do mình phụ trách');
      });
    });

    describe('getDossierRestoreEligibility', () => {
      it('blocks restore when dossier is missing', () => {
        const res = getDossierRestoreEligibility(null, { roles: ['CEO_ADMIN'] });
        expect(res.canRestore).toBe(false);
        expect(res.disableReason).toBe('Hồ sơ không hợp lệ');
      });

      it('allows Executive Admin (CEO_ADMIN / SUPER_ADMIN) to restore any dossier', () => {
        const completedDossier = { ...validDossier, status: 'COMPLETED' };
        const ceoRes = getDossierRestoreEligibility(completedDossier, { roles: ['CEO_ADMIN'] });
        expect(ceoRes.canRestore).toBe(true);
        expect(ceoRes.disableReason).toBeNull();

        const superAdminRes = getDossierRestoreEligibility(completedDossier, { roles: ['SUPER_ADMIN'] });
        expect(superAdminRes.canRestore).toBe(true);
      });

      it('allows Operator to restore any dossier', () => {
        const inReviewDossier = { ...validDossier, status: 'IN_REVIEW' };
        const res = getDossierRestoreEligibility(inReviewDossier, { roles: ['OPERATOR'] });
        expect(res.canRestore).toBe(true);
      });

      it('allows Sales to restore DRAFT or NEED_CHANGES dossiers', () => {
        const draftDossier = { ...validDossier, status: 'DRAFT' };
        const needChangesDossier = { ...validDossier, status: 'NEED_CHANGES' };

        const draftRes = getDossierRestoreEligibility(draftDossier, { roles: ['SALES'] });
        expect(draftRes.canRestore).toBe(true);

        const needChangesRes = getDossierRestoreEligibility(needChangesDossier, { roles: ['SALES'] });
        expect(needChangesRes.canRestore).toBe(true);
      });

      it('blocks Sales from restoring non-draft dossiers (IN_REVIEW, APPROVED, COMPLETED, etc.)', () => {
        const approvedDossier = { ...validDossier, status: 'APPROVED' };
        const res = getDossierRestoreEligibility(approvedDossier, { roles: ['SALES'] });
        expect(res.canRestore).toBe(false);
        expect(res.disableReason).toContain('chỉ có quyền khôi phục hồ sơ ở trạng thái nháp');
      });
    });

    describe('getDossierPurgeEligibility', () => {
      it('blocks purge when dossier is missing', () => {
        const res = getDossierPurgeEligibility(null, { roles: ['SUPER_ADMIN'] });
        expect(res.canPurge).toBe(false);
        expect(res.disableReason).toBe('Hồ sơ không hợp lệ');
      });

      it('allows Executive Admin to purge', () => {
        const ceoRes = getDossierPurgeEligibility(validDossier, { roles: ['CEO_ADMIN'] });
        expect(ceoRes.canPurge).toBe(true);
        expect(ceoRes.disableReason).toBeNull();

        const superRes = getDossierPurgeEligibility(validDossier, { roles: ['SUPER_ADMIN'] });
        expect(superRes.canPurge).toBe(true);
      });

      it('blocks non-executive users (Operator, Sales) from purging', () => {
        const opRes = getDossierPurgeEligibility(validDossier, { roles: ['OPERATOR'] });
        expect(opRes.canPurge).toBe(false);
        expect(opRes.disableReason).toContain('Chỉ Quản trị viên cấp cao hoặc Ban Giám Đốc');

        const salesRes = getDossierPurgeEligibility(validDossier, { roles: ['SALES'] });
        expect(salesRes.canPurge).toBe(false);
      });
    });
  });
});
