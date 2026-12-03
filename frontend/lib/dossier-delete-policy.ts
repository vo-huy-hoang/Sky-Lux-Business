import { DossierItem } from '@/types/dossier';
import {
  canDeleteHighRiskDossier,
  hasPermission,
  isExecutiveAdmin,
  isOperator as checkIsOperator,
  AuthorizationSubject,
} from './authorization-policy';

export type UserContextForDelete = AuthorizationSubject & {
  id?: string;
  roles?: string[];
  permissions?: string[];
};

export interface DossierDeleteEligibility {
  canDelete: boolean;
  disableReason: string | null;
  isApprovedOrCompleted: boolean;
  requiresDangerConfirmation: boolean;
  confirmTooltip: string;
  dangerModalDescription: string;
  hasActivePayments: boolean;
}

export interface DossierRestoreEligibility {
  canRestore: boolean;
  disableReason: string | null;
}

export interface DossierPurgeEligibility {
  canPurge: boolean;
  disableReason: string | null;
}

const DANGER_MODAL_CONSEQUENCE =
  'Hành động xóa sẽ loại bỏ hồ sơ và toàn bộ các dự toán chi phí liên quan. Để tránh xóa nhầm, bạn bắt buộc phải nhập lại chính xác Mã hồ sơ và lý do xóa.';

export function getDossierDangerModalDescription(
  status?: string | null,
): string {
  const statusPrefix =
    status === 'LOCKED'
      ? 'Đây là hồ sơ đã bị khóa.'
      : 'Đây là hồ sơ đã được duyệt hoặc hoàn tất.';
  return `${statusPrefix} ${DANGER_MODAL_CONSEQUENCE}`;
}

function getDeleteTooltip(
  isLocked: boolean,
  isApprovedOrCompleted: boolean,
): string {
  if (isLocked) return 'Xóa hồ sơ đã khóa (Cần xác nhận 2 lớp)';
  if (isApprovedOrCompleted) return 'Xóa hồ sơ đã duyệt/hoàn tất (Cần xác nhận 2 lớp)';
  return 'Xóa hồ sơ';
}

/**
 * Domain policy utility: Evaluates whether a user can delete a dossier
 * based on RBAC permissions, financial payment guard, and lifecycle status.
 */
export function getDossierDeleteEligibility(
  dossier: Partial<DossierItem> | null | undefined,
  user: UserContextForDelete | null | undefined,
  options?: {
    hasPermission?: (permission: string) => boolean;
    hasRole?: (role: string | string[]) => boolean;
    hasPayments?: boolean;
  },
): DossierDeleteEligibility {
  if (!dossier?.id) {
    return {
      canDelete: false,
      disableReason: 'Hồ sơ không hợp lệ',
      isApprovedOrCompleted: false,
      requiresDangerConfirmation: false,
      confirmTooltip: 'Xóa hồ sơ',
      dangerModalDescription: getDossierDangerModalDescription(null),
      hasActivePayments: false,
    };
  }

  const isCeoOrAdmin =
    canDeleteHighRiskDossier(user) ||
    (typeof options?.hasRole === 'function' &&
      options.hasRole(['SUPER_ADMIN', 'CEO_ADMIN']));

  const canDeletePermission =
    typeof options?.hasPermission === 'function'
      ? options.hasPermission('dossier.delete')
      : isExecutiveAdmin(user) || hasPermission(user?.permissions, 'dossier.delete');

  const isOperator =
    typeof options?.hasRole === 'function'
      ? options.hasRole('OPERATOR')
      : checkIsOperator(user);

  const isOwner =
    dossier.salesUserId === user?.id || dossier.createdBy === user?.id;

  const isLocked = dossier.status === 'LOCKED';
  const isApprovedOrCompleted =
    dossier.status === 'APPROVED' || dossier.status === 'COMPLETED';
  const requiresDangerConfirmation = isApprovedOrCompleted || isLocked;

  const hasActivePayments = Boolean(
    options?.hasPayments ||
      dossier.hasPayments ||
      Number(dossier.totalPaid ?? 0) > 0,
  );

  let canDelete = false;
  let disableReason: string | null = null;

  if (!canDeletePermission) {
    disableReason = 'Bạn không có quyền xóa hồ sơ';
  } else if (hasActivePayments) {
    disableReason = 'Không thể xóa hồ sơ đã phát sinh phiếu thu tiền thực tế';
  } else if (isLocked && !isCeoOrAdmin) {
    disableReason =
      'Hồ sơ đã khóa, chỉ Ban Giám Đốc hoặc Quản trị viên cấp cao mới có thể xóa';
  } else if (isApprovedOrCompleted && !isCeoOrAdmin) {
    disableReason =
      'Chỉ Ban Giám Đốc mới có quyền xóa hồ sơ đã duyệt hoặc hoàn tất';
  } else if (!isCeoOrAdmin && !isOperator && !isOwner) {
    disableReason = 'Bạn chỉ được xóa hồ sơ do mình phụ trách';
  } else {
    canDelete = true;
  }

  return {
    canDelete,
    disableReason,
    isApprovedOrCompleted,
    requiresDangerConfirmation,
    confirmTooltip: getDeleteTooltip(isLocked, isApprovedOrCompleted),
    dangerModalDescription: getDossierDangerModalDescription(dossier.status),
    hasActivePayments,
  };
}

