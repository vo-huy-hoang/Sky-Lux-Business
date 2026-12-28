import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  Optional,
  MessageEvent,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { defer, interval, merge, Subject, Observable } from 'rxjs';
import { exhaustMap, filter, finalize, map, takeUntil } from 'rxjs/operators';
import { Notification } from './entities/notification.entity';
import {
  CreateNotificationDto,
  SAFE_INTERNAL_PATH_REGEX,
} from './dto/create-notification.dto';
import { QueryNotificationDto } from './dto/query-notification.dto';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { PaginatedResponse } from '../../common/interfaces/api-response.interface';
import { RedisService } from '../../common/redis/redis.service';
import { UserStatus } from '../../common/enums';
import {
  createTenantScopedRepository,
  TenantScopedRepositoryType,
} from '../../common/tenant';
import { AuthSessionStore } from '../auth/auth-session.store';
import { User } from '../users/entities/user.entity';

const DEFAULT_SSE_HEARTBEAT_MS = 25_000;
const MAX_NOTIFICATION_TITLE_LENGTH = 255;
const MAX_NOTIFICATION_TYPE_LENGTH = 50;

function truncateNotificationText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  return `${trimmed.slice(0, maxLength - 1)}…`;
}

export interface SendNotificationPayload {
  organizationId: string;
  userId: string;
  title: string;
  content: string;
  type?: string;
  linkUrl?: string;
  metadata?: Record<string, any>;
}

export interface SendManyNotificationsPayload {
  organizationId: string;
  userIds: Array<string | null | undefined>;
  excludeUserId?: string | null;
  title: string;
  content: string;
  type?: string;
  linkUrl?: string;
  metadata?: Record<string, any>;
  contextLabel?: string;
}

export interface NotificationDispatcher {
  notify(payload: SendNotificationPayload): Promise<unknown>;
  notifyMany?(payload: SendManyNotificationsPayload): Promise<void>;
}

