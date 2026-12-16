import { http } from '@/lib/http-transport';
import { tasksService } from '@/services/tasks.service';

jest.mock('@/lib/http-transport', () => ({
  http: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
    getPaginated: jest.fn(),
  },
}));

describe('tasksService HTTP envelope unwrapping', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('unwraps { data, meta } envelopes returned by apiClient for single-item and checklist task endpoints', async () => {
    const taskPayload = {
      id: 'task-1',
      title: 'Gọi khách doanh nghiệp',
      status: 'TODO',
      kpiTargetId: 'kpi-1',
    };

    (http.get as jest.Mock).mockResolvedValueOnce({ data: taskPayload, meta: {} });
    (http.post as jest.Mock).mockResolvedValueOnce({ data: taskPayload, meta: {} });
    (http.patch as jest.Mock).mockResolvedValueOnce({
      data: { ...taskPayload, kpiTargetId: 'kpi-2' },
      meta: {},
    });
    (http.post as jest.Mock).mockResolvedValueOnce({
      data: { ...taskPayload, status: 'COMPLETED' },
      meta: {},
    });
    (http.get as jest.Mock).mockResolvedValueOnce({
      data: [{ id: 'item-1', title: 'Checklist 1', isCompleted: true }],
      meta: {},
    });

    const fetched = await tasksService.getTask('task-1');
    const created = await tasksService.createTask({ title: 'Gọi khách doanh nghiệp' });
    const updated = await tasksService.updateTask('task-1', { kpiTargetId: 'kpi-2' });
    const completed = await tasksService.completeTask('task-1', { comment: 'Xong' });
    const checklist = await tasksService.getChecklist('task-1');

    expect(fetched.id).toBe('task-1');
    expect(created.id).toBe('task-1');
    expect(updated.kpiTargetId).toBe('kpi-2');
    expect(completed.status).toBe('COMPLETED');
    expect(Array.isArray(checklist)).toBe(true);
    expect(checklist[0].id).toBe('item-1');
  });
});
