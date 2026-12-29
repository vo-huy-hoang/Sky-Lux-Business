import { fetchAllMatchingDossiers } from '@/app/main/tasks/components/calendar/useCalendarState';
import { dossiersService } from '@/services/dossiers.service';

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: { getDossiers: jest.fn() },
}));

describe('calendar dossier pagination', () => {
  beforeEach(() => jest.clearAllMocks());

  it('loads subsequent pages in bounded batches and preserves page order', async () => {
    let inFlight = 0;
    let peak = 0;
    const getDossiers = jest.mocked(dossiersService.getDossiers);
    getDossiers.mockImplementation(async ({ page } = {}) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      return { data: [{ id: `dossier-${page}` }], meta: { totalPages: 6 } } as never;
    });

    const signal = new AbortController().signal;
    const dossiers = await fetchAllMatchingDossiers({}, signal);
    expect(dossiers.map((dossier) => dossier.id)).toEqual(
      [1, 2, 3, 4, 5, 6].map((page) => `dossier-${page}`),
    );
    expect(peak).toBe(3);
    expect(getDossiers).toHaveBeenCalledTimes(6);
    expect(getDossiers).toHaveBeenLastCalledWith({ page: 6, limit: 100 }, { signal });
  });

  it('keeps the calendar limit of 20 pages', async () => {
    const getDossiers = jest.mocked(dossiersService.getDossiers);
    getDossiers.mockResolvedValue({ data: [], meta: { totalPages: 40 } } as never);
    await fetchAllMatchingDossiers({});
    expect(getDossiers).toHaveBeenCalledTimes(20);
  });
});