/**
 * Domain policy utility: Evaluates whether a user can restore a soft-deleted dossier.
 * Sales can only restore DRAFT or NEED_CHANGES dossiers.
 * Operators and Executive Admins can restore any dossier.
 */
export function getDossierRestoreEligibility(
  dossier: Partial<DossierItem> | null | undefined,
  user: UserContextForDelete | null | undefined,
  options?: {
    hasRole?: (role: string | string[]) => boolean;
    hasPermission?: (permission: string) => boolean;
  },
): DossierRestoreEligibility {
  if (!dossier?.id) {
    return {
      canRestore: false,
      disableReason: 'Hồ sơ không hợp lệ',
    };
  }

  const isCeoOrAdmin =
    typeof options?.hasRole === 'function'
      ? options.hasRole(['SUPER_ADMIN', 'CEO_ADMIN'])
      : isExecutiveAdmin(user);

  const isOperator =
    typeof options?.hasRole === 'function'
      ? options.hasRole('OPERATOR')
      : checkIsOperator(user);

  const isSales = !isCeoOrAdmin && !isOperator;

  if (isSales && dossier.status !== 'DRAFT' && dossier.status !== 'NEED_CHANGES') {
    return {
      canRestore: false,
      disableReason: 'Nhân viên kinh doanh chỉ có quyền khôi phục hồ sơ ở trạng thái nháp',
    };
  }

  return {
    canRestore: true,
    disableReason: null,
  };
}

/**
 * Domain policy utility: Evaluates whether a user can permanently purge a soft-deleted dossier.
 * Only Executive Admins (Super Admin or CEO Admin) have permanent purge privileges.
 */
export function getDossierPurgeEligibility(
  dossier: Partial<DossierItem> | null | undefined,
  user: UserContextForDelete | null | undefined,
  options?: {
    hasRole?: (role: string | string[]) => boolean;
    hasPermission?: (permission: string) => boolean;
  },
): DossierPurgeEligibility {
  if (!dossier?.id) {
    return {
      canPurge: false,
      disableReason: 'Hồ sơ không hợp lệ',
    };
  }

  const isCeoOrAdmin =
    typeof options?.hasRole === 'function'
      ? options.hasRole(['SUPER_ADMIN', 'CEO_ADMIN'])
      : isExecutiveAdmin(user);

  if (!isCeoOrAdmin) {
    return {
      canPurge: false,
      disableReason: 'Chỉ Quản trị viên cấp cao hoặc Ban Giám Đốc mới có quyền xóa vĩnh viễn hồ sơ',
    };
  }

  return {
    canPurge: true,
    disableReason: null,
  };
}
