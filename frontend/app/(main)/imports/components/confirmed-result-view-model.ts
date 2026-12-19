import {
  DossierStatus,
  DOSSIER_STATUS_METADATA,
} from '@/lib/dossier-status-metadata';
import { getDisplayCode } from '@/lib/display-code';
import {
  ConfirmImportResponse,
  CreatedDossierMetadata,
  ImportSession,
} from '@/types/import';

export interface ConfirmedResultViewModelOptions {
  confirmedResult?: ConfirmImportResponse | null;
  session?: ImportSession;
  submittedIds?: Record<string, boolean>;
  canSubmitDraft: boolean;
}

export interface SingleConfirmedDossierViewModel {
  dossier: CreatedDossierMetadata;
  displayCode: string;
  effectiveStatus: string;
  isDraft: boolean;
  isEditing: boolean;
  isDeleted: boolean;
  heroTitle: string;
  heroSubtitle: string;
  primaryCtaLabel: string;
  targetRoute: string;
}

export interface MultiConfirmedDossiersViewModel {
  title: string;
  subtitle: string;
}

const PENDING_APPROVAL_STATUSES = new Set<string>([
  DossierStatus.SUBMITTED,
  DossierStatus.RESUBMITTED,
  DossierStatus.IN_REVIEW,
  DossierStatus.NEED_CHANGES,
]);

const FINAL_APPROVED_STATUSES = new Set<string>([
  DossierStatus.APPROVED,
  DossierStatus.COMPLETED,
  DossierStatus.LOCKED,
]);

const CLOSED_STATUSES = new Set<string>([
  DossierStatus.CANCELLED,
  DossierStatus.REJECTED,
  DossierStatus.SUPERSEDED,
]);

export function mergeConfirmedDossiers(
  confirmedResult?: ConfirmImportResponse | null,
  session?: ImportSession,
): CreatedDossierMetadata[] {
  const staleList = confirmedResult?.createdDossiers || [];
  const liveList = session?.createdDossiers || [];
  if (liveList.length === 0) {
    return staleList;
  }

  const staleById = new Map(staleList.map((item) => [item.dossierId, item]));
  return liveList.map((live) => {
    const stale = staleById.get(live.dossierId);
    return {
      ...stale,
      ...live,
      totalRevenue: live.totalRevenue || stale?.totalRevenue || 0,
      totalCost: live.totalCost || stale?.totalCost || 0,
    };
  });
}

export function resolveEffectiveDossierStatus(
  record: CreatedDossierMetadata,
  options: {
    submittedIds?: Record<string, boolean>;
    confirmedResult?: ConfirmImportResponse | null;
  },
): string {
  if (options.submittedIds?.[record.dossierId]) {
    return DossierStatus.SUBMITTED;
  }
  if (record.status) {
    return record.status;
  }
  if (options.confirmedResult?.underReview) {
    return DossierStatus.IN_REVIEW;
  }
  if (options.confirmedResult?.sentToOperations) {
    return DossierStatus.SUBMITTED;
  }
  return DossierStatus.DRAFT;
}

export function getConfirmedDossierStatusMeta(status: string): {
  label: string;
  className: string;
} {
  if (status === 'DELETED') {
    return {
      label: 'Đã xóa',
      className: 'skylux-status-danger',
    };
  }
  const meta = DOSSIER_STATUS_METADATA[status];
  if (meta) {
    return { label: meta.label, className: meta.className };
  }
  return {
    label: status,
    className: 'skylux-status-info',
  };
}

