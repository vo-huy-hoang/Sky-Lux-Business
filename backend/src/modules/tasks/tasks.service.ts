import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  dispatchNotifications,
  NotificationsService,
} from '../notifications/notifications.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Task } from './entities/task.entity';
import { TaskChecklistItem } from './entities/task-checklist-item.entity';
import { KpisService } from '../kpis/kpis.service';
import { KpiTargetService } from '../kpis/services/kpi-target.service';
import { AttachmentsService } from '../attachments/attachments.service';
import {
  ATTACHMENT_ENTITY_TYPES,
  AttachmentSummary,
} from '../attachments/attachments.constants';
import { UploadFileOptions } from '../../shared/storage/storage.service';
import { QueryTaskDto } from './dto/query-task.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { DossiersService } from '../dossiers/dossiers.service';
import type { Dossier } from '../dossiers/entities/dossier.entity';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { TaskAccessPolicyService } from './task-access-policy.service';
import { PaginatedResponse } from '../../common/interfaces/api-response.interface';
import { TaskStatus } from '../../common/enums';
import { TaskActionDto } from './dto/task-action.dto';
import { TaskExtensionRequestDto } from './dto/task-extension-request.dto';
import { CreateChecklistItemDto } from './dto/create-checklist-item.dto';
import { UpdateChecklistItemDto } from './dto/update-checklist-item.dto';
import { RedisService } from '../../common/redis/redis.service';
import { User } from '../users/entities/user.entity';
import * as crypto from 'crypto';
import {
  createTenantScopedRepository,
  TenantScopedRepositoryType,
} from '../../common/tenant';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);
  private readonly taskRepository: TenantScopedRepositoryType<Task>;
  private readonly checklistItemRepository: Repository<TaskChecklistItem>;
  private readonly taskAccessPolicy: TaskAccessPolicyService;

  constructor(
    @InjectRepository(Task)
    taskRepository: Repository<Task>,
    @InjectRepository(TaskChecklistItem)
    checklistItemRepository: Repository<TaskChecklistItem>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly dossiersService: DossiersService,
    @Optional()
    private readonly dossierAccessPolicy: DossierAccessPolicyService,
    private readonly redisService: RedisService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
    @Optional()
    private readonly kpisService?: KpisService,
    @Optional()
    private readonly attachmentsService?: AttachmentsService,
    @Optional()
    taskAccessPolicy?: TaskAccessPolicyService,
    @Optional()
    private readonly kpiTargetService?: KpiTargetService,
  ) {
    this.taskRepository = createTenantScopedRepository(taskRepository);
    // TaskChecklistItem has no organizationId column; tenancy & policy are enforced on its parent Task.
    this.checklistItemRepository = checklistItemRepository;
    this.taskAccessPolicy = taskAccessPolicy ?? new TaskAccessPolicyService();
  }

  async findAll(
    user: CurrentUserPayload,
    queryDto: QueryTaskDto,
  ): Promise<any> {
    const {
      page,
      limit,
      search,
      dossierId,
      kpiTargetId,
      assignedTo,
      status,
      priority,
      dueFrom,
      dueTo,
      overdue,
    } = queryDto;
    const organizationId = user.organizationId;

    const queryHash = crypto
      .createHash('md5')
      .update(JSON.stringify(queryDto))
      .digest('hex');
    const cacheKey = `skylux:tasks:v2::api:tasks:org:${organizationId}:user:${user.id}:hash:${queryHash}`;

    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      return cached;
    }

    const queryBuilder = this.taskRepository
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.dossier', 'dossier')
      .leftJoinAndSelect(
        'dossier.customer',
        'dossierCustomer',
        'dossierCustomer.organizationId = dossier.organizationId',
      )
      .leftJoinAndSelect('task.assignee', 'assignee')
      .leftJoinAndSelect('task.creator', 'creator')
      .leftJoinAndSelect('task.kpiTarget', 'kpiTarget')
      .where('task.organizationId = :organizationId', { organizationId });

    this.taskAccessPolicy.applyVisibilityScope(queryBuilder, 'task', user, {
      assigneeAlias: 'assignee',
      creatorAlias: 'creator',
    });

    if (dossierId) {
      if (this.dossierAccessPolicy) {
        await this.dossierAccessPolicy.assertCanView(user, dossierId);
      }
      queryBuilder.andWhere('task.dossierId = :dossierId', { dossierId });
    }

    if (kpiTargetId) {
      queryBuilder.andWhere('task.kpiTargetId = :kpiTargetId', { kpiTargetId });
    }

    if (assignedTo) {
      queryBuilder.andWhere('task.assignedTo = :assignedTo', { assignedTo });
    }

    if (status) {
      queryBuilder.andWhere('task.status = :status', { status });
    }

    if (priority) {
      queryBuilder.andWhere('task.priority = :priority', { priority });
    }

    if (dueFrom) {
      queryBuilder.andWhere('task.dueAt >= :dueFrom', { dueFrom });
    }

    if (dueTo) {
      queryBuilder.andWhere('task.dueAt <= :dueTo', { dueTo });
    }

    if (overdue) {
      queryBuilder.andWhere(
        'task.dueAt < :now AND task.status != :completedStatus',
        {
          now: new Date(),
          completedStatus: TaskStatus.COMPLETED,
        },
      );
    }

    if (search) {
      queryBuilder.andWhere(
        '(task.title ILIKE :search OR task.description ILIKE :search OR dossier.displayCode ILIKE :search OR dossier.code ILIKE :search OR dossierCustomer.displayName ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    queryBuilder
      .orderBy('task.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await queryBuilder.getManyAndCount();
    const totalPages = Math.ceil(total / limit);
    const kpiLabelMap = items.some((item) => item.kpiTarget)
      ? await this.resolveKpiLabelMap(organizationId)
      : undefined;

    const response = {
      data: items.map((task) =>
        this.toTaskResponseDto(task, user, kpiLabelMap),
      ),
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    };

    await this.redisService.set(cacheKey, response, 60);

    return response;
  }

  async findOne(user: CurrentUserPayload, id: string): Promise<any> {
    const organizationId = user.organizationId;

    const cacheKey = `skylux:tasks:v2::api:tasks:id:${id}:org:${organizationId}:user:${user.id}`;
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      return cached;
    }

    const task = await this.taskRepository.findOne({
      where: { id, organizationId },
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

    const visibleTask = this.taskAccessPolicy.assertCanView(user, task, id);

    const kpiLabelMap = visibleTask.kpiTarget
      ? await this.resolveKpiLabelMap(organizationId)
      : undefined;
    const attachments = await this.loadTaskAttachments(
      organizationId,
      visibleTask.id,
    );

    const response = {
      data: this.toTaskResponseDto(visibleTask, user, kpiLabelMap, attachments),
      meta: {},
    };

    await this.redisService.set(cacheKey, response, 60);

    return response;
  }

  async create(
    user: CurrentUserPayload,
    createTaskDto: CreateTaskDto,
  ): Promise<any> {
    const {
      dossierId,
      kpiTargetId,
      checklistItems = [],
      ...dtoData
    } = createTaskDto;
    const organizationId = user.organizationId;

    let createdTaskDossier: Dossier | undefined;
    if (dossierId) {
      createdTaskDossier = await this.dossiersService.findOne(
        user,
        dossierId,
        false,
      );
    }
    const isExecutiveActor =
      Boolean(
        user.roles?.some((role) => ['SUPER_ADMIN', 'CEO_ADMIN'].includes(role)),
      ) || Boolean(user.permissions?.includes('*'));
    if (isExecutiveActor && !dtoData.assignedTo) {
      throw new BadRequestException('Vui lòng chọn người phụ trách');
    }
    const resolvedAssignedTo =
      dtoData.assignedTo ??
      (!isExecutiveActor || kpiTargetId ? user.id : undefined);

    this.taskAccessPolicy.assertCanAssignToUser(user, resolvedAssignedTo);
    await this.assertAssignedUserInOrganization(
      organizationId,
      resolvedAssignedTo,
    );
    if (kpiTargetId) {
      await this.assertKpiTargetAssignable(
        organizationId,
        kpiTargetId,
        resolvedAssignedTo ?? user.id,
      );
    }

    const processedChecklistItems = checklistItems.map((item) => {
      if (item.id) {
        throw new BadRequestException(
          `Không thể gán sẵn ID mục việc phụ "${item.id}" khi tạo mới công việc`,
        );
      }
      const { id: _ignoredItemId, ...itemData } = item;
      return this.checklistItemRepository.create({
        ...itemData,
        isCompleted: item.isCompleted || false,
        completedAt: item.isCompleted ? new Date() : undefined,
      });
    });

    const task = this.taskRepository.create({
      ...dtoData,
      assignedTo: resolvedAssignedTo,
      dossierId,
      kpiTargetId: kpiTargetId ?? null,
      organizationId,
      status: TaskStatus.TODO,
      createdBy: user.id,
      checklistItems: processedChecklistItems,
    });

    this.recalculateTaskProgress(task);

    await this.assertCanSyncKpiOnTaskCompleted(
      user,
      TaskStatus.TODO,
      null,
      task,
    );

    const savedTask = await this.taskRepository.save(task);
    await this.syncKpiOnTaskCompleted(user, TaskStatus.TODO, null, savedTask);
    // Clear cached lists before emitting the assignment notification so the
    // recipient's realtime refetch cannot read stale task data.
    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:org:${user.organizationId}:*`,
    );
    if (
      this.notificationsService &&
      savedTask.assignedTo &&
      savedTask.assignedTo !== user.id
    ) {
      try {
        await this.notificationsService.notify({
          organizationId: user.organizationId,
          userId: savedTask.assignedTo,
          title: `Công việc mới được giao: ${savedTask.title}`,
          content: `${user.fullName || 'Quản lý'} đã giao công việc "${savedTask.title}" cho bạn.`,
          type: 'TASK',
          linkUrl: '/tasks',
          metadata: { taskId: savedTask.id, dossierId: savedTask.dossierId },
        });
      } catch (err: any) {
        // Không để lỗi gửi thông báo làm gián đoạn việc lưu công việc
      }
    }
    if (createdTaskDossier) {
      savedTask.dossier = createdTaskDossier;
    }
    return {
      data: this.toTaskResponseDto(savedTask, user),
      meta: {},
    };
  }

  async update(
    user: CurrentUserPayload,
    id: string,
    updateTaskDto: UpdateTaskDto,
  ): Promise<any> {
    const task = await this.taskRepository.findOne({
      where: { id, organizationId: user.organizationId },
      relations: {
        dossier: { customer: true },
        assignee: true,
        creator: true,
        checklistItems: true,
        kpiTarget: true,
      },
    });
    this.taskAccessPolicy.assertCanMutate(user, task, id);
    const mutableTask = task!;
    const previousAssignee = mutableTask.assignedTo;
    const previousStatus = mutableTask.status;
    const previousKpiTargetId = mutableTask.kpiTargetId ?? null;

    const {
      status,
      checklistItems,
      startAt,
      dueAt,
      completedAt,
      kpiTargetId,
      ...updateData
    } = updateTaskDto;

    if (
      updateData.assignedTo !== undefined &&
      updateData.assignedTo !== mutableTask.assignedTo
    ) {
      this.taskAccessPolicy.assertCanAssignToUser(user, updateData.assignedTo);
    }

    if (dueAt !== undefined) {
      const nextDueTime = dueAt ? new Date(dueAt).getTime() : null;
      const currentDueTime = mutableTask.dueAt
        ? new Date(mutableTask.dueAt).getTime()
        : null;
      if (
        nextDueTime !== currentDueTime &&
        !this.taskAccessPolicy.isAdmin(user) &&
        mutableTask.createdBy !== user.id
      ) {
        throw new ForbiddenException(
          'Bạn không thể tự thay đổi hạn chót công việc được người khác giao qua cập nhật thông thường',
        );
      }
    }

    let reloadedDossier: Dossier | undefined;
    if (updateData.dossierId !== undefined) {
      if (updateData.dossierId !== null) {
        reloadedDossier = await this.dossiersService.findOne(
          user,
          updateData.dossierId,
          false,
        );
      } else {
        mutableTask.dossier = undefined;
      }
    }
    await this.assertAssignedUserInOrganization(
      user.organizationId,
      updateData.assignedTo,
    );
    const effectiveAssignee =
      updateData.assignedTo !== undefined
        ? updateData.assignedTo
        : (mutableTask.assignedTo ?? user.id);
    const effectiveKpiTargetId =
      kpiTargetId !== undefined ? kpiTargetId : mutableTask.kpiTargetId;
    if (
      effectiveKpiTargetId &&
      (kpiTargetId !== undefined || updateData.assignedTo !== undefined)
    ) {
      await this.assertKpiTargetAssignable(
        user.organizationId,
        effectiveKpiTargetId,
        effectiveAssignee,
      );
    }

    if (startAt !== undefined)
      mutableTask.startAt = startAt ? new Date(startAt) : undefined;
    if (dueAt !== undefined)
      mutableTask.dueAt = dueAt ? new Date(dueAt) : undefined;
    if (completedAt !== undefined)
      mutableTask.completedAt = completedAt ? new Date(completedAt) : undefined;
    if (kpiTargetId !== undefined) {
      mutableTask.kpiTargetId = kpiTargetId;
      if (
        kpiTargetId === null ||
        (mutableTask.kpiTarget && mutableTask.kpiTarget.id !== kpiTargetId)
      ) {
        mutableTask.kpiTarget = undefined;
      }
    }
    if (status !== undefined) mutableTask.status = status;

    Object.assign(mutableTask, updateData);
    if (updateData.dossierId !== undefined) {
      mutableTask.dossier =
        updateData.dossierId === null ? undefined : reloadedDossier;
    }

    await this.assertCanSyncKpiOnTaskCompleted(
      user,
      previousStatus,
      previousKpiTargetId,
      {
        kpiTargetId: effectiveKpiTargetId,
        status:
          checklistItems && checklistItems.length > 0
            ? checklistItems.every((i) => i.isCompleted)
              ? TaskStatus.COMPLETED
              : TaskStatus.IN_PROGRESS
            : (status ?? mutableTask.status),
      },
    );

    if (checklistItems) {
      const existingChecklistMap = new Map(
        (mutableTask.checklistItems || []).map((ci) => [ci.id, ci]),
      );

      // Validate all incoming checklist item IDs BEFORE deleting any omitted items
      for (const item of checklistItems) {
        if (item.id && !existingChecklistMap.has(item.id)) {
          throw new BadRequestException(
            `Mục việc phụ "${item.id}" không tồn tại hoặc không thuộc công việc này`,
          );
        }
      }

      const inputIds = checklistItems
        .map((item) => item.id)
        .filter(Boolean) as string[];
      const existingIds = (mutableTask.checklistItems || []).map(
        (item) => item.id,
      );

      // Remove checklist items not in input
      const idsToDelete = existingIds.filter((eid) => !inputIds.includes(eid));
      if (idsToDelete.length > 0) {
        await this.checklistItemRepository.delete(idsToDelete);
      }

      // Update or create checklist items (strip empty client IDs on create)
      mutableTask.checklistItems = checklistItems.map((item) => {
        const isCompleted = item.isCompleted || false;
        const compDate = isCompleted ? new Date() : undefined;

        if (item.id) {
          const existing = existingChecklistMap.get(item.id)!;
          return Object.assign(existing, {
            ...item,
            isCompleted,
            completedAt: compDate,
          });
        } else {
          const { id: _ignoredItemId, ...itemData } = item;
          return this.checklistItemRepository.create({
            ...itemData,
            isCompleted,
            completedAt: compDate,
          });
        }
      });
    }

    if (status === TaskStatus.COMPLETED && !checklistItems) {
      mutableTask.progressPercent = 100;
      if (!mutableTask.completedAt) {
        mutableTask.completedAt = new Date();
      }
    } else {
      this.recalculateTaskProgress(mutableTask);
    }

    const savedTask = await this.taskRepository.save(mutableTask);
    const kpiSynced = await this.syncKpiOnTaskCompleted(
      user,
      previousStatus,
      previousKpiTargetId,
      savedTask,
    );
    // Invalidate both list and detail caches before sending transfer events.
    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:org:${user.organizationId}:*`,
    );
    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:id:${id}:org:${user.organizationId}:*`,
    );
    if (
      this.notificationsService &&
      savedTask.assignedTo &&
      savedTask.assignedTo !== user.id &&
      savedTask.assignedTo !== previousAssignee
    ) {
      try {
        await this.notificationsService.notify({
          organizationId: user.organizationId,
          userId: savedTask.assignedTo,
          title: `Công việc được chuyển giao: ${savedTask.title}`,
          content: `${user.fullName || 'Quản lý'} đã phân công công việc "${savedTask.title}" cho bạn.`,
          type: 'TASK',
          linkUrl: '/tasks',
          metadata: { taskId: savedTask.id, dossierId: savedTask.dossierId },
        });
      } catch (err: any) {
        this.logger.warn(
          `Không thể gửi thông báo chuyển giao công việc ${savedTask.id}: ${err?.message || err}`,
        );
      }
    }
    if (
      previousStatus !== TaskStatus.COMPLETED &&
      savedTask.status === TaskStatus.COMPLETED
    ) {
      await this.notifyTaskCompleted(user, savedTask, kpiSynced);
    }
    return {
      data: this.toTaskResponseDto(savedTask, user),
      meta: {},
    };
  }

  private async assertAssignedUserInOrganization(
    organizationId: string,
    assignedTo?: string | null,
  ): Promise<void> {
    if (!assignedTo) return;

    const user = await this.userRepository.findOne({
      where: { id: assignedTo, organizationId },
      select: { id: true },
    });
    if (!user) {
      throw new BadRequestException(
        'Người được giao việc không tồn tại hoặc không thuộc tổ chức của bạn',
      );
    }
  }

  async remove(user: CurrentUserPayload, id: string): Promise<any> {
    const task = await this.findTaskEntityOrThrow(user.organizationId, id);
    this.taskAccessPolicy.assertCanDelete(user, task, id);

    await this.taskRepository.softRemove(task);
    if (this.attachmentsService) {
      await this.attachmentsService
        .softDeleteByEntity(
          user.organizationId,
          ATTACHMENT_ENTITY_TYPES.TASK,
          task.id,
        )
        .catch((err) => {
          this.logger.warn(
            `Failed to soft-delete attachments for task=${task.id}: ${(err as Error).message}`,
          );
        });
    }

    await this.invalidateTaskCaches(user.organizationId, id);

    return {
      data: { deleted: true },
      meta: {},
    };
  }

  async restoreDeletedTask(user: CurrentUserPayload, id: string): Promise<any> {
    const task = await this.taskRepository.findOne({
      where: { id, organizationId: user.organizationId },
      withDeleted: true,
    });
    if (!task?.deletedAt) {
      throw new NotFoundException('Không tìm thấy công việc đã xóa');
    }

    const isAdmin = this.taskAccessPolicy
      ? this.taskAccessPolicy.isAdmin(user)
      : Boolean(
          user.roles?.some((role) =>
            ['SUPER_ADMIN', 'CEO_ADMIN', 'DIRECTOR', 'ADMIN'].includes(role),
          ),
        );
    const isOwnerOrAssignee =
      task.createdBy === user.id || task.assignedTo === user.id;
    if (!isAdmin && !isOwnerOrAssignee) {
      throw new ForbiddenException(
        'Bạn không có quyền khôi phục công việc này',
      );
    }

    await this.taskRepository.restore({
      id,
      organizationId: user.organizationId,
    });
    await this.invalidateTaskCaches(user.organizationId, id);
    return { restored: true };
  }

  async startTask(
    user: CurrentUserPayload,
    id: string,
    dto: TaskActionDto,
  ): Promise<any> {
    // We reuse findOne which handles cache and returns { data, meta }
    // But we need the actual entity to update
    const task = await this.taskRepository.findOne({
      where: { id, organizationId: user.organizationId },
      relations: {
        dossier: { customer: true },
        assignee: true,
        creator: true,
        checklistItems: true,
      },
    });

    const mutableTask = this.taskAccessPolicy.assertCanMutate(user, task, id);

    mutableTask.status = TaskStatus.IN_PROGRESS;
    if (!mutableTask.startAt) {
      mutableTask.startAt = new Date();
    }

    const savedTask = await this.taskRepository.save(mutableTask);

    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:org:${user.organizationId}:*`,
    );
    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:id:${id}:org:${user.organizationId}:*`,
    );

    return {
      data: this.toTaskResponseDto(savedTask, user),
      meta: {},
    };
  }

  async completeTask(
    user: CurrentUserPayload,
    id: string,
    dto: TaskActionDto,
    files?: UploadFileOptions[],
  ): Promise<any> {
    const task = await this.taskRepository.findOne({
      where: { id, organizationId: user.organizationId },
      relations: {
        dossier: { customer: true },
        assignee: true,
        creator: true,
        checklistItems: true,
        kpiTarget: true,
      },
    });

    const mutableTask = this.taskAccessPolicy.assertCanMutate(user, task, id);
    const previousStatus = mutableTask.status;

    await this.assertCanSyncKpiOnTaskCompleted(
      user,
      previousStatus,
      mutableTask.kpiTargetId ?? null,
      { kpiTargetId: mutableTask.kpiTargetId, status: TaskStatus.COMPLETED },
    );

    let uploadedBatch: AttachmentSummary[] = [];
    if (files && files.length > 0) {
      if (!this.attachmentsService) {
        throw new BadRequestException(
          'Dịch vụ lưu trữ tệp đính kèm chưa sẵn sàng',
        );
      }
      uploadedBatch = await this.attachmentsService.attachFiles(
        user.organizationId,
        user.id,
        ATTACHMENT_ENTITY_TYPES.TASK,
        mutableTask.id,
        files,
      );
    }

    mutableTask.status = TaskStatus.COMPLETED;
    mutableTask.completedAt = new Date();
    mutableTask.progressPercent = 100;
    if (dto?.comment?.trim()) {
      mutableTask.completionNote = dto.comment.trim();
    }

    let savedTask: Task;
    try {
      savedTask = await this.taskRepository.save(mutableTask);
    } catch (error) {
      if (uploadedBatch.length > 0) {
        await this.attachmentsService
          ?.rollbackAttachmentsByIds(
            user.organizationId,
            uploadedBatch.map((item) => item.id),
          )
          .catch((rollbackErr) => {
            this.logger.warn(
              `Failed to roll back task completion attachments for task=${mutableTask.id}: ${(rollbackErr as Error).message}`,
            );
          });
      }
      throw error;
    }

    const kpiSynced = await this.syncKpiOnTaskCompleted(
      user,
      previousStatus,
      mutableTask.kpiTargetId ?? null,
      savedTask,
      dto?.comment,
    );

    await this.invalidateTaskCaches(user.organizationId, id);

    if (previousStatus !== TaskStatus.COMPLETED) {
      await this.notifyTaskCompleted(user, savedTask, kpiSynced, dto?.comment);
    }

    const kpiLabelMap = savedTask.kpiTarget
      ? await this.resolveKpiLabelMap(user.organizationId)
      : undefined;
    const attachments = await this.loadTaskAttachments(
      user.organizationId,
      savedTask.id,
    );

    return {
      data: this.toTaskResponseDto(savedTask, user, kpiLabelMap, attachments),
      meta: {},
    };
  }

  async addAttachments(
    user: CurrentUserPayload,
    id: string,
    files: UploadFileOptions[],
  ): Promise<{ data: AttachmentSummary[]; meta: Record<string, unknown> }> {
    const task = await this.findTaskEntityOrThrow(user.organizationId, id);
    this.taskAccessPolicy.assertCanMutate(user, task, id);
    if (!files || files.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất một tệp đính kèm');
    }
    if (!this.attachmentsService) {
      throw new BadRequestException(
        'Dịch vụ lưu trữ tệp đính kèm chưa sẵn sàng',
      );
    }

    const created = await this.attachmentsService.attachFiles(
      user.organizationId,
      user.id,
      ATTACHMENT_ENTITY_TYPES.TASK,
      task.id,
      files,
    );
    await this.invalidateTaskCaches(user.organizationId, id);
    return { data: created, meta: {} };
  }

  async deleteAttachment(
    user: CurrentUserPayload,
    id: string,
    attachmentId: string,
  ): Promise<{ data: { deleted: boolean }; meta: Record<string, unknown> }> {
    const task = await this.findTaskEntityOrThrow(user.organizationId, id);
    this.taskAccessPolicy.assertCanMutate(user, task, id);
    if (!this.attachmentsService) {
      throw new NotFoundException('Không tìm thấy tệp đính kèm');
    }

    await this.attachmentsService.softDeleteAttachment(
      user.organizationId,
      attachmentId,
      { entityType: ATTACHMENT_ENTITY_TYPES.TASK, entityId: task.id },
    );
    await this.invalidateTaskCaches(user.organizationId, id);
    return { data: { deleted: true }, meta: {} };
  }

  async getAttachmentDownloadUrl(
    user: CurrentUserPayload,
    id: string,
    attachmentId: string,
  ) {
    const task = await this.findTaskEntityOrThrow(user.organizationId, id);
    this.taskAccessPolicy.assertCanView(user, task, id);
    if (!this.attachmentsService) {
      throw new NotFoundException('Không tìm thấy tệp đính kèm');
    }

    return this.attachmentsService.mintSignedDownloadUrl(
      user.organizationId,
      attachmentId,
      [{ entityType: ATTACHMENT_ENTITY_TYPES.TASK, entityId: task.id }],
    );
  }

  private async findTaskEntityOrThrow(
    organizationId: string,
    id: string,
  ): Promise<Task> {
    const task = await this.taskRepository.findOne({
      where: { id, organizationId },
      relations: { assignee: true, creator: true },
    });
    if (!task) {
      throw new NotFoundException(`Không tìm thấy công việc với ID "${id}"`);
    }
    return task;
  }

  private async loadTaskAttachments(
    organizationId: string,
    taskId: string,
  ): Promise<AttachmentSummary[]> {
    if (!this.attachmentsService) {
      return [];
    }
    const grouped = await this.attachmentsService.findByEntities(
      organizationId,
      ATTACHMENT_ENTITY_TYPES.TASK,
      [taskId],
    );
    return grouped.get(taskId) ?? [];
  }

  private async invalidateTaskCaches(
    organizationId: string,
    taskId: string,
  ): Promise<void> {
    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:org:${organizationId}:*`,
    );
    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:id:${taskId}:org:${organizationId}:*`,
    );
  }

  async requestExtension(
    user: CurrentUserPayload,
    id: string,
    dto: TaskExtensionRequestDto,
  ): Promise<any> {
    const task = await this.taskRepository.findOne({
      where: { id, organizationId: user.organizationId },
      relations: {
        dossier: { customer: true },
        assignee: true,
        creator: true,
        checklistItems: true,
      },
    });

    const approvedTask = this.taskAccessPolicy.assertCanApproveExtension(
      user,
      task,
      id,
    );

    if (dto.dueDate) {
      approvedTask.dueAt = new Date(dto.dueDate);
    }

    const savedTask = await this.taskRepository.save(approvedTask);

    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:org:${user.organizationId}:*`,
    );
    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:id:${id}:org:${user.organizationId}:*`,
    );

    if (this.notificationsService) {
      const dueDateLabel = savedTask.dueAt
        ? savedTask.dueAt.toLocaleDateString('vi-VN')
        : '';
      const reasonSuffix = dto.reason?.trim()
        ? ` Lý do: "${dto.reason.trim()}".`
        : '';
      const content = dueDateLabel
        ? `${user.fullName || 'Quản lý'} đã gia hạn thời hạn công việc "${savedTask.title}" đến ${dueDateLabel}.${reasonSuffix}`
        : `${user.fullName || 'Quản lý'} đã duyệt gia hạn công việc "${savedTask.title}".${reasonSuffix}`;

      await dispatchNotifications(
        this.notificationsService,
        {
          organizationId: user.organizationId,
          userIds: [savedTask.assignedTo, savedTask.createdBy],
          excludeUserId: user.id,
          title: `Công việc đã được gia hạn: ${savedTask.title}`,
          content,
          type: 'TASK',
          linkUrl: '/tasks',
          metadata: {
            taskId: savedTask.id,
            dossierId: savedTask.dossierId,
            dueAt: savedTask.dueAt?.toISOString() ?? null,
            action: 'EXTENDED',
          },
          contextLabel: `gia hạn công việc ${savedTask.id}`,
        },
        this.logger,
      );
    }

    return {
      data: this.toTaskResponseDto(savedTask, user),
      meta: {},
    };
  }

  async getChecklist(user: CurrentUserPayload, taskId: string): Promise<any> {
    const organizationId = user.organizationId;

    const task = await this.taskRepository.findOne({
      where: { id: taskId, organizationId },
      relations: { assignee: true, creator: true },
    });

    this.taskAccessPolicy.assertCanView(user, task, taskId);

    const items = await this.checklistItemRepository.find({
      where: { taskId },
      order: { sortOrder: 'ASC' },
    });

    return {
      data: items.map((item) => ({
        id: item.id,
        title: item.title,
        isCompleted: item.isCompleted,
        sortOrder: item.sortOrder,
        completedAt: item.completedAt,
      })),
      meta: {},
    };
  }

  async addChecklistItem(
    user: CurrentUserPayload,
    taskId: string,
    dto: CreateChecklistItemDto,
  ): Promise<any> {
    const organizationId = user.organizationId;

    const task = await this.taskRepository.findOne({
      where: { id: taskId, organizationId },
      relations: {
        dossier: { customer: true },
        assignee: true,
        creator: true,
        checklistItems: true,
      },
    });

    const mutableTask = this.taskAccessPolicy.assertCanMutate(
      user,
      task,
      taskId,
    );

    const newItem = this.checklistItemRepository.create({
      taskId,
      title: dto.title,
      sortOrder: dto.sortOrder || 0,
      isCompleted: false,
    });

    mutableTask.checklistItems.push(newItem);
    this.recalculateTaskProgress(mutableTask);

    const savedTask = await this.taskRepository.save(mutableTask);

    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:org:${organizationId}:*`,
    );
    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:id:${taskId}:org:${organizationId}:*`,
    );

    return {
      data: this.toTaskResponseDto(savedTask, user),
      meta: {},
    };
  }

  async updateChecklistItem(
    user: CurrentUserPayload,
    taskId: string,
    itemId: string,
    dto: UpdateChecklistItemDto,
  ): Promise<any> {
    const organizationId = user.organizationId;

    const task = await this.taskRepository.findOne({
      where: { id: taskId, organizationId },
      relations: {
        dossier: { customer: true },
        assignee: true,
        creator: true,
        checklistItems: true,
      },
    });

    const mutableTask = this.taskAccessPolicy.assertCanMutate(
      user,
      task,
      taskId,
    );

    const item = mutableTask.checklistItems.find((i) => i.id === itemId);
    if (!item) {
      throw new NotFoundException(`Không tìm thấy việc phụ với ID "${itemId}"`);
    }

    if (dto.title !== undefined) item.title = dto.title;
    if (dto.sortOrder !== undefined) item.sortOrder = dto.sortOrder;
    if (dto.isCompleted !== undefined) {
      item.isCompleted = dto.isCompleted;
      item.completedAt = dto.isCompleted ? new Date() : undefined;
    }

    const previousStatus = mutableTask.status;
    const prevItemCompleted = item.isCompleted;
    const prevCompletedAt = item.completedAt;
    const prevTitle = item.title;
    const prevSortOrder = item.sortOrder;

    if (dto.title !== undefined) item.title = dto.title;
    if (dto.sortOrder !== undefined) item.sortOrder = dto.sortOrder;
    if (dto.isCompleted !== undefined) {
      item.isCompleted = dto.isCompleted;
      item.completedAt = dto.isCompleted ? new Date() : undefined;
    }

    this.recalculateTaskProgress(mutableTask);

    try {
      await this.assertCanSyncKpiOnTaskCompleted(
        user,
        previousStatus,
        mutableTask.kpiTargetId ?? null,
        mutableTask,
      );
    } catch (err) {
      item.title = prevTitle;
      item.sortOrder = prevSortOrder;
      item.isCompleted = prevItemCompleted;
      item.completedAt = prevCompletedAt;
      throw err;
    }

    const savedTask = await this.taskRepository.save(mutableTask);
    await this.syncKpiOnTaskCompleted(
      user,
      previousStatus,
      mutableTask.kpiTargetId ?? null,
      savedTask,
    );

    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:org:${organizationId}:*`,
    );
    await this.redisService.delByPattern(
      `skylux:tasks:v2::api:tasks:id:${taskId}:org:${organizationId}:*`,
    );

    return {
      data: this.toTaskResponseDto(savedTask, user),
      meta: {},
    };
  }

  private toTaskResponseDto(
    task: Task,
    user?: CurrentUserPayload,
    kpiLabelMap?: Map<string, string>,
    attachments?: AttachmentSummary[],
  ): any {
    const canViewTaskDossier =
      Boolean(task.dossier) &&
      task.dossier!.organizationId === task.organizationId &&
      (!user ||
        !this.dossierAccessPolicy ||
        this.dossierAccessPolicy.canViewDossier(user, task.dossier));

    return {
      id: task.id,
      organizationId: task.organizationId,
      dossierId:
        task.dossier && !canViewTaskDossier ? undefined : task.dossierId,
      title: task.title,
      description: task.description,
      priority: task.priority,
      status: task.status,
      progressPercent: task.progressPercent,
      startAt: task.startAt,
      dueAt: task.dueAt,
      completedAt: task.completedAt,
      completionNote: task.completionNote ?? null,
      assignedTo:
        task.assignee && task.assignee.organizationId !== task.organizationId
          ? undefined
          : task.assignedTo,
      createdBy: task.createdBy,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      assignee:
        task.assignee?.organizationId === task.organizationId
          ? {
              id: task.assignee.id,
              fullName: task.assignee.fullName,
              email: task.assignee.email,
              avatarUrl: task.assignee.avatarUrl,
            }
          : undefined,
      dossier: canViewTaskDossier
        ? {
            id: task.dossier!.id,
            name: task.dossier!.name,
            code: task.dossier!.code,
            displayCode: task.dossier!.displayCode ?? task.dossier!.code,
            status: task.dossier!.status,
            customer:
              task.dossier!.customer &&
              (!task.dossier!.customer.organizationId ||
                task.dossier!.customer.organizationId === task.organizationId)
                ? {
                    id: task.dossier!.customer.id,
                    code: task.dossier!.customer.code,
                    displayCode:
                      task.dossier!.customer.displayCode ??
                      task.dossier!.customer.code,
                    displayName: task.dossier!.customer.displayName,
                  }
                : undefined,
          }
        : undefined,
      checklistItems: task.checklistItems?.map((item) => ({
        id: item.id,
        title: item.title,
        isCompleted: item.isCompleted,
        sortOrder: item.sortOrder,
        completedAt: item.completedAt,
      })),
      kpiTargetId: task.kpiTargetId ?? null,
      kpiTarget:
        task.kpiTarget?.organizationId === task.organizationId
          ? {
              id: task.kpiTarget.id,
              metricCode: task.kpiTarget.metricCode,
              metricName:
                kpiLabelMap?.get(task.kpiTarget.metricCode) ??
                task.kpiTarget.metricCode,
              periodType: task.kpiTarget.periodType,
              periodStart: task.kpiTarget.periodStart,
              periodEnd: task.kpiTarget.periodEnd,
              targetValue: Number(task.kpiTarget.targetValue),
            }
          : undefined,
      ...(attachments !== undefined ? { attachments } : {}),
    };
  }

  private async resolveKpiLabelMap(
    organizationId: string,
  ): Promise<Map<string, string> | undefined> {
    if (
      !this.kpisService ||
      typeof this.kpisService.getMetricLabelMap !== 'function'
    ) {
      return undefined;
    }
    try {
      return await this.kpisService.getMetricLabelMap(organizationId);
    } catch {
      return undefined;
    }
  }

  private async assertKpiTargetAssignable(
    organizationId: string,
    kpiTargetId: string,
    expectedAssigneeId?: string | null,
  ): Promise<void> {
    if (!this.kpiTargetService) {
      throw new BadRequestException(
        'Dịch vụ kiểm tra chỉ tiêu KPI chưa sẵn sàng',
      );
    }
    await this.kpiTargetService.assertTargetAssignableToUser(
      organizationId,
      kpiTargetId,
      expectedAssigneeId,
    );
  }

  private toKpiActorContext(actor: CurrentUserPayload) {
    return {
      userId: actor.id,
      departmentId: actor.departmentId,
      fullName: actor.fullName,
      roles: actor.roles,
      permissions: actor.permissions,
    };
  }

  private isKpiCompletionSyncRequired(
    previousStatus: TaskStatus,
    previousKpiTargetId: string | null,
    nextTask: { kpiTargetId?: string | null; status: TaskStatus },
  ): nextTask is { kpiTargetId: string; status: TaskStatus.COMPLETED } {
    if (!nextTask.kpiTargetId || nextTask.status !== TaskStatus.COMPLETED) {
      return false;
    }
    const transitionedToCompleted = previousStatus !== TaskStatus.COMPLETED;
    const newlyLinkedToCompletedTask =
      previousStatus === TaskStatus.COMPLETED &&
      previousKpiTargetId !== nextTask.kpiTargetId;
    return transitionedToCompleted || newlyLinkedToCompletedTask;
  }

  private async assertCanSyncKpiOnTaskCompleted(
    actor: CurrentUserPayload,
    previousStatus: TaskStatus,
    previousKpiTargetId: string | null,
    nextTask: { kpiTargetId?: string | null; status: TaskStatus },
  ): Promise<void> {
    if (
      !this.kpiTargetService ||
      typeof this.kpiTargetService.assertActorCanRecordTaskLinkedCompletion !==
        'function' ||
      !this.isKpiCompletionSyncRequired(
        previousStatus,
        previousKpiTargetId,
        nextTask,
      )
    ) {
      return;
    }
    await this.kpiTargetService.assertActorCanRecordTaskLinkedCompletion(
      actor.organizationId,
      nextTask.kpiTargetId,
      this.toKpiActorContext(actor),
    );
  }

  private async notifyTaskCompleted(
    actor: CurrentUserPayload,
    savedTask: Task,
    kpiSynced: boolean,
    comment?: string,
  ): Promise<void> {
    const kpiNotifiedCreatorId =
      kpiSynced &&
      savedTask.kpiTarget?.createdBy &&
      savedTask.kpiTarget.createdBy !== savedTask.kpiTarget.userId
        ? savedTask.kpiTarget.createdBy
        : null;

    const recipients = [savedTask.createdBy, savedTask.assignedTo].filter(
      (recipientId): recipientId is string =>
        Boolean(recipientId && recipientId !== kpiNotifiedCreatorId),
    );

    const actorName = actor.fullName || 'Nhân sự';
    const noteSuffix = comment?.trim() ? ` Ghi chú: "${comment.trim()}".` : '';

    await dispatchNotifications(
      this.notificationsService,
      {
        organizationId: actor.organizationId,
        userIds: recipients,
        excludeUserId: actor.id,
        title: `Công việc đã hoàn thành: ${savedTask.title}`,
        content: `${actorName} đã đánh dấu hoàn thành công việc "${savedTask.title}".${noteSuffix}`,
        type: 'TASK',
        linkUrl: '/tasks',
        metadata: {
          taskId: savedTask.id,
          dossierId: savedTask.dossierId,
          action: 'COMPLETED',
        },
        contextLabel: `hoàn thành công việc ${savedTask.id}`,
      },
      this.logger,
    );
  }

  private async syncKpiOnTaskCompleted(
    actor: CurrentUserPayload,
    previousStatus: TaskStatus,
    previousKpiTargetId: string | null,
    savedTask: Task,
    note?: string,
  ): Promise<boolean> {
    if (
      !this.kpisService ||
      !this.isKpiCompletionSyncRequired(
        previousStatus,
        previousKpiTargetId,
        savedTask,
      )
    ) {
      return false;
    }

    try {
      await this.kpisService.recordTaskLinkedCompletion(
        actor.organizationId,
        savedTask.kpiTargetId,
        this.toKpiActorContext(actor),
        {
          taskId: savedTask.id,
          taskTitle: savedTask.title,
          note: note?.trim() || undefined,
        },
      );
      return true;
    } catch (error: unknown) {
      if (error instanceof ForbiddenException) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Không thể đồng bộ KPI ${savedTask.kpiTargetId} từ công việc ${savedTask.id}: ${reason}`,
      );
      return false;
    }
  }

  private recalculateTaskProgress(task: Task) {
    if (!task.checklistItems || task.checklistItems.length === 0) {
      if (task.status === TaskStatus.COMPLETED && !task.completedAt) {
        task.completedAt = new Date();
        task.progressPercent = 100;
      } else if (task.status === TaskStatus.TODO) {
        task.progressPercent = 0;
      }
      return;
    }

    const total = task.checklistItems.length;
    const completedCount = task.checklistItems.filter(
      (i) => i.isCompleted,
    ).length;
    const progress = Math.round((completedCount / total) * 100);

    task.progressPercent = progress;

    if (progress === 100) {
      task.status = TaskStatus.COMPLETED;
      if (!task.completedAt) {
        task.completedAt = new Date();
      }
    } else if (progress > 0) {
      task.status = TaskStatus.IN_PROGRESS;
      task.completedAt = undefined;
    } else {
      task.status = TaskStatus.TODO;
      task.completedAt = undefined;
    }
  }
}
