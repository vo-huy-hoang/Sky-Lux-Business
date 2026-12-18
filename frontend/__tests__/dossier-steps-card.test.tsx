import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { DossierStepsCard } from '@/components/dossiers/detail/components/DossierStepsCard';
import { buildDossierWorkflowSteps } from '@/components/dossiers/detail/utils/dossier-steps';
import { DossierStatus, getDossierStatusMeta } from '@/lib/dossier-status-metadata';
import { EstimateStatus } from '@/types/estimate';

const baseEstimate = {
  id: 'est-1',
  organizationId: 'org-1',
  dossierId: 'dos-1',
  versionNo: 1,
  status: EstimateStatus.APPROVED,
  currency: 'VND',
  createdAt: '2026-12-11T07:04:00.000Z',
  submittedAt: '2026-12-11T07:04:00.000Z',
  approvedAt: '2026-12-14T01:23:00.000Z',
  updatedAt: '2026-12-14T01:23:00.000Z',
};

const baseDossier = {
  id: 'dos-1',
  code: 'HS-2026-001',
  name: 'Tour Đà Nẵng',
  customerId: 'cus-1',
  status: DossierStatus.APPROVED,
  createdAt: '2026-12-11T07:00:00.000Z',
  updatedAt: '2026-12-14T01:23:00.000Z',
  lockedAt: null,
};

