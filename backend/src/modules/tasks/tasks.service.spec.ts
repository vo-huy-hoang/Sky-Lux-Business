import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { TasksService } from './tasks.service';
import { Task } from './entities/task.entity';
import { TaskChecklistItem } from './entities/task-checklist-item.entity';
import { KpiTarget } from '../kpis/entities/kpi-target.entity';
import { KpisService } from '../kpis/kpis.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { ATTACHMENT_ENTITY_TYPES } from '../attachments/attachments.constants';
import { DossiersService } from '../dossiers/dossiers.service';
import { PaginatedResponse } from '../../common/interfaces/api-response.interface';
import { NotificationsService } from '../notifications/notifications.service';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { QueryTaskDto } from './dto/query-task.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TaskStatus } from '../../common/enums';
import { RedisService } from '../../common/redis/redis.service';
import { DataSource } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';

describe('TasksService', () => {
  let service: TasksService;
  let taskRepository: jest.Mocked<Repository<Task>>;
  let kpiTargetRepository: { findOne: jest.Mock };
  let kpisService: { recordTaskLinkedCompletion: jest.Mock };
  let checklistItemRepository: jest.Mocked<Repository<TaskChecklistItem>>;
  let dossiersService: jest.Mocked<DossiersService>;
  let dossierAccessPolicy: jest.Mocked<DossierAccessPolicyService>;
  let notificationsService: any;
  let redisService: jest.Mocked<RedisService>;
  let dataSource: jest.Mocked<DataSource>;
  let attachmentsService: any;

  const mockUserPayload = {
    id: 'user-uuid',
    organizationId: 'org-uuid',
    permissions: ['task.manage'],
    roles: [],
  } as unknown as CurrentUserPayload;

  const mockTask = {
    id: 'task-uuid',
    title: 'Plan dossier items',
    organizationId: 'org-uuid',
    status: TaskStatus.TODO,
    progressPercent: 0,
    checklistItems: [],
  } as unknown as Task;

  const mockQueryBuilder = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn(),
  };

  const mockDossiersService = {
    findOne: jest.fn(),
  };

  const mockDossierAccessPolicy = {
    assertCanView: jest.fn(),
    canViewDossier: jest.fn(),
  };

  const mockRedisService = {
    get: jest.fn(),
    set: jest.fn(),
    delByPattern: jest.fn(),
  };

  const mockDataSource = {
    transaction: jest
      .fn()
      .mockImplementation((cb) => cb({ save: jest.fn((e) => e) })),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        {
          provide: getRepositoryToken(Task),
          useValue: {
            createQueryBuilder: jest.fn(() => mockQueryBuilder),
            findOne: jest.fn(),
            create: jest.fn((dto) => dto),
            save: jest.fn(),
            softRemove: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(TaskChecklistItem),
          useValue: {
            create: jest.fn((dto) => dto),
            delete: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(User),
          useValue: {
            findOne: jest
              .fn()
              .mockImplementation(({ where }: any) =>
                Promise.resolve({ id: where.id }),
              ),
          },
        },
        {
          provide: DossiersService,
          useValue: mockDossiersService,
        },
        {
          provide: NotificationsService,
          useValue: {
            notify: jest.fn().mockResolvedValue({}),
          },
        },
        {
          provide: RedisService,
          useValue: mockRedisService,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
        {
          provide: DossierAccessPolicyService,
          useValue: mockDossierAccessPolicy,
        },
        {
          provide: getRepositoryToken(KpiTarget),
          useValue: {
            findOne: jest.fn(),
          },
        },
        {
          provide: KpisService,
          useValue: {
            recordTaskLinkedCompletion: jest.fn().mockResolvedValue({}),
          },
        },
        {
          provide: AttachmentsService,
          useValue: {
            attachFiles: jest.fn().mockResolvedValue([]),
            findByEntities: jest.fn().mockResolvedValue(new Map()),
            mintSignedDownloadUrl: jest.fn(),
            softDeleteAttachment: jest.fn().mockResolvedValue(undefined),
            softDeleteByEntity: jest.fn().mockResolvedValue(undefined),
            rollbackAttachmentsByIds: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
    taskRepository = module.get(getRepositoryToken(Task));
    kpiTargetRepository = module.get(getRepositoryToken(KpiTarget));
    kpisService = module.get(KpisService);
    checklistItemRepository = module.get(getRepositoryToken(TaskChecklistItem));
    dossiersService = module.get(DossiersService);
    dossierAccessPolicy = module.get(DossierAccessPolicyService);
    notificationsService = module.get(NotificationsService);
    redisService = module.get(RedisService);
    dataSource = module.get(DataSource);
    attachmentsService = module.get(AttachmentsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return paginated tasks filtered by organizationId', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[mockTask], 1]);

      const result = await service.findAll(mockUserPayload, new QueryTaskDto());

      expect(taskRepository.createQueryBuilder).toHaveBeenCalledWith('task');
      expect(mockQueryBuilder.where).toHaveBeenCalledWith(
        'task.organizationId = :organizationId',
        { organizationId: 'org-uuid' },
      );
      expect(result.data).toBeDefined();
      expect(result.data.length).toBe(1);
      expect(result.meta.total).toEqual(1);
    });

    it('should throw NotFoundException if dossierId query is not accessible to user', async () => {
      dossierAccessPolicy.assertCanView.mockRejectedValue(
        new NotFoundException('Hồ sơ không tồn tại'),
      );

      await expect(
        service.findAll(mockUserPayload, {
          dossierId: 'unauthorized-dossier',
        } as QueryTaskDto),
      ).rejects.toThrow(NotFoundException);
      expect(dossierAccessPolicy.assertCanView).toHaveBeenCalledWith(
        mockUserPayload,
        'unauthorized-dossier',
      );
    });
  });

  describe('findOne', () => {
    it('should return task if found and authorized', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);

      const result = await service.findOne(mockUserPayload, 'task-uuid');

      expect(taskRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'task-uuid', organizationId: 'org-uuid' },
        relations: {
          dossier: true,
          assignee: true,
          checklistItems: true,
          kpiTarget: true,
        },
        order: {
          checklistItems: { sortOrder: 'ASC' },
        },
      });
      expect(result.data.id).toEqual(mockTask.id);
    });

    it('should sanitize dossier from response if user cannot view task dossier', async () => {
      const taskWithDossier = {
        ...mockTask,
        dossierId: 'hidden-dos-id',
        dossier: {
          id: 'hidden-dos-id',
          organizationId: 'org-uuid',
          code: 'TOUR-SECRET',
        },
      } as unknown as Task;
      taskRepository.findOne.mockResolvedValue(taskWithDossier);
      dossierAccessPolicy.canViewDossier.mockReturnValue(false);

      const result = await service.findOne(mockUserPayload, 'task-uuid');

      expect(result.data.dossierId).toBeUndefined();
      expect(result.data.dossier).toBeUndefined();
    });

    it('should throw NotFoundException if not found', async () => {
      taskRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(mockUserPayload, 'invalid-uuid'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should calculate initial progress from checklist items', async () => {
      dossiersService.findOne.mockResolvedValue({ id: 'dossier-uuid' } as any);
      taskRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const createDto: CreateTaskDto = {
        title: 'Do visa',
        dossierId: 'dossier-uuid',
        checklistItems: [
          { title: 'Subtask 1', isCompleted: true },
          { title: 'Subtask 2', isCompleted: false },
        ],
      };

      const result = await service.create(mockUserPayload, createDto);

      expect(dossiersService.findOne).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
        false,
      );
      expect(result.data.progressPercent).toEqual(50);
      expect(result.data.status).toEqual(TaskStatus.IN_PROGRESS);
      expect(redisService.delByPattern).toHaveBeenCalled();
    });

    it('should dispatch notification when task is assigned to another user', async () => {
      dossiersService.findOne.mockResolvedValue({ id: 'dossier-uuid' } as any);
      taskRepository.save.mockImplementation((entity) =>
        Promise.resolve({
          ...entity,
          id: 'task-1',
          assignedTo: 'other-user-uuid',
        } as any),
      );

      const createDto: CreateTaskDto = {
        title: 'Book Flight',
        assignedTo: 'other-user-uuid',
      };

      await service.create(mockUserPayload, createDto);

      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'other-user-uuid',
          type: 'TASK',
          title: expect.stringContaining('Book Flight'),
        }),
      );
    });
  });

  describe('update', () => {
    it('should sync checklist items and automatically complete task if all checked', async () => {
      const activeTask = {
        ...mockTask,
        checklistItems: [{ id: 'item-1', isCompleted: false } as any],
      };

      taskRepository.findOne.mockResolvedValue(activeTask);
      taskRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const updateDto: UpdateTaskDto = {
        checklistItems: [
          { id: 'item-1', title: 'Task updated', isCompleted: true },
          { title: 'Task new', isCompleted: true },
        ],
      };

      const result = await service.update(
        mockUserPayload,
        'task-uuid',
        updateDto,
      );

      expect(result.data.progressPercent).toEqual(100);
      expect(result.data.status).toEqual(TaskStatus.COMPLETED);
      expect(result.data.completedAt).toBeDefined();
    });
  });

  describe('remove', () => {
    it('should find and softRemove task', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      taskRepository.softRemove.mockResolvedValue(mockTask);

      await service.remove(mockUserPayload, 'task-uuid');

      expect(taskRepository.findOne).toHaveBeenCalled();
      expect(taskRepository.softRemove).toHaveBeenCalledWith(mockTask);
    });
  });

  describe('Ticket 06: Link Tasks to KPI Targets & Unified Completion Sync', () => {
    it('validates kpiTargetId tenant and assignee ownership on create, and rejects cross-user/unknown KPI links', async () => {
      kpiTargetRepository.findOne.mockResolvedValueOnce(null);
      await expect(
        service.create(mockUserPayload, {
          title: 'Tìm 5 khách DN',
          assignedTo: 'sales-1',
          kpiTargetId: 'kpi-missing',
        } as any),
      ).rejects.toThrow(BadRequestException);

      kpiTargetRepository.findOne.mockResolvedValueOnce({
        id: 'kpi-other',
        organizationId: 'org-uuid',
        userId: 'sales-2',
      });
      await expect(
        service.create(mockUserPayload, {
          title: 'Tìm 5 khách DN',
          assignedTo: 'sales-1',
          kpiTargetId: 'kpi-other',
        } as any),
      ).rejects.toThrow(BadRequestException);

      kpiTargetRepository.findOne.mockResolvedValueOnce({
        id: 'kpi-valid',
        organizationId: 'org-uuid',
        userId: 'sales-1',
      });
      taskRepository.save.mockImplementation((entity) =>
        Promise.resolve({ id: 'task-linked-1', ...entity } as any),
      );

      const created = await service.create(mockUserPayload, {
        title: 'Gửi danh sách 5 khách DN',
        assignedTo: 'sales-1',
        kpiTargetId: 'kpi-valid',
      });

      expect(created.data.kpiTargetId).toBe('kpi-valid');
    });

    it('syncs KpisService.recordTaskLinkedCompletion from completeTask, update(COMPLETED), and final checklist completion while remaining non-blocking on lock conflicts', async () => {
      const linkedTask = {
        id: 'task-kpi-1',
        title: 'Kết nối 2 đối tác TA',
        organizationId: 'org-uuid',
        assignedTo: 'user-uuid',
        status: TaskStatus.TODO,
        progressPercent: 0,
        kpiTargetId: 'kpi-target-1',
        checklistItems: [
          { id: 'chk-1', title: 'Gọi điện', isCompleted: false },
        ],
      } as any;

      // 1) completeTask triggers sync
      taskRepository.findOne.mockResolvedValueOnce({ ...linkedTask });
      taskRepository.save.mockImplementation((e) => Promise.resolve(e as any));
      await service.completeTask(mockUserPayload, 'task-kpi-1', {
        comment: 'Đã ký MOU',
      });
      expect(kpisService.recordTaskLinkedCompletion).toHaveBeenCalledWith(
        'org-uuid',
        'kpi-target-1',
        expect.objectContaining({ userId: 'user-uuid' }),
        {
          taskId: 'task-kpi-1',
          taskTitle: 'Kết nối 2 đối tác TA',
          note: 'Đã ký MOU',
        },
      );

      // 2) update(status: COMPLETED) triggers sync
      taskRepository.findOne.mockResolvedValueOnce({ ...linkedTask });
      await service.update(mockUserPayload, 'task-kpi-1', {
        status: TaskStatus.COMPLETED,
      });
      expect(kpisService.recordTaskLinkedCompletion).toHaveBeenCalledTimes(2);

      // 3) Completing final checklist item transitions status -> COMPLETED and triggers sync
      taskRepository.findOne.mockResolvedValueOnce({
        ...linkedTask,
        checklistItems: [
          { id: 'chk-1', title: 'Gọi điện', isCompleted: false },
        ],
      });
      await service.updateChecklistItem(
        mockUserPayload,
        'task-kpi-1',
        'chk-1',
        { isCompleted: true },
      );
      expect(kpisService.recordTaskLinkedCompletion).toHaveBeenCalledTimes(3);

      // 4) ConflictException from locked KPI does not fail completeTask
      taskRepository.findOne.mockResolvedValueOnce({ ...linkedTask });
      kpisService.recordTaskLinkedCompletion.mockRejectedValueOnce(
        new ConflictException('KPI đã khóa'),
      );
      const completedDespiteLock = await service.completeTask(
        mockUserPayload,
        'task-kpi-1',
        {},
      );
      expect(completedDespiteLock.data.status).toBe(TaskStatus.COMPLETED);

      // 5) Reject unassigning (assignedTo: null) while task keeps a linked KPI target
      taskRepository.findOne.mockResolvedValueOnce({ ...linkedTask });
      kpiTargetRepository.findOne.mockResolvedValueOnce({
        id: 'kpi-target-1',
        organizationId: 'org-uuid',
        userId: 'user-uuid',
      });
      await expect(
        service.update(mockUserPayload, 'task-kpi-1', {
          assignedTo: null as any,
        }),
      ).rejects.toThrow(BadRequestException);

      // 6) Persist completionNote on completeTask
      taskRepository.findOne.mockResolvedValueOnce({
        ...linkedTask,
        kpiTarget: {
          id: 'kpi-target-1',
          organizationId: 'org-uuid',
          metricCode: 'DATA_KHACH_HANG',
          periodType: 'MONTHLY',
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 5,
        },
      });
      const withNote = await service.completeTask(
        mockUserPayload,
        'task-kpi-1',
        {
          comment: 'Hoàn tất 5 data khách DN',
        },
      );
      expect(withNote.data.completionNote).toBe('Hoàn tất 5 data khách DN');

      // 7) Non-executive task creation defaults assignedTo to creator so it stays visible on personal board
      taskRepository.save.mockImplementationOnce((entity) =>
        Promise.resolve({ id: 'task-self-1', ...entity } as any),
      );
      const selfCreated = await service.create(
        {
          id: 'sales-self-1',
          organizationId: 'org-uuid',
          permissions: ['task.manage'],
          roles: ['SALES'],
        } as unknown as CurrentUserPayload,
        { title: 'Liên hệ khách cũ' },
      );
      expect(selfCreated.data.assignedTo).toBe('sales-self-1');
    });
  });

  describe('Ticket 03: Task report attachments & soft-delete cleanup', () => {
    it('hydrates attachments on findOne and delegates upload, delete, and signed download scoped to TASK', async () => {
      const sampleAtt = {
        id: 'att-task-1',
        entityType: ATTACHMENT_ENTITY_TYPES.TASK,
        entityId: 'task-uuid',
        originalName: 'bao-cao-ta.pptx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        fileSize: 4096,
        uploadedBy: 'user-uuid',
        createdAt: new Date('2026-12-14T00:00:00Z'),
      };

      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        checklistItems: [],
      });
      attachmentsService.findByEntities.mockResolvedValueOnce(
        new Map([['task-uuid', [sampleAtt]]]),
      );

      const detail = await service.findOne(mockUserPayload, 'task-uuid');
      expect(attachmentsService.findByEntities).toHaveBeenCalledWith(
        'org-uuid',
        ATTACHMENT_ENTITY_TYPES.TASK,
        ['task-uuid'],
      );
      expect(detail.data.attachments).toEqual([sampleAtt]);

      // Upload requires existing task before attachFiles
      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce(null);
      await expect(
        service.addAttachments(mockUserPayload, 'missing-task', [
          { originalname: 'a.pdf' } as any,
        ]),
      ).rejects.toThrow(NotFoundException);
      expect(attachmentsService.attachFiles).not.toHaveBeenCalled();

      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce(mockTask);
      attachmentsService.attachFiles.mockResolvedValueOnce([sampleAtt]);
      const added = await service.addAttachments(mockUserPayload, 'task-uuid', [
        { originalname: 'bao-cao-ta.pptx' } as any,
      ]);
      expect(attachmentsService.attachFiles).toHaveBeenCalledWith(
        'org-uuid',
        'user-uuid',
        ATTACHMENT_ENTITY_TYPES.TASK,
        'task-uuid',
        [{ originalname: 'bao-cao-ta.pptx' }],
      );
      expect(added.data).toEqual([sampleAtt]);

      // Delete & signed download URL delegate with TASK target binding
      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce(mockTask);
      await service.deleteAttachment(
        mockUserPayload,
        'task-uuid',
        'att-task-1',
      );
      expect(attachmentsService.softDeleteAttachment).toHaveBeenCalledWith(
        'org-uuid',
        'att-task-1',
        { entityType: ATTACHMENT_ENTITY_TYPES.TASK, entityId: 'task-uuid' },
      );

      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce(mockTask);
      attachmentsService.mintSignedDownloadUrl.mockResolvedValueOnce({
        downloadUrl: '/api/files/download?token=task-tok',
        expiresIn: 600,
        fileName: 'bao-cao-ta.pptx',
        mimeType: sampleAtt.mimeType,
      });
      const signed = await service.getAttachmentDownloadUrl(
        mockUserPayload,
        'task-uuid',
        'att-task-1',
      );
      expect(attachmentsService.mintSignedDownloadUrl).toHaveBeenCalledWith(
        'org-uuid',
        'att-task-1',
        [{ entityType: ATTACHMENT_ENTITY_TYPES.TASK, entityId: 'task-uuid' }],
      );
      expect(signed.downloadUrl).toBe('/api/files/download?token=task-tok');
    });

    it('supports optional files on completeTask, rolls back newly uploaded batch on save failure, and cleans up on remove', async () => {
      const mockFiles = [{ originalname: 'summary.pdf' }] as any;
      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        checklistItems: [],
      });
      attachmentsService.attachFiles.mockResolvedValueOnce([
        { id: 'att-new-1' },
      ]);
      (taskRepository.save as jest.Mock).mockRejectedValueOnce(
        new Error('Task DB write failed'),
      );

      await expect(
        service.completeTask(
          mockUserPayload,
          'task-uuid',
          { comment: 'Xong' },
          mockFiles,
        ),
      ).rejects.toThrow('Task DB write failed');
      expect(attachmentsService.rollbackAttachmentsByIds).toHaveBeenCalledWith(
        'org-uuid',
        ['att-new-1'],
      );

      // Soft-delete task removes linked attachments
      (taskRepository.findOne as jest.Mock).mockResolvedValue({
        ...mockTask,
        checklistItems: [],
      });
      (taskRepository.softRemove as jest.Mock).mockResolvedValueOnce(mockTask);
      await service.remove(mockUserPayload, 'task-uuid');
      expect(attachmentsService.softDeleteByEntity).toHaveBeenCalledWith(
        'org-uuid',
        ATTACHMENT_ENTITY_TYPES.TASK,
        'task-uuid',
      );
    });

    it('clears loaded kpiTarget relation when unlinking kpiTargetId: null via update', async () => {
      const linkedEntity = {
        ...mockTask,
        id: 'task-unlink-1',
        kpiTargetId: 'kpi-target-1',
        kpiTarget: {
          id: 'kpi-target-1',
          organizationId: 'org-uuid',
          metricCode: 'DOI_TAC_TA',
          periodType: 'MONTHLY',
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 5,
        },
        checklistItems: [],
      };
      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce(linkedEntity);
      (taskRepository.save as jest.Mock).mockImplementationOnce((entity) =>
        Promise.resolve(entity),
      );

      const res = await service.update(mockUserPayload, 'task-unlink-1', {
        kpiTargetId: null,
      });

      const savedArg = (taskRepository.save as jest.Mock).mock.calls[0][0];
      expect(savedArg.kpiTargetId).toBeNull();
      expect(savedArg.kpiTarget).toBeUndefined();
      expect(res.data.kpiTargetId).toBeNull();
      expect(res.data.kpiTarget).toBeUndefined();
    });
  });
});
