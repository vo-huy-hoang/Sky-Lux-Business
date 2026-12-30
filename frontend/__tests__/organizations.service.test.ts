import { act, renderHook, waitFor } from '@testing-library/react';
import { organizationsService } from '@/services/organizations.service';
import {
  useOrganizationProfile,
  useOrganizationSettings,
  useUpdateOrganizationProfile,
  useUpdateOrganizationSetting,
} from '@/hooks/organizations';
import { queryKeys } from '@/lib/query-keys';
import {
  createHookWrapper,
  FakeHttpTransport,
  installFakeHttpTransport,
} from './test-utils';

describe('OrganizationsService & Hooks (HttpTransport Seam Integration)', () => {
  let transport: FakeHttpTransport;
  let restoreTransport: () => void;

  const mockOrg = {
    id: 'org-1',
    name: 'SkyLux Travel',
    code: 'SKYLUX',
    slug: 'skylux',
    currency: 'VND',
  };

  beforeEach(() => {
    const installed = installFakeHttpTransport();
    transport = installed.transport;
    restoreTransport = installed.restore;
  });

  afterEach(() => {
    restoreTransport();
  });

  it('exercises organization profile, settings map, and CRUD endpoints via HttpTransport', async () => {
    const controller = new AbortController();
    const settings = { 'import.encoding': 'UTF-8' };

    transport
      .on('GET', '/organization/all', () => [mockOrg])
      .on('POST', '/organization', ({ data }) => ({
        ...mockOrg,
        ...(data as Record<string, unknown>),
      }))
      .on('PATCH', '/organization/org-1', ({ data }) => ({
        ...mockOrg,
        ...(data as Record<string, unknown>),
      }))
      .on('DELETE', '/organization/org-1', () => ({
        deleted: true,
        id: 'org-1',
      }))
      .on('GET', '/organization/settings', () => settings)
      .on('GET', '/organization/branding', () => ({
        name: mockOrg.name,
        logoUrl: null,
      }))
      .on('PUT', '/organization/settings/import.encoding', ({ data }) => ({
        key: 'import.encoding',
        ...(data as Record<string, unknown>),
      }));

    expect(
      await organizationsService.getBranding({ signal: controller.signal }),
    ).toEqual({
      name: mockOrg.name,
      logoUrl: null,
    });
    expect(transport.get).toHaveBeenCalledWith('/organization/branding', {
      signal: controller.signal,
    });

    expect(
      await organizationsService.listOrganizations({ signal: controller.signal }),
    ).toEqual([mockOrg]);

    expect(
      await organizationsService.getSettings({ signal: controller.signal }),
    ).toEqual(settings);
    expect(transport.get).toHaveBeenCalledWith('/organization/settings', {
      signal: controller.signal,
    });

    await organizationsService.createOrganization({
      name: 'Branch 2',
      code: 'BR2',
      slug: 'br2',
    });
    expect(transport.post).toHaveBeenCalledWith(
      '/organization',
      { name: 'Branch 2', code: 'BR2', slug: 'br2' },
      undefined,
    );

    await organizationsService.updateOrganization('org-1', {
      name: 'SkyLux Updated',
    });
    expect(transport.patch).toHaveBeenCalledWith(
      '/organization/org-1',
      { name: 'SkyLux Updated' },
      undefined,
    );

    await organizationsService.deleteOrganization('org-1');
    expect(transport.delete).toHaveBeenCalledWith(
      '/organization/org-1',
      undefined,
    );

    await organizationsService.updateSetting('import.encoding', 'UTF-16');
    expect(transport.put).toHaveBeenCalledWith(
      '/organization/settings/import.encoding',
      { value: 'UTF-16' },
      undefined,
    );
  });

  it('integrates organization profile & settings hooks with TestProviders and invalidates caches', async () => {
    const { Wrapper, queryClient } = createHookWrapper({ transport });
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

    transport
      .on('GET', '/organization', () => mockOrg)
      .on('PATCH', '/organization', ({ data }) => ({
        ...mockOrg,
        ...(data as Record<string, unknown>),
      }))
      .on('GET', '/organization/settings', () => ({
        'import.encoding': 'UTF-8',
      }))
      .on('PUT', '/organization/settings/import.encoding', () => ({
        key: 'import.encoding',
        value: 'UTF-16',
      }));

    const { result: profileHook } = renderHook(() => useOrganizationProfile(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(profileHook.current.isSuccess).toBe(true));
    expect(profileHook.current.data).toEqual(mockOrg);

    const { result: settingsHook } = renderHook(
      () => useOrganizationSettings(),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(settingsHook.current.isSuccess).toBe(true));
    expect(settingsHook.current.data).toEqual({ 'import.encoding': 'UTF-8' });

    const { result: updateProfileHook } = renderHook(
      () => useUpdateOrganizationProfile(),
      { wrapper: Wrapper },
    );
    await act(async () => {
      await updateProfileHook.current.mutateAsync({ name: 'New Org Name' });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.organizations.profile(),
    });

    const { result: updateSettingHook } = renderHook(
      () => useUpdateOrganizationSetting(),
      { wrapper: Wrapper },
    );
    await act(async () => {
      await updateSettingHook.current.mutateAsync({
        key: 'import.encoding',
        value: 'UTF-16',
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.organizations.settings(),
    });
  });
});
