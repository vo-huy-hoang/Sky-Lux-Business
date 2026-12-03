import { HttpTransport, normalizePaginatedResponse, IHttpTransport } from '@/lib/http-transport';
import { AxiosInstance } from 'axios';

describe('HttpTransport Adapter & PaginatedResponse Normalization (Ticket 03)', () => {
  let mockAxios: jest.Mocked<AxiosInstance>;
  let transport: IHttpTransport;

  beforeEach(() => {
    mockAxios = {
      get: jest.fn(),
      post: jest.fn(),
      patch: jest.fn(),
      put: jest.fn(),
      delete: jest.fn(),
    } as unknown as jest.Mocked<AxiosInstance>;

    transport = new HttpTransport(mockAxios);
  });

  describe('1. CRUD Delegation & Zero <any, T> Typing', () => {
    it('delegates GET requests and passes options cleanly', async () => {
      const mockResult = { id: 'cust-1', name: 'Acme Corp' };
      mockAxios.get.mockResolvedValueOnce(mockResult);

      const controller = new AbortController();
      const res = await transport.get<typeof mockResult>('/customers/cust-1', {
        signal: controller.signal,
        params: { details: true },
      });

      expect(res).toEqual(mockResult);
      expect(mockAxios.get).toHaveBeenCalledWith('/customers/cust-1', {
        signal: controller.signal,
        params: { details: true },
      });
    });

    it('delegates GET without options with a single url argument', async () => {
      mockAxios.get.mockResolvedValueOnce({ status: 'ok' });

      await transport.get('/health');
      expect(mockAxios.get).toHaveBeenCalledWith('/health');
    });

    it('delegates POST requests with payload and options', async () => {
      const payload = { name: 'New Supplier' };
      const response = { id: 'sup-1', ...payload };
      mockAxios.post.mockResolvedValueOnce(response);

      const controller = new AbortController();
      const res = await transport.post<typeof response>('/suppliers', payload, {
        signal: controller.signal,
      });

      expect(res).toEqual(response);
      expect(mockAxios.post).toHaveBeenCalledWith('/suppliers', payload, {
        signal: controller.signal,
      });
    });

    it('delegates PATCH requests', async () => {
      const payload = { title: 'Updated' };
      mockAxios.patch.mockResolvedValueOnce({ id: 'd-1', ...payload });

      const res = await transport.patch('/dossiers/d-1', payload);
      expect(res).toEqual({ id: 'd-1', ...payload });
      expect(mockAxios.patch).toHaveBeenCalledWith('/dossiers/d-1', payload);
    });

    it('delegates PUT requests', async () => {
      const payload = { roleIds: ['r-1', 'r-2'] };
      mockAxios.put.mockResolvedValueOnce({ success: true });

      const res = await transport.put('/users/u-1/roles', payload);
      expect(res).toEqual({ success: true });
      expect(mockAxios.put).toHaveBeenCalledWith('/users/u-1/roles', payload);
    });

    it('delegates DELETE requests', async () => {
      mockAxios.delete.mockResolvedValueOnce({ deleted: true });

      const res = await transport.delete('/customers/c-1');
      expect(res).toEqual({ deleted: true });
      expect(mockAxios.delete).toHaveBeenCalledWith('/customers/c-1');
    });

    it('forwards responseType (e.g. blob for reports export)', async () => {
      const mockBlob = new Blob(['data']);
      mockAxios.post.mockResolvedValueOnce(mockBlob);

      const res = await transport.post<Blob>('/reports/export', { type: 'revenue' }, {
        responseType: 'blob',
      });

      expect(res).toEqual(mockBlob);
      expect(mockAxios.post).toHaveBeenCalledWith('/reports/export', { type: 'revenue' }, {
        responseType: 'blob',
      });
    });
  });

  describe('2. normalizePaginatedResponse & getPaginated Normalization', () => {
    it('normalizes already-canonical { data, meta } payload', () => {
      const canonical = {
        data: [{ id: '1' }, { id: '2' }],
        meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      };
      expect(normalizePaginatedResponse(canonical)).toEqual(canonical);
    });

    it('normalizes legacy { items, total, page, limit } payload', () => {
      const legacy = {
        items: [{ id: '1' }, { id: '2' }],
        total: 55,
        page: 2,
        limit: 10,
      };

      const normalized = normalizePaginatedResponse<{ id: string }>(legacy);
      expect(normalized).toEqual({
        data: [{ id: '1' }, { id: '2' }],
        meta: {
          page: 2,
          pageSize: 10,
          total: 55,
          totalPages: 6,
        },
      });
    });

    it('normalizes legacy { rows, count } payload', () => {
      const legacy = {
        rows: [{ id: 'a' }],
        count: 1,
      };

      const normalized = normalizePaginatedResponse<{ id: string }>(legacy);
      expect(normalized).toEqual({
        data: [{ id: 'a' }],
        meta: {
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1,
        },
      });
    });

    it('normalizes a raw Array response', () => {
      const rawList = [{ id: 'item-1' }, { id: 'item-2' }, { id: 'item-3' }];
      const normalized = normalizePaginatedResponse<{ id: string }>(rawList);

      expect(normalized).toEqual({
        data: rawList,
        meta: {
          page: 1,
          pageSize: 3,
          total: 3,
          totalPages: 1,
        },
      });
    });

    it('handles null / undefined / empty payload gracefully', () => {
      const emptyFromNull = normalizePaginatedResponse(null);
      expect(emptyFromNull).toEqual({
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      });

      const emptyFromUndefined = normalizePaginatedResponse(undefined);
      expect(emptyFromUndefined).toEqual({
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      });
    });

    it('getPaginated normalizes via the transport method', async () => {
      mockAxios.get.mockResolvedValueOnce({
        items: [{ id: 't-1', name: 'Task 1' }],
        total: 1,
      });

      const res = await transport.getPaginated<{ id: string; name: string }>('/tasks');

      expect(res.data).toEqual([{ id: 't-1', name: 'Task 1' }]);
      expect(res.meta.total).toBe(1);
      expect(res.meta.totalPages).toBe(1);
    });
  });

  describe('3. Error Propagation', () => {
    it('propagates network or HTTP errors with original properties intact', async () => {
      const networkError = new Error('Network Error');
      (networkError as any).status = 500;
      mockAxios.get.mockRejectedValueOnce(networkError);

      await expect(transport.get('/customers')).rejects.toThrow('Network Error');
    });

    it('forwards AbortSignal cancellation errors', async () => {
      const cancelError = new Error('canceled');
      cancelError.name = 'CanceledError';
      mockAxios.get.mockRejectedValueOnce(cancelError);

      const controller = new AbortController();
      controller.abort();

      await expect(
        transport.get('/reports', { signal: controller.signal }),
      ).rejects.toThrow('canceled');
    });
  });
});