describe('DossierStepsCard & buildDossierWorkflowSteps (4-step compact flow)', () => {
  it('omits "Cần bổ sung" from clean APPROVED flow and renders 4 clear Vietnamese steps', () => {
    const plan = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.APPROVED,
      dossier: baseDossier,
      estimate: baseEstimate,
    });

    expect(plan.current).toBe(2);
    expect(plan.items.map((item) => item.title)).toEqual([
      'Mới nhập',
      'Đã gửi điều hành',
      'Đã duyệt',
      'Đã khóa',
    ]);
    expect(plan.items.map((item) => item.status)).toEqual([
      'finish',
      'finish',
      'finish',
      'wait',
    ]);

    render(
      <DossierStepsCard
        currentEstimate={baseEstimate}
        estimate={baseEstimate}
        dossier={baseDossier}
        meta={getDossierStatusMeta(DossierStatus.APPROVED)}
        dossierStatus={DossierStatus.APPROVED}
      />,
    );

    expect(screen.getByText('Quy trình duyệt')).toBeInTheDocument();
    expect(screen.getByText('Hiện tại:')).toBeInTheDocument();
    expect(screen.getByText('Bước gần nhất:')).toBeInTheDocument();
    expect(screen.getAllByText('Đã duyệt').length).toBeGreaterThanOrEqual(1);

    // Full steps are collapsed by default until user expands
    expect(screen.queryByText('Mới nhập')).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /Xem toàn bộ quy trình & lịch sử/i }),
    );

    expect(screen.getByText('Mới nhập')).toBeInTheDocument();
    expect(screen.getByText('Đã gửi điều hành')).toBeInTheDocument();
    expect(screen.getAllByText('Đã duyệt').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Đã khóa')).toBeInTheDocument();
    expect(screen.queryByText('Draft')).not.toBeInTheDocument();
    expect(screen.queryByText('Cần bổ sung')).not.toBeInTheDocument();
  });

  it('highlights step 0 on DRAFT without skipping to Submitted and works even before estimate is created', () => {
    render(
      <DossierStepsCard
        dossier={{ ...baseDossier, status: DossierStatus.DRAFT }}
        meta={getDossierStatusMeta(DossierStatus.DRAFT)}
        dossierStatus={DossierStatus.DRAFT}
      />,
    );

    expect(screen.getAllByText('Mới nhập').length).toBeGreaterThanOrEqual(1);
    fireEvent.click(
      screen.getByRole('button', { name: /Xem toàn bộ quy trình & lịch sử/i }),
    );
    expect(screen.getByText('Chờ điều hành duyệt')).toBeInTheDocument();
    expect(screen.getByText('Đã duyệt')).toBeInTheDocument();
    expect(screen.getByText('Đã khóa')).toBeInTheDocument();
    expect(screen.queryByText('Cần bổ sung')).not.toBeInTheDocument();
  });

  it('surfaces "Cần bổ sung" with error state only when dossier is NEED_CHANGES', () => {
    const plan = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.NEED_CHANGES,
      dossier: { ...baseDossier, status: DossierStatus.NEED_CHANGES },
      estimate: { ...baseEstimate, status: EstimateStatus.NEED_CHANGES, approvedAt: undefined },
      workflowHistory: [
        { action: 'REQUEST_CHANGES', createdAt: '2026-12-12T09:30:00.000Z' },
      ],
    });

    expect(plan.current).toBe(1);
    expect(plan.items[0].status).toBe('finish');
    expect(plan.items[1].title).toBe('Cần bổ sung');
    expect(plan.items[1].status).toBe('error');
    expect(plan.items[1].content).toBeTruthy();
    expect(plan.items[2].status).toBe('wait');
    expect(plan.items[3].status).toBe('wait');
  });

  it('shows "Hoàn thành" on step 3 when COMPLETED and marks "Đã khóa" finished with lockedAt when LOCKED', () => {
    const completedPlan = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.COMPLETED,
      dossier: { ...baseDossier, status: DossierStatus.COMPLETED },
      estimate: baseEstimate,
      workflowHistory: [
        { action: 'COMPLETE', createdAt: '2026-12-15T10:00:00.000Z' },
      ],
    });

    expect(completedPlan.current).toBe(2);
    expect(completedPlan.items[2].title).toBe('Hoàn thành');
    expect(completedPlan.items[2].status).toBe('finish');
    expect(completedPlan.items[3].title).toBe('Đã khóa');
    expect(completedPlan.items[3].status).toBe('wait');

    const lockedPlan = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.LOCKED,
      dossier: {
        ...baseDossier,
        status: DossierStatus.LOCKED,
        lockedAt: '2026-12-16T04:00:00.000Z',
      },
      estimate: baseEstimate,
      workflowHistory: [
        { action: 'COMPLETE', createdAt: '2026-12-15T10:00:00.000Z' },
      ],
    });

    expect(lockedPlan.current).toBe(3);
    expect(lockedPlan.items.map((item) => item.status)).toEqual([
      'finish',
      'finish',
      'finish',
      'finish',
    ]);
    expect(lockedPlan.items[3].content).toBeTruthy();
  });

  it('handles SUBMITTED, RESUBMITTED, IN_REVIEW, EDITING, and CANCELLED transitions cleanly', () => {
    const submitted = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.SUBMITTED,
      dossier: { ...baseDossier, status: DossierStatus.SUBMITTED },
      estimate: { ...baseEstimate, status: EstimateStatus.SUBMITTED, approvedAt: undefined },
    });
    expect(submitted.current).toBe(1);
    expect(submitted.items[1].title).toBe('Đã gửi điều hành');
    expect(submitted.items[1].status).toBe('process');

    const resubmitted = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.RESUBMITTED,
      dossier: { ...baseDossier, status: DossierStatus.RESUBMITTED },
      estimate: { ...baseEstimate, status: EstimateStatus.SUBMITTED, approvedAt: undefined },
      workflowHistory: [
        { action: 'RESUBMIT', createdAt: '2026-12-13T08:15:00.000Z' },
      ],
    });
    expect(resubmitted.current).toBe(1);
    expect(resubmitted.items[1].title).toBe('Đã gửi lại');
    expect(resubmitted.items[1].status).toBe('process');
    expect(resubmitted.items[1].content).not.toBe(submitted.items[1].content);

    const inReview = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.IN_REVIEW,
      currentEstimate: { ...baseEstimate, status: EstimateStatus.IN_REVIEW, approvedAt: undefined },
      workflowHistory: [
        { action: 'START_REVIEW', createdAt: '2026-12-13T10:00:00.000Z' },
      ],
    });
    expect(inReview.current).toBe(1);
    expect(inReview.items[1].title).toBe('Đang xem xét');
    expect(inReview.items[1].status).toBe('process');

    const editing = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.EDITING,
      dossier: { ...baseDossier, status: DossierStatus.EDITING },
    });
    expect(editing.current).toBe(1);
    expect(editing.items[1].title).toBe('Đang sửa');

    const cancelledAfterNeedChanges = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.CANCELLED,
      dossier: { ...baseDossier, status: DossierStatus.CANCELLED },
      workflowHistory: [
        { action: 'REQUEST_CHANGES', createdAt: '2026-12-12T09:00:00.000Z' },
      ],
    });
    expect(cancelledAfterNeedChanges.current).toBe(1);
    expect(cancelledAfterNeedChanges.items[0].status).toBe('finish');
    expect(cancelledAfterNeedChanges.items[1].title).toBe('Đã hủy');
    expect(cancelledAfterNeedChanges.items[1].status).toBe('error');

    const cancelledBeforeSubmit = buildDossierWorkflowSteps({
      dossierStatus: DossierStatus.CANCELLED,
      dossier: { ...baseDossier, status: DossierStatus.CANCELLED },
    });
    expect(cancelledBeforeSubmit.current).toBe(0);
    expect(cancelledBeforeSubmit.items[0].title).toBe('Đã hủy');
    expect(cancelledBeforeSubmit.items[0].status).toBe('error');
  });

  it('renders Empty fallback only when neither dossier nor estimate data exists', () => {
    render(
      <DossierStepsCard
        meta={getDossierStatusMeta(undefined)}
      />,
    );

    expect(screen.getByText('Hồ sơ chưa có dữ liệu')).toBeInTheDocument();
  });
});
