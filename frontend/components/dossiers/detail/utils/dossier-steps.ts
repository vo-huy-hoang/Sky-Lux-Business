import type { StepsProps } from 'antd';
import type { DossierItem } from '@/types/dossier';
import type { EstimateItem } from '@/types/estimate';
import {
  DossierStatus,
  getDossierStatusMeta,
} from '@/lib/dossier-status-metadata';
import { dateTime, TIMELINE_ACTION_LABELS } from '../types';

export type WorkflowActionKey = keyof typeof TIMELINE_ACTION_LABELS;

export interface WorkflowHistoryStepRecord {
  action?: WorkflowActionKey | string;
  createdAt?: string | null;
}

export interface DossierWorkflowStepPlan {
  current: number;
  items: NonNullable<StepsProps['items']>;
}

type StepItem = NonNullable<StepsProps['items']>[number];

type EstimateStepSource = Pick<
  EstimateItem,
  'status' | 'createdAt' | 'submittedAt' | 'approvedAt'
>;

const statusLabel = (status: DossierStatus): string =>
  getDossierStatusMeta(status).label;

const WAIT_REVIEW_STEP: StepItem = {
  title: 'Chờ điều hành duyệt',
  status: 'wait',
};

const WAIT_APPROVE_STEP: StepItem = {
  title: statusLabel(DossierStatus.APPROVED),
  status: 'wait',
};

const WAIT_LOCK_STEP: StepItem = {
  title: statusLabel(DossierStatus.LOCKED),
  status: 'wait',
};

function findLatestActionTimestamp(
  history: WorkflowHistoryStepRecord[] | undefined,
  actions: readonly WorkflowActionKey[],
): string | undefined {
  if (!Array.isArray(history) || history.length === 0) return undefined;
  let latestTs: string | undefined;
  let latestMs = -Infinity;

  for (const item of history) {
    if (!item?.action || !actions.includes(item.action) || !item.createdAt) {
      continue;
    }
    const ms = Date.parse(item.createdAt);
    if (!Number.isNaN(ms) && ms >= latestMs) {
      latestMs = ms;
      latestTs = item.createdAt;
    } else if (Number.isNaN(ms) && !latestTs) {
      latestTs = item.createdAt;
    }
  }
  return latestTs;
}

function formatStepTime(value?: string | null): string | undefined {
  if (!value) return undefined;
  const formatted = dateTime(value);
  return formatted === '-' ? undefined : formatted;
}

function asEstimateStepSource(
  value: unknown,
): Partial<EstimateStepSource> | null {
  if (!value || typeof value !== 'object') return null;
  return value as Partial<EstimateStepSource>;
}

function buildApprovalDoneStep(
  completedAt?: string,
  approvedAt?: string,
): StepItem {
  return {
    title: completedAt
      ? statusLabel(DossierStatus.COMPLETED)
      : statusLabel(DossierStatus.APPROVED),
    status: 'finish',
    content: formatStepTime(completedAt ?? approvedAt),
  };
}

