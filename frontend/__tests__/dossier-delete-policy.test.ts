import {
  getDossierDangerModalDescription,
  getDossierDeleteEligibility,
} from '@/lib/dossier-delete-policy';

describe('getDossierDeleteEligibility (LOCKED & High-Risk Rules)', () => {
  const baseDossier = {
    id: 'dossier-1',
    code: '712525-B-PRODUCTIONS',
    salesUserId: 'sales-1',
    createdBy: 'sales-1',
    totalPaid: 0,
    hasPayments: false,
  };

  it('allows CEO_ADMIN with dossier.delete to delete a LOCKED dossier when no payments exist', () => {
    const res = getDossierDeleteEligibility(
      { ...baseDossier, status: 'LOCKED' },
      {
        id: 'ceo-1',
        roles: ['CEO_ADMIN'],
        permissions: ['dossier.delete'],
      },
    );

    expect(res.canDelete).toBe(true);
    expect(res.disableReason).toBeNull();
    expect(res.requiresDangerConfirmation).toBe(true);
    expect(res.confirmTooltip).toBe('Xóa hồ sơ đã khóa (Cần xác nhận 2 lớp)');
    expect(res.dangerModalDescription).toContain('Đây là hồ sơ đã bị khóa.');
    expect(res.hasActivePayments).toBe(false);
  });

  it('allows CEO_ADMIN and SUPER_ADMIN even when permissions only contain wildcard or are omitted in pure policy calls', () => {
    const ceoWildcard = getDossierDeleteEligibility(
      { ...baseDossier, status: 'LOCKED' },
      { id: 'ceo-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
    );
    expect(ceoWildcard.canDelete).toBe(true);

    const ceoNoExplicitPerms = getDossierDeleteEligibility(
      { ...baseDossier, status: 'LOCKED' },
      { id: 'ceo-1', roles: ['CEO_ADMIN'], permissions: [] },
    );
    expect(ceoNoExplicitPerms.canDelete).toBe(true);

    const superNoExplicitPerms = getDossierDeleteEligibility(
      { ...baseDossier, status: 'LOCKED' },
      { id: 'super-1', roles: ['SUPER_ADMIN'] },
    );
    expect(superNoExplicitPerms.canDelete).toBe(true);
  });

  it('allows account with dossier.manage.all + dossier.delete permissions to delete LOCKED dossier', () => {
    const res = getDossierDeleteEligibility(
      { ...baseDossier, status: 'LOCKED' },
      {
        id: 'manager-1',
        roles: [],
        permissions: ['dossier.manage.all', 'dossier.delete'],
      },
    );

    expect(res.canDelete).toBe(true);
    expect(res.requiresDangerConfirmation).toBe(true);
  });

  it('blocks CEO_ADMIN from deleting a LOCKED dossier when hasPayments is true on list or detail', () => {
    const res = getDossierDeleteEligibility(
      { ...baseDossier, status: 'LOCKED', hasPayments: true },
      {
        id: 'ceo-1',
        roles: ['CEO_ADMIN'],
        permissions: ['dossier.delete'],
      },
    );

    expect(res.canDelete).toBe(false);
    expect(res.hasActivePayments).toBe(true);
    expect(res.disableReason).toContain('đã phát sinh phiếu thu tiền thực tế');
  });

  it('blocks OPERATOR and SALES from deleting a LOCKED dossier', () => {
    const opRes = getDossierDeleteEligibility(
      { ...baseDossier, status: 'LOCKED' },
      {
        id: 'op-1',
        roles: ['OPERATOR'],
        permissions: ['dossier.delete'],
      },
    );
    expect(opRes.canDelete).toBe(false);
    expect(opRes.disableReason).toContain(
      'Hồ sơ đã khóa, chỉ Ban Giám Đốc hoặc Quản trị viên cấp cao mới có thể xóa',
    );

    const salesRes = getDossierDeleteEligibility(
      { ...baseDossier, status: 'LOCKED' },
      {
        id: 'sales-1',
        roles: ['SALES'],
        permissions: ['dossier.delete'],
      },
    );
    expect(salesRes.canDelete).toBe(false);
    expect(salesRes.disableReason).toContain(
      'Hồ sơ đã khóa, chỉ Ban Giám Đốc hoặc Quản trị viên cấp cao mới có thể xóa',
    );
  });

  it('provides shared confirmation metadata and descriptions across statuses', () => {
    const ceo = {
      id: 'ceo-1',
      roles: ['CEO_ADMIN'],
      permissions: ['dossier.delete'],
    };

    const approved = getDossierDeleteEligibility(
      { ...baseDossier, status: 'APPROVED' },
      ceo,
    );
    expect(approved.requiresDangerConfirmation).toBe(true);
    expect(approved.confirmTooltip).toBe(
      'Xóa hồ sơ đã duyệt/hoàn tất (Cần xác nhận 2 lớp)',
    );
    expect(approved.dangerModalDescription).toContain(
      'Đây là hồ sơ đã được duyệt hoặc hoàn tất.',
    );

    const completed = getDossierDeleteEligibility(
      { ...baseDossier, status: 'COMPLETED' },
      ceo,
    );
    expect(completed.requiresDangerConfirmation).toBe(true);

    const locked = getDossierDeleteEligibility(
      { ...baseDossier, status: 'LOCKED' },
      ceo,
    );
    expect(locked.requiresDangerConfirmation).toBe(true);
    expect(locked.confirmTooltip).toBe('Xóa hồ sơ đã khóa (Cần xác nhận 2 lớp)');
    expect(getDossierDangerModalDescription('LOCKED')).toContain(
      'Đây là hồ sơ đã bị khóa.',
    );

    const draft = getDossierDeleteEligibility(
      { ...baseDossier, status: 'DRAFT' },
      ceo,
    );
    expect(draft.requiresDangerConfirmation).toBe(false);
    expect(draft.confirmTooltip).toBe('Xóa hồ sơ');
  });
});