async function deliverNotificationsToRecipients(
  deliverSingle: (payload: SendNotificationPayload) => Promise<unknown>,
  payload: SendManyNotificationsPayload,
  logger?: Pick<Logger, 'warn'>,
): Promise<void> {
  const recipients = [
    ...new Set(
      payload.userIds.filter(
        (id): id is string =>
          Boolean(
            id && (!payload.excludeUserId || id !== payload.excludeUserId),
          ),
      ),
    ),
  ];

  for (const userId of recipients) {
    try {
      await deliverSingle({
        organizationId: payload.organizationId,
        userId,
        title: payload.title,
        content: payload.content,
        type: payload.type,
        linkUrl: payload.linkUrl,
        metadata: payload.metadata,
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      logger?.warn(
        `Không thể gửi thông báo${payload.contextLabel ? ` (${payload.contextLabel})` : ''} tới ${userId}: ${reason}`,
      );
    }
  }
}

/**
 * Shared delivery seam for multi-recipient CRM notifications:
 * deduplicates recipients, excludes actor, and isolates per-recipient errors
 * so a soft-deleted/missing user never aborts remaining deliveries or caller flows.
 */
export async function dispatchNotifications(
  notificationsService: NotificationDispatcher | undefined,
  payload: SendManyNotificationsPayload,
  logger?: Pick<Logger, 'warn'>,
): Promise<void> {
  if (!notificationsService) {
    return;
  }

  if (typeof notificationsService.notifyMany === 'function') {
    await notificationsService.notifyMany(payload);
    return;
  }

  await deliverNotificationsToRecipients(
    (single) => notificationsService.notify(single),
    payload,
    logger,
  );
}

export interface NotificationEvent {
  type:
    | 'notification.created'
    | 'notification.read'
    | 'notification.unread_count'
    | 'payment.updated';
  organizationId: string;
  userId: string;
  data: any;
  targetUserIds?: string[];
  allowedRoles?: string[];
  allowedPermissions?: string[];
}

@Injectable()
export class NotificationsService implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly notificationRepository: TenantScopedRepositoryType<Notification>;
  private readonly userRepository: TenantScopedRepositoryType<User>;

  /**
   * RxJS Event Streams nội bộ cho phân hệ Realtime Notification
   */
  private readonly notificationEvent$ = new Subject<NotificationEvent>();
  private readonly organizationEvent$ = new Subject<NotificationEvent>();

  /**
   * Observable chỉ-đọc cho consumer nội bộ/kiểm thử (không lộ .next())
   */
  get notificationEvents$(): Observable<NotificationEvent> {
    return this.notificationEvent$.asObservable();
  }

  publishOrganizationEvent(event: {
    type: 'payment.updated';
    organizationId: string;
    data: any;
    targetUserIds?: string[];
    allowedRoles?: string[];
    allowedPermissions?: string[];
  }) {
    this.organizationEvent$.next({
      type: event.type,
      organizationId: event.organizationId,
      userId: '',
      data: event.data,
      targetUserIds: event.targetUserIds,
      allowedRoles: event.allowedRoles,
      allowedPermissions: event.allowedPermissions,
    });
  }

  constructor(
    @InjectRepository(Notification)
    notificationRepository: Repository<Notification>,
    @InjectRepository(User)
    userRepository: Repository<User>,
    @Optional()
    private readonly redisService?: RedisService,
    @Optional()
    private readonly authSessionStore?: AuthSessionStore,
  ) {
    this.notificationRepository = createTenantScopedRepository(
      notificationRepository,
    );
    this.userRepository = createTenantScopedRepository(userRepository);
  }

  /**
   * Gửi thông báo tới một người dùng trong tổ chức (Phương thức nghiệp vụ cốt lõi)
   */
  async notify(payload: SendNotificationPayload): Promise<Notification> {
    const recipient = await this.userRepository.findOne({
      where: { id: payload.userId, organizationId: payload.organizationId },
      select: { id: true },
    });
    if (!recipient) {
      throw new NotFoundException(
        'Không tìm thấy người nhận thông báo trong tổ chức',
      );
    }

    const safeLinkUrl =
      typeof payload.linkUrl === 'string' &&
      SAFE_INTERNAL_PATH_REGEX.test(payload.linkUrl.trim())
        ? payload.linkUrl.trim()
        : undefined;

    const notification = this.notificationRepository.create({
      organizationId: payload.organizationId,
      userId: payload.userId,
      title: truncateNotificationText(
        payload.title,
        MAX_NOTIFICATION_TITLE_LENGTH,
      ),
      content: payload.content.trim(),
      type: truncateNotificationText(
        payload.type?.trim() || 'SYSTEM',
        MAX_NOTIFICATION_TYPE_LENGTH,
      ),
      linkUrl: safeLinkUrl,
      metadata: payload.metadata,
      isRead: false,
    });

    const saved = await this.notificationRepository.save(notification);

    // Xóa cache TRƯỚC khi phát notification.created để mọi HTTP refetch đều đọc số mới nhất
    const unread = await this.refreshUnreadCount(
      saved.organizationId,
      saved.userId,
    );

    // Phát sự kiện thông báo mới qua SSE
    this.notificationEvent$.next({
      type: 'notification.created',
      organizationId: saved.organizationId,
      userId: saved.userId,
      data: saved,
    });

    // Cập nhật số lượng chưa đọc realtime
    this.notificationEvent$.next({
      type: 'notification.unread_count',
      organizationId: saved.organizationId,
      userId: saved.userId,
      data: unread,
    });

    return saved;
  }

  /**
   * Gửi thông báo an toàn tới nhiều người nhận: tự khử trùng, loại trừ actor,
   * cô lập lỗi theo từng người nhận để user đã xóa mềm không làm rớt thông báo khác.
   */
  async notifyMany(payload: SendManyNotificationsPayload): Promise<void> {
    await deliverNotificationsToRecipients(
      (single) => this.notify(single),
      payload,
      this.logger,
    );
  }

  /**
   * Tạo thông báo từ API REST
   */
  async create(
    createDto: CreateNotificationDto,
    user: CurrentUserPayload,
  ): Promise<Notification> {
    return this.notify({
      organizationId: user.organizationId,
      userId: createDto.userId,
      title: createDto.title,
      content: createDto.content,
      type: createDto.type,
      linkUrl: createDto.linkUrl,
      metadata: createDto.metadata,
    });
  }

  /**
   * Lấy danh sách thông báo có phân trang của người dùng hiện tại
   */
  async findAll(
    user: CurrentUserPayload,
    queryDto: QueryNotificationDto = {},
  ): Promise<PaginatedResponse<Notification>> {
    const page = Math.max(1, queryDto.page || 1);
    const limit = Math.max(1, Math.min(100, queryDto.limit || 20));

    const queryBuilder = this.notificationRepository
      .createQueryBuilder('notification')
      .where('notification.organizationId = :organizationId', {
        organizationId: user.organizationId,
      })
      .andWhere('notification.userId = :userId', { userId: user.id });

    if (queryDto.isRead !== undefined) {
      queryBuilder.andWhere('notification.isRead = :isRead', {
        isRead: queryDto.isRead,
      });
    }

    if (queryDto.type) {
      queryBuilder.andWhere('notification.type = :type', {
        type: queryDto.type,
      });
    }

    queryBuilder
      .orderBy('notification.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await queryBuilder.getManyAndCount();
    const totalPages = Math.ceil(total / limit);

    return {
      data: items,
      meta: {
        page,
        pageSize: limit,
        total,
        totalPages,
      },
    };
  }

  /**
   * Lấy chi tiết một thông báo
   */
  async findOne(id: string, user: CurrentUserPayload): Promise<Notification> {
    const notification = await this.notificationRepository.findOne({
      where: {
        id,
        organizationId: user.organizationId,
        userId: user.id,
      },
    });

    if (!notification) {
      throw new NotFoundException(`Không tìm thấy thông báo với ID "${id}"`);
    }

    return notification;
  }

  /**
   * Đếm số lượng thông báo chưa đọc của người dùng
   */
  async getUnreadCount(
    user: CurrentUserPayload,
  ): Promise<{ unreadCount: number }> {
    if (this.redisService) {
      const cacheKey = `notifications:unread:${user.organizationId}:${user.id}`;
      const cached = await this.redisService.get<number>(cacheKey);
      if (cached !== null && cached !== undefined) {
        return { unreadCount: Number(cached) };
      }
    }

    const unreadCount = await this.notificationRepository.count({
      where: {
        organizationId: user.organizationId,
        userId: user.id,
        isRead: false,
      },
    });

    if (this.redisService) {
      const cacheKey = `notifications:unread:${user.organizationId}:${user.id}`;
      await this.redisService.set(cacheKey, unreadCount, 300);
    }

    return { unreadCount };
  }

  /**
   * Đánh dấu một thông báo là đã đọc
   */
  async markAsRead(
    id: string,
    user: CurrentUserPayload,
  ): Promise<Notification> {
    const notification = await this.findOne(id, user);

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await this.notificationRepository.save(notification);

      const unread = await this.refreshUnreadCount(
        user.organizationId,
        user.id,
      );

      // Phát sự kiện đã đọc
      this.notificationEvent$.next({
        type: 'notification.read',
        organizationId: user.organizationId,
        userId: user.id,
        data: { id: notification.id },
      });

      // Phát số lượng chưa đọc mới
      this.notificationEvent$.next({
        type: 'notification.unread_count',
        organizationId: user.organizationId,
        userId: user.id,
        data: unread,
      });
    }

    return notification;
  }

  onModuleDestroy(): void {
    this.notificationEvent$.complete();
    this.organizationEvent$.complete();
  }

  /**
   * Đánh dấu tất cả thông báo của người dùng là đã đọc
   */
  async markAllAsRead(
    user: CurrentUserPayload,
  ): Promise<{ updatedCount: number }> {
    const result = await this.notificationRepository.update(
      {
        organizationId: user.organizationId,
        userId: user.id,
        isRead: false,
        deletedAt: IsNull(),
      },
      { isRead: true, readAt: new Date() },
    );

    const updatedCount = result.affected || 0;

    const unread = await this.refreshUnreadCount(user.organizationId, user.id);

    // Đồng bộ danh sách thông báo trên các tab đang mở
    this.notificationEvent$.next({
      type: 'notification.read',
      organizationId: user.organizationId,
      userId: user.id,
      data: { all: true },
    });

    // Phát số lượng chưa đọc thực tế (tránh lệch nếu có notify() song song)
    this.notificationEvent$.next({
      type: 'notification.unread_count',
      organizationId: user.organizationId,
      userId: user.id,
      data: unread,
    });

    return { updatedCount };
  }

  /**
   * Xóa mềm một thông báo (chỉ dành cho quản trị hệ thống)
   */
  async remove(id: string, user: CurrentUserPayload): Promise<void> {
    const notification = await this.findOne(id, user);
    await this.notificationRepository.softRemove(notification);

    const unread = !notification.isRead
      ? await this.refreshUnreadCount(user.organizationId, user.id)
      : null;

    this.notificationEvent$.next({
      type: 'notification.read',
      organizationId: user.organizationId,
      userId: user.id,
      data: { id: notification.id, removed: true },
    });

    if (unread) {
      this.notificationEvent$.next({
        type: 'notification.unread_count',
        organizationId: user.organizationId,
        userId: user.id,
        data: unread,
      });
    }
  }

  private async refreshUnreadCount(
    organizationId: string,
    userId: string,
  ): Promise<{ unreadCount: number }> {
    if (this.redisService) {
      const cacheKey = `notifications:unread:${organizationId}:${userId}`;
      await this.redisService.del(cacheKey);
    }
    return this.getUnreadCount({
      id: userId,
      organizationId,
    } as CurrentUserPayload);
  }

  /**
   * Đăng ký luồng SSE thời gian thực cho một người dùng cụ thể,
   * kèm heartbeat giữ kết nối qua proxy và kiểm tra thu hồi phiên định kỳ.
   */
  getNotificationsStream(
    user: CurrentUserPayload,
    options?: { heartbeatIntervalMs?: number },
  ): Observable<MessageEvent> {
    const heartbeatIntervalMs =
      options?.heartbeatIntervalMs ?? DEFAULT_SSE_HEARTBEAT_MS;

    return defer(() => {
      const sessionRevoked$ = new Subject<void>();

      const userEvents$ = this.notificationEvent$.pipe(
        filter(
          (evt) =>
            evt.organizationId === user.organizationId &&
            evt.userId === user.id,
        ),
        map((evt) => ({
          data: {
            type: evt.type,
            payload: evt.data,
          },
        })),
      );

      const organizationEvents$ = this.organizationEvent$.pipe(
        filter((evt) => this.canReceiveOrganizationEvent(evt, user)),
        map((evt) => ({
          data: {
            type: evt.type,
            payload: evt.data,
          },
        })),
      );

      const heartbeat$ = interval(heartbeatIntervalMs).pipe(
        exhaustMap(async () => {
          const stillValid = await this.isStreamSessionValid(user);
          if (!stillValid) {
            sessionRevoked$.next();
            sessionRevoked$.complete();
            return null;
          }
          return {
            data: {
              type: 'heartbeat',
              payload: { ts: Date.now() },
            },
          } as MessageEvent;
        }),
        filter((evt): evt is MessageEvent => evt !== null),
      );

      return merge(userEvents$, organizationEvents$, heartbeat$).pipe(
        takeUntil(sessionRevoked$),
        finalize(() => {
          if (!sessionRevoked$.closed) {
            sessionRevoked$.complete();
          }
        }),
      );
    });
  }

  private canReceiveOrganizationEvent(
    evt: NotificationEvent,
    user: CurrentUserPayload,
  ): boolean {
    if (evt.organizationId !== user.organizationId) {
      return false;
    }

    const hasScopeRestriction =
      evt.targetUserIds !== undefined ||
      evt.allowedRoles !== undefined ||
      evt.allowedPermissions !== undefined;
    if (!hasScopeRestriction) {
      return true;
    }

    if (evt.targetUserIds?.includes(user.id)) {
      return true;
    }
    if (
      evt.allowedRoles &&
      user.roles?.some((role) => evt.allowedRoles!.includes(role))
    ) {
      return true;
    }
    if (
      evt.allowedPermissions &&
      user.permissions?.some(
        (perm) => perm === '*' || evt.allowedPermissions!.includes(perm),
      )
    ) {
      return true;
    }

    return false;
  }

  private async isStreamSessionValid(
    user: CurrentUserPayload,
  ): Promise<boolean> {
    if (!this.authSessionStore || user.authVersion === undefined) {
      return true;
    }

    try {
      const meta = await this.authSessionStore.getAuthMeta(user.id);
      if (!meta) {
        return false;
      }
      if (
        meta.status !== UserStatus.ACTIVE ||
        meta.authVersion !== user.authVersion ||
        meta.organizationId !== user.organizationId ||
        meta.mustChangePassword
      ) {
        return false;
      }
      return true;
    } catch (error) {
      this.logger.warn(
        `Bỏ qua kiểm tra phiên SSE do lỗi tạm thời (user=${user.id}): ${(error as Error)?.message || error}`,
      );
      return true;
    }
  }
}