export function buildDossierWorkflowSteps(params: {
  dossierStatus?: DossierStatus | string | null;
  dossier?: Pick<DossierItem, 'status' | 'createdAt' | 'lockedAt'> | null;
  estimate?: Partial<EstimateStepSource> | null;
  currentEstimate?: unknown;
  workflowHistory?: WorkflowHistoryStepRecord[];
}): DossierWorkflowStepPlan {
  const effectiveEstimate =
    params.estimate ?? asEstimateStepSource(params.currentEstimate);

  const rawStatus =
    params.dossierStatus ??
    params.dossier?.status ??
    effectiveEstimate?.status ??
    DossierStatus.DRAFT;
  const status = String(rawStatus).toUpperCase();

  const createdAt = params.dossier?.createdAt ?? effectiveEstimate?.createdAt;
  const resubmitAt = findLatestActionTimestamp(params.workflowHistory, [
    'RESUBMIT',
  ]);
  const submittedAt =
    effectiveEstimate?.submittedAt ??
    findLatestActionTimestamp(params.workflowHistory, [
      'SUBMIT',
      'RESUBMIT',
      'RETURN_TO_OPERATIONS',
    ]);
  const inReviewAt = findLatestActionTimestamp(params.workflowHistory, [
    'START_REVIEW',
  ]);
  const requestedChangesAt = findLatestActionTimestamp(params.workflowHistory, [
    'REQUEST_CHANGES',
  ]);
  const approvedAt =
    effectiveEstimate?.approvedAt ??
    findLatestActionTimestamp(params.workflowHistory, ['APPROVE']);
  const completedAt = findLatestActionTimestamp(params.workflowHistory, [
    'COMPLETE',
  ]);
  const lockedAt =
    params.dossier?.lockedAt ??
    findLatestActionTimestamp(params.workflowHistory, ['LOCK']);

  const step0Base: StepItem = {
    title: statusLabel(DossierStatus.DRAFT),
    status: 'finish',
    content: formatStepTime(createdAt),
  };

  const step1Done: StepItem = {
    title: 'Đã gửi điều hành',
    status: 'finish',
    content: formatStepTime(resubmitAt ?? submittedAt ?? inReviewAt),
  };

  if (status === DossierStatus.DRAFT) {
    return {
      current: 0,
      items: [
        {
          title: statusLabel(DossierStatus.DRAFT),
          status: 'process',
          content: formatStepTime(createdAt) ?? 'Đang soạn thảo',
        },
        WAIT_REVIEW_STEP,
        WAIT_APPROVE_STEP,
        WAIT_LOCK_STEP,
      ],
    };
  }

  if (
    status === DossierStatus.SUBMITTED ||
    status === DossierStatus.RESUBMITTED ||
    status === DossierStatus.IN_REVIEW ||
    status === DossierStatus.EDITING ||
    status === DossierStatus.NEED_CHANGES ||
    status === DossierStatus.REJECTED
  ) {
    const step1ByStatus: Record<string, StepItem> = {
      [DossierStatus.SUBMITTED]: {
        title: 'Đã gửi điều hành',
        status: 'process',
        content: formatStepTime(submittedAt) ?? 'Chờ tiếp nhận',
      },
      [DossierStatus.RESUBMITTED]: {
        title: statusLabel(DossierStatus.RESUBMITTED),
        status: 'process',
        content: formatStepTime(resubmitAt ?? submittedAt) ?? 'Chờ xem xét lại',
      },
      [DossierStatus.IN_REVIEW]: {
        title: 'Đang xem xét',
        status: 'process',
        content: formatStepTime(inReviewAt ?? submittedAt) ?? 'Đang xử lý',
      },
      [DossierStatus.EDITING]: {
        title: statusLabel(DossierStatus.EDITING),
        status: 'process',
        content: 'Đang chỉnh sửa trước khi gửi lại',
      },
      [DossierStatus.NEED_CHANGES]: {
        title: statusLabel(DossierStatus.NEED_CHANGES),
        status: 'error',
        content:
          formatStepTime(requestedChangesAt) ?? 'Chờ Sales bổ sung thông tin',
      },
      [DossierStatus.REJECTED]: {
        title: statusLabel(DossierStatus.REJECTED),
        status: 'error',
        content: 'Hồ sơ bị từ chối',
      },
    };

    return {
      current: 1,
      items: [
        step0Base,
        step1ByStatus[status],
        WAIT_APPROVE_STEP,
        WAIT_LOCK_STEP,
      ],
    };
  }

  if (status === DossierStatus.APPROVED) {
    return {
      current: 2,
      items: [
        step0Base,
        step1Done,
        {
          title: statusLabel(DossierStatus.APPROVED),
          status: 'finish',
          content: formatStepTime(approvedAt),
        },
        {
          title: statusLabel(DossierStatus.LOCKED),
          status: 'wait',
          content: 'Chờ khóa sổ',
        },
      ],
    };
  }

  if (status === DossierStatus.COMPLETED) {
    return {
      current: 2,
      items: [
        step0Base,
        step1Done,
        {
          title: statusLabel(DossierStatus.COMPLETED),
          status: 'finish',
          content: formatStepTime(completedAt ?? approvedAt),
        },
        {
          title: statusLabel(DossierStatus.LOCKED),
          status: 'wait',
          content: 'Chờ khóa sổ',
        },
      ],
    };
  }

  if (status === DossierStatus.LOCKED) {
    return {
      current: 3,
      items: [
        step0Base,
        step1Done,
        buildApprovalDoneStep(completedAt, approvedAt),
        {
          title: statusLabel(DossierStatus.LOCKED),
          status: 'finish',
          content: formatStepTime(lockedAt),
        },
      ],
    };
  }

  if (status === DossierStatus.CANCELLED) {
    if (approvedAt) {
      return {
        current: 3,
        items: [
          step0Base,
          step1Done,
          buildApprovalDoneStep(completedAt, approvedAt),
          { title: statusLabel(DossierStatus.CANCELLED), status: 'error' },
        ],
      };
    }

    if (submittedAt || resubmitAt || inReviewAt || requestedChangesAt) {
      return {
        current: 1,
        items: [
          step0Base,
          { title: statusLabel(DossierStatus.CANCELLED), status: 'error' },
          WAIT_APPROVE_STEP,
          WAIT_LOCK_STEP,
        ],
      };
    }

    return {
      current: 0,
      items: [
        {
          title: statusLabel(DossierStatus.CANCELLED),
          status: 'error',
          content: formatStepTime(createdAt),
        },
        WAIT_REVIEW_STEP,
        WAIT_APPROVE_STEP,
        WAIT_LOCK_STEP,
      ],
    };
  }

  return {
    current: 0,
    items: [step0Base, WAIT_REVIEW_STEP, WAIT_APPROVE_STEP, WAIT_LOCK_STEP],
  };
}
