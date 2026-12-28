import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { TasksService } from './tasks.service';
import { Task } from './entities/task.entity';
import { TaskChecklistItem } from './entities/task-checklist-item.entity';
import { KpisService } from '../kpis/kpis.service';
import { KpiTargetService } from '../kpis/services/kpi-target.service';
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
import { TenantContext } from '../../common/tenant';

describe('TasksService', () => {
  let service: TasksService;
  let taskRepository: jest.Mocked<Repository<Task>>;
  let kpiTargetService: {
    assertTargetAssignableToUser: jest.Mock;
    assertActorCanRecordTaskLinkedCompletion: jest.Mock;
  };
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
    permissions: ['task.view', 'task.manage'],
    roles: [],
  } as unknown as CurrentUserPayload;

  const mockManagerPayload = {
    id: 'manager-uuid',
    organizationId: 'org-uuid',
    permissions: ['task.view', 'task.manage', 'task.assign'],
    roles: ['CEO_ADMIN'],
  } as unknown as CurrentUserPayload;

  const mockTask = {
    id: 'task-uuid',
    title: 'Plan dossier items',
    organizationId: 'org-uuid',
    assignedTo: 'user-uuid',
    createdBy: 'user-uuid',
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
          provide: KpiTargetService,
          useValue: {
            assertTargetAssignableToUser: jest
              .fn()
              .mockResolvedValue(undefined),
            assertActorCanRecordTaskLinkedCompletion: jest
              .fn()
              .mockResolvedValue({}),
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
    kpiTargetService = module.get(KpiTargetService);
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
          dossier: { customer: true },
          assignee: true,
          creator: true,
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

    it('exposes dossier displayCode and same-org customer displayName while stripping cross-org customer', async () => {
      const sameOrgTask = {
        ...mockTask,
        dossierId: 'dos-1',
        dossier: {
          id: 'dos-1',
          organizationId: 'org-uuid',
          code: 'IMP-001',
          displayCode: 'VIP-TOUR-01',
          name: 'Tour VIP',
          status: 'DRAFT',
          customer: {
            id: 'cust-1',
            organizationId: 'org-uuid',
            code: 'KH-001',
            displayCode: 'KH-VIP',
            displayName: 'Công ty Ánh Dương',
          },
        },
      } as unknown as Task;
      taskRepository.findOne.mockResolvedValueOnce(sameOrgTask);
      dossierAccessPolicy.canViewDossier.mockReturnValueOnce(true);

      const resSame = await service.findOne(mockUserPayload, 'task-uuid');
      expect(resSame.data.dossier).toEqual({
        id: 'dos-1',
        name: 'Tour VIP',
        code: 'IMP-001',
        displayCode: 'VIP-TOUR-01',
        status: 'DRAFT',
        customer: {
          id: 'cust-1',
          code: 'KH-001',
          displayCode: 'KH-VIP',
          displayName: 'Công ty Ánh Dương',
        },
      });

      const crossOrgCustomerTask = {
        ...sameOrgTask,
        dossier: {
          ...sameOrgTask.dossier,
          customer: {
            id: 'cust-other',
            organizationId: 'other-org',
            code: 'KH-999',
            displayName: 'Leaked Corp',
          },
        },
      } as unknown as Task;
      taskRepository.findOne.mockResolvedValueOnce(crossOrgCustomerTask);
      dossierAccessPolicy.canViewDossier.mockReturnValueOnce(true);

      const resCross = await service.findOne(mockUserPayload, 'task-uuid');
      expect(resCross.data.dossier.customer).toBeUndefined();

      taskRepository.findOne.mockResolvedValueOnce({ ...sameOrgTask });
      taskRepository.save.mockImplementationOnce((entity) =>
        Promise.resolve(entity as any),
      );
      dossiersService.findOne.mockResolvedValueOnce({
        id: 'dos-2',
        organizationId: 'org-uuid',
        code: 'IMP-002',
        displayCode: 'VIP-TOUR-02',
        name: 'Tour Mới',
        status: 'APPROVED',
        customer: {
          id: 'cust-2',
          organizationId: 'org-uuid',
          code: 'KH-002',
          displayName: 'Khách Mới',
        },
      } as any);
      dossierAccessPolicy.canViewDossier.mockReturnValue(true);

      const updatedDossierTask = await service.update(
        mockUserPayload,
        'task-uuid',
        { dossierId: 'dos-2' },
      );
      expect(updatedDossierTask.data.dossier.displayCode).toBe('VIP-TOUR-02');
      expect(updatedDossierTask.data.dossier.customer.displayName).toBe(
        'Khách Mới',
      );

      taskRepository.findOne.mockResolvedValueOnce({
        ...sameOrgTask,
        dossierId: 'dos-2',
      });
      taskRepository.save.mockImplementationOnce((entity) =>
        Promise.resolve(entity as any),
      );
      const clearedDossierTask = await service.update(
        mockUserPayload,
        'task-uuid',
        { dossierId: null as any },
      );
      expect(clearedDossierTask.data.dossier).toBeUndefined();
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

      await service.create(mockManagerPayload, createDto);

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
    it('validates kpiTargetId strictly through KpiTargetService seam on create without raw fallback queries', async () => {
      kpiTargetService.assertTargetAssignableToUser.mockRejectedValueOnce(
        new BadRequestException(
          'Chỉ tiêu KPI liên kết không tồn tại hoặc không thuộc tổ chức',
        ),
      );
      await expect(
        service.create(mockManagerPayload, {
          title: 'Tìm 5 khách DN',
          assignedTo: 'sales-1',
          kpiTargetId: 'kpi-missing',
        } as any),
      ).rejects.toThrow(BadRequestException);

      kpiTargetService.assertTargetAssignableToUser.mockRejectedValueOnce(
        new BadRequestException(
          'Chỉ tiêu KPI liên kết phải thuộc về nhân sự phụ trách công việc',
        ),
      );
      await expect(
        service.create(mockManagerPayload, {
          title: 'Tìm 5 khách DN',
          assignedTo: 'sales-1',
          kpiTargetId: 'kpi-other',
        } as any),
      ).rejects.toThrow(BadRequestException);

      kpiTargetService.assertTargetAssignableToUser.mockResolvedValueOnce(
        undefined,
      );
      taskRepository.save.mockImplementation((entity) =>
        Promise.resolve({ id: 'task-linked-1', ...entity } as any),
      );

      const created = await service.create(mockManagerPayload, {
        title: 'Gửi danh sách 5 khách DN',
        assignedTo: 'sales-1',
        kpiTargetId: 'kpi-valid',
      });

      expect(
        kpiTargetService.assertTargetAssignableToUser,
      ).toHaveBeenCalledWith('org-uuid', 'kpi-valid', 'sales-1');
      expect(created.data.kpiTargetId).toBe('kpi-valid');

      // Fail closed when KpiTargetService seam is not wired and kpiTargetId is provided
      const detachedTasksService = new TasksService(
        taskRepository,
        checklistItemRepository,
        {
          findOne: jest
            .fn()
            .mockResolvedValue({ id: 'sales-1', organizationId: 'org-uuid' }),
        } as any,
        dossiersService,
        dossierAccessPolicy,
        redisService,
      );
      await expect(
        detachedTasksService.create(mockManagerPayload, {
          title: 'Orphan seam test',
          assignedTo: 'sales-1',
          kpiTargetId: 'kpi-valid',
        } as any),
      ).rejects.toThrow(BadRequestException);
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
      kpiTargetService.assertTargetAssignableToUser.mockRejectedValueOnce(
        new BadRequestException(
          'Chỉ tiêu KPI liên kết phải thuộc về nhân sự phụ trách công việc',
        ),
      );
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

  describe('Ticket 04: TaskAccessPolicy, Checklist Foreign-ID & Tenant Locks', () => {
    const salesAUser = {
      id: 'sales-a-1',
      organizationId: 'org-uuid',
      permissions: ['task.view', 'task.manage'],
      roles: ['SALES'],
    } as unknown as CurrentUserPayload;

    const salesBUser = {
      id: 'sales-b-2',
      organizationId: 'org-uuid',
      permissions: ['task.view', 'task.manage'],
      roles: ['SALES'],
    } as unknown as CurrentUserPayload;

    const colleagueTask = {
      ...mockTask,
      id: 'task-colleague-1',
      assignedTo: 'sales-a-1',
      createdBy: 'sales-a-1',
      checklistItems: [
        {
          id: 'chk-own-1',
          taskId: 'task-colleague-1',
          title: 'Own item',
          isCompleted: false,
        },
      ],
    } as unknown as Task;

    it('blocks colleague Sales from reading, editing, starting, completing, deleting, checklist-mutating, or accessing attachments of another user task', async () => {
      (taskRepository.findOne as jest.Mock).mockResolvedValue(colleagueTask);

      await expect(
        service.findOne(salesBUser, 'task-colleague-1'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.update(salesBUser, 'task-colleague-1', { title: 'Tampered' }),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.remove(salesBUser, 'task-colleague-1'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.startTask(salesBUser, 'task-colleague-1', {}),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.completeTask(salesBUser, 'task-colleague-1', {}),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.getChecklist(salesBUser, 'task-colleague-1'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.addChecklistItem(salesBUser, 'task-colleague-1', {
          title: 'Injected item',
        }),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.updateChecklistItem(
          salesBUser,
          'task-colleague-1',
          'chk-own-1',
          {
            isCompleted: true,
          },
        ),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.addAttachments(salesBUser, 'task-colleague-1', [
          { originalname: 'x.pdf' } as any,
        ]),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.deleteAttachment(salesBUser, 'task-colleague-1', 'att-1'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.getAttachmentDownloadUrl(
          salesBUser,
          'task-colleague-1',
          'att-1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(taskRepository.save).not.toHaveBeenCalled();
      expect(attachmentsService.attachFiles).not.toHaveBeenCalled();
    });

    it('blocks Sales from cross-user task assignment and direct dueAt mutation via requestExtension', async () => {
      await expect(
        service.create(salesAUser, {
          title: 'Assign colleague',
          assignedTo: 'sales-b-2',
        }),
      ).rejects.toThrow(ForbiddenException);

      (taskRepository.findOne as jest.Mock).mockResolvedValue({
        ...colleagueTask,
      });
      await expect(
        service.requestExtension(salesAUser, 'task-colleague-1', {
          dueDate: '2026-12-31T00:00:00Z',
          reason: 'Xin gia hạn',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(taskRepository.save).not.toHaveBeenCalled();
    });

    it('rejects foreign/unknown checklistItems[].id BEFORE deleting existing items, and queries TaskChecklistItem without organizationId under TenantContext', async () => {
      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce({
        ...colleagueTask,
      });

      await expect(
        service.update(salesAUser, 'task-colleague-1', {
          checklistItems: [
            {
              id: 'foreign-chk-999',
              title: 'Hijack foreign checklist row',
              isCompleted: true,
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(checklistItemRepository.delete).not.toHaveBeenCalled();

      // Checklist queries inside active TenantContext must NOT inject organizationId into TaskChecklistItem criteria
      (checklistItemRepository as any).find = jest.fn().mockResolvedValue([]);
      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce({
        ...colleagueTask,
      });
      await TenantContext.run(
        { organizationId: 'org-uuid', userId: salesAUser.id, roles: ['SALES'] },
        () => service.getChecklist(salesAUser, 'task-colleague-1'),
      );
      expect((checklistItemRepository as any).find).toHaveBeenCalledWith({
        where: { taskId: 'task-colleague-1' },
        order: { sortOrder: 'ASC' },
      });

      // create() must reject client-supplied checklistItems[].id
      await expect(
        service.create(salesAUser, {
          title: 'Create with hijacked checklist id',
          checklistItems: [
            {
              id: 'foreign-chk-create-1',
              title: 'Hijack on create',
              isCompleted: false,
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);

      // update() blocks non-admin changing dueAt even if createdBy is null
      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce({
        ...colleagueTask,
        createdBy: undefined,
        dueAt: new Date('2026-12-20T00:00:00Z'),
      });
      await expect(
        service.update(salesAUser, 'task-colleague-1', {
          dueAt: '2026-12-30T00:00:00Z',
        }),
      ).rejects.toThrow(ForbiddenException);

      // completeTask aborts BEFORE attachFiles / taskRepository.save if KPI actor check rejects
      kpiTargetService.assertActorCanRecordTaskLinkedCompletion.mockRejectedValueOnce(
        new ForbiddenException('Forbidden KPI credit'),
      );
      (taskRepository.findOne as jest.Mock).mockResolvedValueOnce({
        ...colleagueTask,
        kpiTargetId: 'kpi-colleague-99',
      });
      (taskRepository.save as jest.Mock).mockClear();
      attachmentsService.attachFiles.mockClear();
      await expect(
        service.completeTask(salesAUser, 'task-colleague-1', {}, [
          { originalname: 'evidence.pdf' } as any,
        ]),
      ).rejects.toThrow(ForbiddenException);
      expect(attachmentsService.attachFiles).not.toHaveBeenCalled();
      expect(taskRepository.save).not.toHaveBeenCalled();

      // create() aborts BEFORE taskRepository.save if pre-completed checklist triggers KPI credit check failure
      kpiTargetService.assertActorCanRecordTaskLinkedCompletion.mockRejectedValueOnce(
        new ForbiddenException('Forbidden KPI credit on create'),
      );
      (taskRepository.save as jest.Mock).mockClear();
      (taskRepository.save as jest.Mock).mockImplementationOnce(
        async (entity) => ({
          id: 'task-precompleted-1',
          ...entity,
        }),
      );
      kpisService.recordTaskLinkedCompletion.mockClear();
      await expect(
        service.create(salesAUser, {
          title: 'Pre-completed KPI task',
          kpiTargetId: 'kpi-colleague-99',
          assignedTo: salesAUser.id,
          checklistItems: [{ title: 'Done upfront', isCompleted: true }],
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(taskRepository.save).not.toHaveBeenCalled();
      expect(kpisService.recordTaskLinkedCompletion).not.toHaveBeenCalled();
    });
  });

  describe('restoreDeletedTask security', () => {
    it('forbids non-admin user from restoring a colleague deleted task', async () => {
      (taskRepository.findOne as jest.Mock).mockResolvedValue({
        id: 'task-colleague-deleted',
        organizationId: 'org-uuid',
        createdBy: 'other-sales',
        assignedTo: 'other-sales',
        deletedAt: new Date(),
      });

      await expect(
        service.restoreDeletedTask(mockUserPayload, 'task-colleague-deleted'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows task creator/assignee or CEO_ADMIN to restore deleted task', async () => {
      (taskRepository as any).restore = jest
        .fn()
        .mockResolvedValue({ affected: 1 });
      (taskRepository.findOne as jest.Mock).mockResolvedValue({
        id: 'task-own-deleted',
        organizationId: 'org-uuid',
        createdBy: mockUserPayload.id,
        assignedTo: 'other-sales',
        deletedAt: new Date(),
      });

      await expect(
        service.restoreDeletedTask(mockUserPayload, 'task-own-deleted'),
      ).resolves.toEqual({ restored: true });
    });
  });

  describe('Group 2: Task completion & extension notifications', () => {
    it('notifies task creator when assignee completes a non-KPI task', async () => {
      const assignedTask = {
        ...mockTask,
        id: 'task-complete-1',
        title: 'Chốt danh sách đoàn',
        createdBy: 'manager-uuid',
        assignedTo: mockUserPayload.id,
        status: TaskStatus.IN_PROGRESS,
      } as unknown as Task;

      (taskRepository.findOne as jest.Mock).mockResolvedValue(assignedTask);
      (taskRepository.save as jest.Mock).mockImplementation(async (t) => t);

      await service.completeTask(mockUserPayload, 'task-complete-1', {
        comment: 'Đã hoàn tất gửi khách',
      });

      expect(notificationsService.notify).toHaveBeenCalledTimes(1);
      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-uuid',
          userId: 'manager-uuid',
          type: 'TASK',
          linkUrl: '/tasks',
          metadata: expect.objectContaining({
            taskId: 'task-complete-1',
            action: 'COMPLETED',
          }),
        }),
      );
    });

    it('notifies assignee when manager extends task due date', async () => {
      const taskToExtend = {
        ...mockTask,
        id: 'task-extend-1',
        title: 'Chuẩn bị visa đoàn',
        createdBy: 'manager-uuid',
        assignedTo: mockUserPayload.id,
        status: TaskStatus.IN_PROGRESS,
      } as unknown as Task;

      (taskRepository.findOne as jest.Mock).mockResolvedValue(taskToExtend);
      (taskRepository.save as jest.Mock).mockImplementation(async (t) => t);

      await service.requestExtension(mockManagerPayload, 'task-extend-1', {
        dueDate: '2026-12-30T10:00:00.000Z',
        reason: 'Khách bổ sung hộ chiếu',
      });

      expect(notificationsService.notify).toHaveBeenCalledTimes(1);
      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-uuid',
          userId: mockUserPayload.id,
          type: 'TASK',
          linkUrl: '/tasks',
          metadata: expect.objectContaining({
            taskId: 'task-extend-1',
            action: 'EXTENDED',
          }),
        }),
      );
    });

    it('suppresses duplicate task-completed notification only when KPI sync succeeded for the same creator', async () => {
      const kpiLinkedTask = {
        ...mockTask,
        id: 'task-kpi-1',
        title: 'Gọi khách hàng mới',
        createdBy: 'manager-uuid',
        assignedTo: mockUserPayload.id,
        status: TaskStatus.IN_PROGRESS,
        kpiTargetId: 'kpi-1',
        kpiTarget: {
          id: 'kpi-1',
          userId: mockUserPayload.id,
          createdBy: 'manager-uuid',
        },
      } as unknown as Task;

      (taskRepository.findOne as jest.Mock).mockResolvedValue({
        ...kpiLinkedTask,
      });
      (taskRepository.save as jest.Mock).mockImplementation(async (t) => t);
      kpisService.recordTaskLinkedCompletion.mockResolvedValueOnce({});

      await service.completeTask(mockUserPayload, 'task-kpi-1', {});
      expect(notificationsService.notify).not.toHaveBeenCalled();

      // If KPI sync fails (non-403 error swallowed), task completion notification still fires
      (taskRepository.findOne as jest.Mock).mockResolvedValue({
        ...kpiLinkedTask,
      });
      kpisService.recordTaskLinkedCompletion.mockRejectedValueOnce(
        new Error('Transient KPI failure'),
      );

      await service.completeTask(mockUserPayload, 'task-kpi-1', {});
      expect(notificationsService.notify).toHaveBeenCalledTimes(1);
      expect(notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'manager-uuid',
          metadata: expect.objectContaining({ action: 'COMPLETED' }),
        }),
      );
    });
  });
});
