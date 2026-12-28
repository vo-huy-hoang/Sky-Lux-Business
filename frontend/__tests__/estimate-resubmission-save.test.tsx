import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEstimateEditorState } from '@/components/dossiers/edit-import/hooks/useEstimateEditorState';
import { estimatesService } from '@/services/estimates.service';
import { workflowService } from '@/services/workflow.service';
import { EstimateStatus } from '@/types/estimate';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('antd', () => ({
  App: {
    useApp: () => ({
      message: { success: jest.fn(), error: jest.fn(), info: jest.fn() },
    }),
  },
}));
jest.mock('@/services/estimates.service', () => ({
  estimatesService: { updateEstimate: jest.fn() },
}));
jest.mock('@/services/workflow.service', () => ({
  workflowService: { resubmit: jest.fn(), submit: jest.fn() },
}));

describe('saving supplier changes after a request for changes', () => {
  it.each([
    {
      action: 'Lưu thay đổi',
      options: { navigateBack: true },
      resubmit: false,
    },
    {
      action: 'Lưu & Gửi duyệt',
      options: { workflowAction: 'RESUBMIT' as const, navigateBack: true },
      resubmit: true,
    },
  ])(
    '$action saves the supplier without sending a workflow status',
    async ({ options, resubmit }) => {
      const client = new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      });
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
      jest
        .mocked(estimatesService.updateEstimate)
        .mockResolvedValue({ id: 'estimate-1' } as any);
      const { result } = renderHook(
        () =>
          useEstimateEditorState({
            dossierId: 'dossier-1',
            dossier: { status: 'NEED_CHANGES' },
            latestEstimateItem: {
              id: 'estimate-1',
              status: EstimateStatus.NEED_CHANGES,
            },
            estimate: {
              revenueLines: [],
              costLines: [
                {
                  id: 'cost-1',
                  description: 'Khách sạn',
                  quantity: 1,
                  multiplier: 1,
                  unitPrice: 100,
                  vatRate: 0,
                },
              ],
            },
            canOperate: false,
          }),
        { wrapper },
      );

      act(() =>
        result.current.handleCostCellChange('cost-1', {
          supplierId: 'supplier-1',
          supplierName: 'Khách sạn A',
        }),
      );
      await act(async () => {
        await result.current.saveMutation.mutateAsync(options);
      });

      const [id, payload] = jest.mocked(estimatesService.updateEstimate).mock
        .calls[0];
      expect(id).toBe('estimate-1');
      expect(payload).not.toHaveProperty('status');
      expect(payload.costLines).toEqual([
        expect.objectContaining({
          id: 'cost-1',
          supplierId: 'supplier-1',
        }),
      ]);
      if (resubmit) {
        expect(workflowService.resubmit).toHaveBeenCalledWith('dossier-1');
        expect(
          jest.mocked(estimatesService.updateEstimate).mock
            .invocationCallOrder[0],
        ).toBeLessThan(
          jest.mocked(workflowService.resubmit).mock.invocationCallOrder[0],
        );
      } else {
        expect(workflowService.resubmit).not.toHaveBeenCalled();
      }
      client.clear();
    },
  );
});