function resolveSingleHeroCopy(status: string): {
  heroTitle: string;
  heroSubtitle: string;
} {
  if (status === DossierStatus.DRAFT) {
    return {
      heroTitle: 'Nhập dữ liệu dự toán thành công!',
      heroSubtitle:
        'Hồ sơ tour du lịch đã được tạo thành công từ file Excel với đầy đủ dự toán và khách hàng.',
    };
  }

  const syncedSubtitle =
    'Trạng thái hồ sơ được đồng bộ trực tiếp từ hệ thống. Bạn có thể mở chi tiết hoặc tải lên tệp Excel mới.';

  if (status === DossierStatus.EDITING) {
    return {
      heroTitle: 'Hồ sơ đang được chỉnh sửa trước khi gửi duyệt',
      heroSubtitle: syncedSubtitle,
    };
  }
  if (status === DossierStatus.LOCKED) {
    return {
      heroTitle: 'Hồ sơ từ lần nhập này đã khóa sổ',
      heroSubtitle: syncedSubtitle,
    };
  }
  if (status === DossierStatus.COMPLETED) {
    return {
      heroTitle: 'Hồ sơ từ lần nhập này đã hoàn thành',
      heroSubtitle: syncedSubtitle,
    };
  }
  if (status === DossierStatus.APPROVED) {
    return {
      heroTitle: 'Hồ sơ từ lần nhập này đã được phê duyệt',
      heroSubtitle: syncedSubtitle,
    };
  }
  if (PENDING_APPROVAL_STATUSES.has(status)) {
    return {
      heroTitle: 'Hồ sơ đã nhập và đang xử lý duyệt',
      heroSubtitle: syncedSubtitle,
    };
  }
  if (status === 'DELETED') {
    return {
      heroTitle: 'Hồ sơ từ lần nhập này đã chuyển vào thùng rác',
      heroSubtitle: syncedSubtitle,
    };
  }
  if (status === DossierStatus.SUPERSEDED) {
    return {
      heroTitle: 'Hồ sơ từ lần nhập này đã được thay thế',
      heroSubtitle: syncedSubtitle,
    };
  }
  if (CLOSED_STATUSES.has(status)) {
    return {
      heroTitle: 'Hồ sơ từ lần nhập này đã đóng / từ chối',
      heroSubtitle: syncedSubtitle,
    };
  }
  return {
    heroTitle: 'Hồ sơ từ lần nhập đã được đồng bộ',
    heroSubtitle: syncedSubtitle,
  };
}

export function resolveSingleConfirmedDossierViewModel(
  dossier: CreatedDossierMetadata,
  options: {
    submittedIds?: Record<string, boolean>;
    confirmedResult?: ConfirmImportResponse | null;
  },
): SingleConfirmedDossierViewModel {
  const displayCode = getDisplayCode(dossier);
  const effectiveStatus = resolveEffectiveDossierStatus(dossier, options);
  const isDraft = effectiveStatus === DossierStatus.DRAFT;
  const isEditing = effectiveStatus === DossierStatus.EDITING;
  const isDeleted = effectiveStatus === 'DELETED';
  const { heroTitle, heroSubtitle } = resolveSingleHeroCopy(effectiveStatus);

  let primaryCtaLabel = `Xem chi tiết Tour: ${displayCode}`;
  if (isDraft) {
    primaryCtaLabel = `Vào xem & gửi duyệt Tour ngay: ${displayCode}`;
  } else if (isEditing) {
    primaryCtaLabel = `Mở chỉnh sửa & gửi duyệt Tour: ${displayCode}`;
  } else if (isDeleted) {
    primaryCtaLabel = `Mở thùng rác hồ sơ: ${displayCode}`;
  }

  return {
    dossier,
    displayCode,
    effectiveStatus,
    isDraft,
    isEditing,
    isDeleted,
    heroTitle,
    heroSubtitle,
    primaryCtaLabel,
    targetRoute: isDeleted
      ? '/dossiers?tab=archived'
      : `/dossiers/${dossier.dossierId}`,
  };
}

export function resolveMultiConfirmedDossiersViewModel(
  dossiers: CreatedDossierMetadata[],
  importedCount: number,
  options: {
    submittedIds?: Record<string, boolean>;
    confirmedResult?: ConfirmImportResponse | null;
  },
): MultiConfirmedDossiersViewModel {
  const statuses = dossiers.map((item) =>
    resolveEffectiveDossierStatus(item, options),
  );
  const allDraft = statuses.every((s) => s === DossierStatus.DRAFT);
  const allFinalApproved = statuses.every((s) =>
    FINAL_APPROVED_STATUSES.has(s),
  );

  if (allDraft) {
    return {
      title: `Nhập dữ liệu thành công (${dossiers.length} tour đã tạo)`,
      subtitle: `Tất cả ${importedCount} dòng dữ liệu đã được tổng hợp thành các tour tương ứng. Nhấp vào tour bên dưới để xem chi tiết.`,
    };
  }
  if (allFinalApproved) {
    return {
      title: `Các hồ sơ từ lần nhập này đã được phê duyệt (${dossiers.length} tour)`,
      subtitle: `Trạng thái của toàn bộ ${dossiers.length} tour đã được đồng bộ trực tiếp từ hệ thống.`,
    };
  }
  return {
    title: `Kết quả hồ sơ từ lần nhập (${dossiers.length} tour)`,
    subtitle: `Trạng thái ${dossiers.length} tour từ ${importedCount} dòng dữ liệu đã được đồng bộ trực tiếp từ hệ thống.`,
  };
}
