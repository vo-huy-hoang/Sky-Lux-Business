import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { Notification } from './entities/notification.entity';
import { User } from '../users/entities/user.entity';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { RedisService } from '../../common/redis/redis.service';
import { AuthSessionStore } from '../auth/auth-session.store';
import { UserStatus } from '../../common/enums';
import { firstValueFrom, lastValueFrom, take, toArray } from 'rxjs';

describe('NotificationsService', () => {
  let service: NotificationsService;

  const mockUser: CurrentUserPayload = {
    id: 'user-uuid-1',
    organizationId: 'org-uuid-1',
    employeeCode: 'EMP001',
    fullName: 'Nguyễn Văn A',
    email: 'a@skylux.com',
    roles: ['OPERATOR'],
    permissions: ['*'],
  };

  const mockNotification: Notification = {
    id: 'notif-uuid-1',
    organizationId: 'org-uuid-1',
    userId: 'user-uuid-1',
    title: 'Hồ sơ đã được gửi duyệt',
    content: 'Sales vừa nộp hồ sơ tour Đà Nẵng',
    type: 'DOSSIER',
    linkUrl: '/dossiers/dossier-1',
    isRead: false,
    readAt: undefined,
    metadata: { dossierId: 'dossier-1' },
    createdAt: new Date(),
    updatedAt: new Date(),
  } as unknown as Notification;

  const mockRepository = {
    create: jest
      .fn()
      .mockImplementation((dto) => ({ ...dto, id: 'notif-uuid-1' })),
    save: jest
      .fn()
      .mockImplementation((item) =>
        Promise.resolve({ ...item, id: item.id || 'notif-uuid-1' }),
      ),
    findOne: jest.fn(),
    count: jest.fn().mockResolvedValue(1),
    update: jest.fn().mockResolvedValue({ affected: 0 }),
    softRemove: jest.fn().mockResolvedValue(undefined),
    createQueryBuilder: jest.fn(),
  };

  const mockUserRepository = {
    findOne: jest.fn(),
  };

  const mockRedisService = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  };

  const mockAuthSessionStore = {
    getAuthMeta: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockUserRepository.findOne.mockResolvedValue({ id: mockUser.id });
    mockRedisService.get.mockResolvedValue(null);
    mockRedisService.set.mockResolvedValue(undefined);
    mockRedisService.del.mockResolvedValue(undefined);
    mockAuthSessionStore.getAuthMeta.mockResolvedValue({
      id: mockUser.id,
      organizationId: mockUser.organizationId,
      status: UserStatus.ACTIVE,
      authVersion: 1,
      mustChangePassword: false,
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: getRepositoryToken(Notification),
          useValue: mockRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepository,
        },
        {
          provide: RedisService,
          useValue: mockRedisService,
        },
        {
          provide: AuthSessionStore,
          useValue: mockAuthSessionStore,
        },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('notify', () => {
    it('should save notification and emit created + unread_count events', async () => {
      const events: any[] = [];
      const sub = service.notificationEvents$.subscribe((evt) =>
        events.push(evt),
      );

      const result = await service.notify({
        organizationId: 'org-uuid-1',
        userId: 'user-uuid-1',
        title: 'Hồ sơ mới',
        content: 'Nội dung hồ sơ',
        type: 'DOSSIER',
        linkUrl: '/dossiers/1',
      });

      expect(mockRepository.create).toHaveBeenCalled();
      expect(mockRepository.save).toHaveBeenCalled();
      expect(result.title).toBe('Hồ sơ mới');
      expect(result.linkUrl).toBe('/dossiers/1');
      expect(events.length).toBe(2);
      expect(events[0].type).toBe('notification.created');
      expect(events[1].type).toBe('notification.unread_count');

      sub.unsubscribe();
    });

    it('should strip unsafe external, protocol-relative, or encoded linkUrl before persisting', async () => {
      const protocolRelative = await service.notify({
        organizationId: 'org-uuid-1',
        userId: 'user-uuid-1',
        title: 'Link test',
        content: 'Nội dung',
        linkUrl: '//evil.example/phish',
      });
      const encodedSlash = await service.notify({
        organizationId: 'org-uuid-1',
        userId: 'user-uuid-1',
        title: 'Link test encoded',
        content: 'Nội dung',
        linkUrl: '/%2Fevil.example/phish',
      });

      expect(protocolRelative.linkUrl).toBeUndefined();
      expect(encodedSlash.linkUrl).toBeUndefined();
    });

    it('truncates title > 255 chars and type > 50 chars and clears Redis unread cache BEFORE emitting notification.created', async () => {
      const order: string[] = [];
      mockRedisService.del.mockImplementation(async () => {
        order.push('redis.del');
      });
      const sub = service.notificationEvents$.subscribe((evt) => {
        order.push(evt.type);
      });

      const longTitle = 'A'.repeat(290);
      const longType = 'CUSTOM_NOTIFICATION_TYPE_'.repeat(3);

      const saved = await service.notify({
        organizationId: 'org-uuid-1',
        userId: 'user-uuid-1',
        title: longTitle,
        content: 'Nội dung',
        type: longType,
      });

      expect(saved.title.length).toBe(255);
      expect(saved.title.endsWith('…')).toBe(true);
      expect(saved.type.length).toBe(50);
      expect(order).toEqual([
        'redis.del',
        'notification.created',
        'notification.unread_count',
      ]);

      sub.unsubscribe();
    });
  });

  describe('notifyMany', () => {
    it('deduplicates recipients, excludes actor, and isolates soft-deleted user failures', async () => {
      mockUserRepository.findOne.mockImplementation(async ({ where }: any) => {
        if (where.id === 'deleted-user') return null;
        return { id: where.id };
      });

      await service.notifyMany({
        organizationId: 'org-uuid-1',
        userIds: [
          'actor-1',
          'deleted-user',
          'active-user-1',
          'active-user-1',
          null,
          'active-user-2',
        ],
        excludeUserId: 'actor-1',
        title: 'Thông báo nhóm',
        content: 'Nội dung',
        type: 'DOSSIER',
        contextLabel: 'unit-test',
      });

      expect(mockRepository.save).toHaveBeenCalledTimes(2);
      expect(mockRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'active-user-1' }),
      );
      expect(mockRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'active-user-2' }),
      );
    });
  });

  describe('findAll', () => {
    it('should query with user organization and user id', async () => {
      const qb: any = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[mockNotification], 1]),
      };
      mockRepository.createQueryBuilder.mockReturnValue(qb);

      const res = await service.findAll(mockUser, {
        page: 1,
        limit: 10,
        isRead: false,
        type: 'DOSSIER',
      });

      expect(res.data.length).toBe(1);
      expect(res.meta.total).toBe(1);
      expect(res.meta.totalPages).toBe(1);
      expect(qb.where).toHaveBeenCalledWith(
        'notification.organizationId = :organizationId',
        {
          organizationId: mockUser.organizationId,
        },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'notification.userId = :userId',
        { userId: mockUser.id },
      );
    });
  });

  describe('findOne', () => {
    it('should return notification when found', async () => {
      mockRepository.findOne.mockResolvedValue(mockNotification);

      const res = await service.findOne('notif-uuid-1', mockUser);
      expect(res).toEqual(mockNotification);
    });

    it('should throw NotFoundException when not found', async () => {
      mockRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne('non-existent', mockUser)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getUnreadCount', () => {
    it('should count unread notifications', async () => {
      mockRepository.count.mockResolvedValue(3);

      const res = await service.getUnreadCount(mockUser);
      expect(res.unreadCount).toBe(3);
      expect(mockRepository.count).toHaveBeenCalledWith({
        where: {
          organizationId: mockUser.organizationId,
          userId: mockUser.id,
          isRead: false,
        },
      });
    });
  });

  describe('markAsRead', () => {
    it('should update unread notification to read and emit events', async () => {
      const unreadItem = { ...mockNotification, isRead: false };
      mockRepository.findOne.mockResolvedValue(unreadItem);
      mockRepository.save.mockImplementation((item) => Promise.resolve(item));
      mockRepository.count.mockResolvedValue(0);

      const events: any[] = [];
      const sub = service.notificationEvents$.subscribe((evt) =>
        events.push(evt),
      );

      const res = await service.markAsRead('notif-uuid-1', mockUser);

      expect(res.isRead).toBe(true);
      expect(res.readAt).toBeDefined();
      expect(events.length).toBe(2);
      expect(events[0].type).toBe('notification.read');
      expect(events[1].type).toBe('notification.unread_count');

      sub.unsubscribe();
    });
  });

  describe('markAllAsRead', () => {
    it('should execute tenant-scoped soft-delete-safe bulk update, recompute unread count, and emit read + unread_count events', async () => {
      mockRepository.update.mockResolvedValue({ affected: 5 });
      mockRepository.count.mockResolvedValue(0);

      const events: any[] = [];
      const sub = service.notificationEvents$.subscribe((evt) =>
        events.push(evt),
      );

      const res = await service.markAllAsRead(mockUser);

      expect(res.updatedCount).toBe(5);
      expect(mockRepository.update).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: mockUser.organizationId,
          userId: mockUser.id,
          isRead: false,
          deletedAt: expect.objectContaining({ _type: 'isNull' }),
        }),
        expect.objectContaining({
          isRead: true,
          readAt: expect.any(Date),
        }),
      );
      expect(events.length).toBe(2);
      expect(events[0].type).toBe('notification.read');
      expect(events[0].data).toEqual({ all: true });
      expect(events[1].type).toBe('notification.unread_count');
      expect(events[1].data.unreadCount).toBe(0);

      sub.unsubscribe();
    });
  });

  describe('remove', () => {
    it('should soft-remove notification and emit read + updated unread_count events', async () => {
      mockRepository.findOne.mockResolvedValue(mockNotification);
      mockRepository.count.mockResolvedValue(0);

      const events: any[] = [];
      const sub = service.notificationEvents$.subscribe((evt) =>
        events.push(evt),
      );

      await service.remove('notif-uuid-1', mockUser);

      expect(mockRepository.softRemove).toHaveBeenCalledWith(mockNotification);
      expect(events.length).toBe(2);
      expect(events[0].type).toBe('notification.read');
      expect(events[1].type).toBe('notification.unread_count');

      sub.unsubscribe();
    });
  });

  describe('getNotificationsStream', () => {
    it('should stream only notifications matching user and organization', async () => {
      const stream$ = service.getNotificationsStream(mockUser, {
        heartbeatIntervalMs: 60_000,
      });

      const promise = firstValueFrom(stream$);

      await service.notify({
        organizationId: mockUser.organizationId,
        userId: 'other-user',
        title: 'Not for you',
        content: 'Hidden',
        type: 'SYSTEM',
      });

      await service.notify({
        organizationId: mockUser.organizationId,
        userId: mockUser.id,
        title: mockNotification.title,
        content: mockNotification.content,
        type: 'DOSSIER',
        linkUrl: mockNotification.linkUrl,
      });

      const messageEvent = await promise;
      expect((messageEvent.data as any).type).toBe('notification.created');
      expect((messageEvent.data as any).payload.title).toBe(
        mockNotification.title,
      );
    });

    it('should filter scoped organization payment events to authorized users only', async () => {
      const unrelatedSales: CurrentUserPayload = {
        ...mockUser,
        id: 'sales-other',
        roles: ['SALES'],
        permissions: ['dossier.view.own'],
      };
      const assignedSales: CurrentUserPayload = {
        ...mockUser,
        id: 'sales-owner',
        roles: ['SALES'],
        permissions: ['dossier.view.own'],
      };
      const accountantUser: CurrentUserPayload = {
        ...mockUser,
        id: 'acc-1',
        roles: ['ACCOUNTANT'],
        permissions: ['finance.manage'],
      };

      const unrelatedEvents: any[] = [];
      const unrelatedSub = service
        .getNotificationsStream(unrelatedSales, { heartbeatIntervalMs: 60_000 })
        .subscribe((evt) => unrelatedEvents.push(evt));

      const assignedPromise = firstValueFrom(
        service.getNotificationsStream(assignedSales, {
          heartbeatIntervalMs: 60_000,
        }),
      );
      const accountantPromise = firstValueFrom(
        service.getNotificationsStream(accountantUser, {
          heartbeatIntervalMs: 60_000,
        }),
      );

      service.publishOrganizationEvent({
        type: 'payment.updated',
        organizationId: mockUser.organizationId,
        data: { dossierId: 'dos-1', paymentId: 'pay-1' },
        targetUserIds: ['sales-owner'],
        allowedRoles: ['ACCOUNTANT', 'CEO_ADMIN'],
        allowedPermissions: ['finance.manage'],
      });

      const [assignedEvt, accountantEvt] = await Promise.all([
        assignedPromise,
        accountantPromise,
      ]);

      expect((assignedEvt.data as any).type).toBe('payment.updated');
      expect((accountantEvt.data as any).type).toBe('payment.updated');
      expect(unrelatedEvents).toHaveLength(0);

      unrelatedSub.unsubscribe();
    });

    it('should emit heartbeat events and terminate SSE stream when session is revoked', async () => {
      const userWithVersion: CurrentUserPayload = {
        ...mockUser,
        authVersion: 1,
      };

      mockAuthSessionStore.getAuthMeta
        .mockResolvedValueOnce({
          id: mockUser.id,
          organizationId: mockUser.organizationId,
          status: UserStatus.ACTIVE,
          authVersion: 1,
          mustChangePassword: false,
        })
        .mockResolvedValueOnce({
          id: mockUser.id,
          organizationId: mockUser.organizationId,
          status: UserStatus.LOCKED,
          authVersion: 2,
          mustChangePassword: false,
        });

      const emitted = await lastValueFrom(
        service
          .getNotificationsStream(userWithVersion, { heartbeatIntervalMs: 15 })
          .pipe(take(5), toArray()),
      );

      expect(emitted).toHaveLength(1);
      expect((emitted[0].data as any).type).toBe('heartbeat');
      expect(mockAuthSessionStore.getAuthMeta).toHaveBeenCalledTimes(2);
    });
  });
});
