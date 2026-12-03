import { act, renderHook, waitFor } from '@testing-library/react';
import { documentsService } from '@/services/documents.service';
import {
  documentKeys,
  useCreateDocumentVersion,
  useDeleteDocument,
  useDocumentDetail,
  useDocumentDownloadUrl,
  useDocumentVersions,
  useDossierDocuments,
  useUploadDossierDocument,
} from '@/hooks/documents';
import { queryKeys } from '@/lib/query-keys';
import {
  createHookWrapper,
  FakeHttpTransport,
  installFakeHttpTransport,
} from './test-utils';

describe('DocumentsService & Hooks (HttpTransport Seam Integration)', () => {
  const dossierId = 'dossier-uuid-123';
  const docId = 'doc-uuid-456';
  let transport: FakeHttpTransport;
  let restoreTransport: () => void;

  const mockDocItem = {
    id: docId,
    organizationId: 'org-uuid',
    dossierId,
    originalName: 'hop-dong-tour.pdf',
    mimeType: 'application/pdf',
    fileSize: 102400,
    versionNo: 1,
    createdAt: '2026-08-30T00:00:00.000Z',
    updatedAt: '2026-08-30T00:00:00.000Z',
  };

  beforeEach(() => {
    const installed = installFakeHttpTransport();
    transport = installed.transport;
    restoreTransport = installed.restore;
  });

  afterEach(() => {
    restoreTransport();
  });

  it('normalizes legacy document and version list shapes via HttpTransport.getPaginated', async () => {
    transport
      .on('GET', `/dossiers/${dossierId}/documents`, () => ({
        items: [mockDocItem],
        total: 1,
        page: 1,
        limit: 10,
      }))
      .on('GET', `/documents/${docId}/versions`, () => [
        {
          id: 'ver-1',
          organizationId: 'org-uuid',
          documentId: docId,
          versionNo: 1,
          fileSize: 102400,
          createdAt: '2026-08-30T00:00:00.000Z',
          updatedAt: '2026-08-30T00:00:00.000Z',
        },
      ]);

    const docs = await documentsService.getDossierDocuments(dossierId, {
      page: 1,
      limit: 10,
      search: 'hop-dong',
    });
    expect(docs).toEqual({
      data: [mockDocItem],
      meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    });

    const versions = await documentsService.getDocumentVersions(docId);
    expect(versions.data).toHaveLength(1);
    expect(versions.meta.total).toBe(1);
  });

  it('builds FormData with exact fields for uploadDossierDocument and createDocumentVersion', async () => {
    transport
      .on('POST', `/dossiers/${dossierId}/documents`, () => mockDocItem)
      .on('POST', `/documents/${docId}/versions`, () => ({
        ...mockDocItem,
        versionNo: 2,
      }));

    const file = new File(['dummy content'], 'hop-dong-tour.pdf', {
      type: 'application/pdf',
    });

    await documentsService.uploadDossierDocument(dossierId, {
      file,
      documentTypeId: 'type-uuid-1',
      estimateId: 'est-uuid-1',
      changeNote: 'Ký kết hợp đồng',
    });

    const uploadCall = transport.calls.find(
      (c) => c.method === 'POST' && c.url === `/dossiers/${dossierId}/documents`,
    );
    expect(uploadCall?.options).toEqual({
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const uploadForm = uploadCall?.data as FormData;
    expect(uploadForm).toBeInstanceOf(FormData);
    expect(uploadForm.get('file')).toBe(file);
    expect(uploadForm.get('documentTypeId')).toBe('type-uuid-1');
    expect(uploadForm.get('estimateId')).toBe('est-uuid-1');
    expect(uploadForm.get('changeNote')).toBe('Ký kết hợp đồng');

    const v2File = new File(['new content'], 'hop-dong-v2.pdf', {
      type: 'application/pdf',
    });
    const updated = await documentsService.createDocumentVersion(docId, {
      file: v2File,
      changeNote: 'Cập nhật phụ lục tour',
    });
    expect(updated.versionNo).toBe(2);

    const versionCall = transport.calls.find(
      (c) => c.method === 'POST' && c.url === `/documents/${docId}/versions`,
    );
    const versionForm = versionCall?.data as FormData;
    expect(versionForm.get('file')).toBe(v2File);
    expect(versionForm.get('changeNote')).toBe('Cập nhật phụ lục tour');
    expect(versionForm.get('documentTypeId')).toBeNull();
  });

  it('integrates document hooks with TestProviders and invalidates dossier + document cache keys', async () => {
    const { Wrapper, queryClient } = createHookWrapper({ transport });
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

    transport
      .on('GET', `/dossiers/${dossierId}/documents`, () => ({
        data: [mockDocItem],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }))
      .on('GET', `/documents/${docId}`, () => mockDocItem)
      .on('GET', `/documents/${docId}/download-url`, () => ({
        downloadUrl: 'https://cdn.example.com/file.pdf',
        originalName: 'hop-dong-tour.pdf',
        mimeType: 'application/pdf',
        fileSize: 102400,
        versionNo: 1,
        expiresIn: 3600,
      }))
      .on('GET', `/documents/${docId}/versions`, () => ({
        data: [{ id: 'ver-1', versionNo: 1 }],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }))
      .on('POST', `/dossiers/${dossierId}/documents`, () => mockDocItem)
      .on('POST', `/documents/${docId}/versions`, () => ({
        ...mockDocItem,
        versionNo: 2,
      }))
      .on('DELETE', `/documents/${docId}`, () => ({ deleted: true }));

    const { result: listHook } = renderHook(
      () => useDossierDocuments(dossierId, { page: 1, limit: 10 }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(listHook.current.isSuccess).toBe(true));
    expect(listHook.current.data?.data).toEqual([mockDocItem]);

    const { result: detailHook } = renderHook(() => useDocumentDetail(docId), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(detailHook.current.isSuccess).toBe(true));

    const { result: urlHook } = renderHook(
      () => useDocumentDownloadUrl(docId, { versionNo: 1 }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(urlHook.current.isSuccess).toBe(true));
    expect(urlHook.current.data?.downloadUrl).toBe(
      'https://cdn.example.com/file.pdf',
    );

    const { result: versionsHook } = renderHook(
      () => useDocumentVersions(docId),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(versionsHook.current.isSuccess).toBe(true));
    expect(versionsHook.current.data?.data).toHaveLength(1);

    const file = new File(['test'], 'hop-dong.pdf', { type: 'application/pdf' });
    const { result: uploadHook } = renderHook(
      () => useUploadDossierDocument(),
      { wrapper: Wrapper },
    );
    await act(async () => {
      await uploadHook.current.mutateAsync({
        dossierId,
        payload: { file, changeNote: 'Initial upload' },
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: documentKeys.dossierList(dossierId),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dossiers.detail(dossierId),
    });

    const { result: versionHook } = renderHook(
      () => useCreateDocumentVersion(),
      { wrapper: Wrapper },
    );
    await act(async () => {
      await versionHook.current.mutateAsync({
        id: docId,
        dossierId,
        payload: { file, changeNote: 'V2' },
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: documentKeys.versions(docId),
    });

    const { result: deleteHook } = renderHook(() => useDeleteDocument(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await deleteHook.current.mutateAsync({ id: docId, dossierId });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: documentKeys.all,
    });
  });
});
