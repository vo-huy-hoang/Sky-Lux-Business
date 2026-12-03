import { act, renderHook, waitFor } from '@testing-library/react';
import { workflowService } from '@/services/workflow.service';
import {
  useApprovals,
  useApproveDossier,
  useCompleteDossier,
  useLockDossier,
  useRequestChangesDossier,
  useResubmitDossier,
  useReturnToOperationsDossier,
  useStartReviewDossier,
  useSubmitDossier,
  useWorkflowHistory,
} from '@/hooks/workflow';
import { queryKeys } from '@/lib/query-keys';
import {
  createHookWrapper,
  FakeHttpTransport,
  installFakeHttpTransport,
} from './test-utils';

describe('WorkflowService & Hooks (HttpTransport Seam Integration)', () => {
  const dossierId = 'dossier-uuid-123';
  let transport: FakeHttpTransport;
  let restoreTransport: () => void;

  const mockActionResult = {
    data: {
      id: dossierId,
      code: 'DOS-2026-001',
      status: 'SUBMITTED',
      createdAt: '2026-08-24T00:00:00.000Z',
      updatedAt: '2026-08-24T00:00:00.000Z',
    },
    meta: {},
  };

  beforeEach(() => {
    const installed = installFakeHttpTransport();
    transport = installed.transport;
    restoreTransport = installed.restore;
  });

  afterEach(() => {
    restoreTransport();
  });

  it('sends default empty body {} when optional payload is omitted and forwards AbortSignal on reads', async () => {
    const controller = new AbortController();
    transport
      .on('POST', `/dossiers/${dossierId}/submit`, () => mockActionResult)
      .on('POST', `/dossiers/${dossierId}/return-to-operations`, () => mockActionResult)
      .on('GET', `/dossiers/${dossierId}/workflow-history`, () => ({
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      }))
      .on('GET', `/dossiers/${dossierId}/approvals`, () => ({
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      }));

    await workflowService.submit(dossierId);
    expect(transport.post).toHaveBeenCalledWith(
      `/dossiers/${dossierId}/submit`,
      {},
      undefined,
    );

    await workflowService.returnToOperations(dossierId, {
      note: 'Return to ops',
    });
    expect(transport.post).toHaveBeenCalledWith(
      `/dossiers/${dossierId}/return-to-operations`,
      { note: 'Return to ops' },
      undefined,
    );

    await workflowService.getWorkflowHistory(
      dossierId,
      { page: 1, pageSize: 20 },
      { signal: controller.signal },
    );
    expect(transport.get).toHaveBeenCalledWith(
      `/dossiers/${dossierId}/workflow-history`,
      { params: { page: 1, pageSize: 20 }, signal: controller.signal },
    );

    await workflowService.getApprovals(
      dossierId,
      { page: 1, pageSize: 20, status: 'PENDING' },
      { signal: controller.signal },
    );
    expect(transport.get).toHaveBeenCalledWith(
      `/dossiers/${dossierId}/approvals`,
      {
        params: { page: 1, pageSize: 20, status: 'PENDING' },
        signal: controller.signal,
      },
    );
  });

  it('integrates workflow queries and all state-transition mutations with cache invalidation', async () => {
    const { Wrapper, queryClient } = createHookWrapper({ transport });
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

    transport
      .on('GET', `/dossiers/${dossierId}/workflow-history`, () => ({
        data: [{ id: 'h1', action: 'SUBMIT' }],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }))
      .on('GET', `/dossiers/${dossierId}/approvals`, () => ({
        data: [{ id: 'a1', status: 'PENDING' }],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }))
      .on('POST', new RegExp(`^/dossiers/${dossierId}/`), () => mockActionResult);

    const { result: historyHook } = renderHook(
      () => useWorkflowHistory(dossierId, { page: 1 }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(historyHook.current.isSuccess).toBe(true));
    expect(historyHook.current.data?.data).toHaveLength(1);

    const { result: approvalsHook } = renderHook(
      () => useApprovals(dossierId, { status: 'PENDING' }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(approvalsHook.current.isSuccess).toBe(true));
    expect(approvalsHook.current.data?.data).toHaveLength(1);

    const transitions = [
      { hook: useSubmitDossier, path: 'submit', note: 'Submit' },
      { hook: useStartReviewDossier, path: 'start-review', note: 'Review' },
      {
        hook: useReturnToOperationsDossier,
        path: 'return-to-operations',
        note: 'Return',
      },
      { hook: useRequestChangesDossier, path: 'request-changes', note: 'Fix' },
      { hook: useResubmitDossier, path: 'resubmit', note: 'Resubmit' },
      { hook: useApproveDossier, path: 'approve', note: 'Approve' },
      { hook: useCompleteDossier, path: 'complete', note: 'Complete' },
      { hook: useLockDossier, path: 'lock', note: 'Lock' },
    ];

    for (const { hook, path, note } of transitions) {
      invalidateSpy.mockClear();
      const { result } = renderHook(() => hook(), { wrapper: Wrapper });
      await act(async () => {
        await result.current.mutateAsync({ dossierId, data: { note } });
      });
      expect(transport.post).toHaveBeenCalledWith(
        `/dossiers/${dossierId}/${path}`,
        { note },
        undefined,
      );
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.dossiers.detail(dossierId),
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.dossiers.all,
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.approvals.all,
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.dashboards.all,
      });
    }
  });
});
