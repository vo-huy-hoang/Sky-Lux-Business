'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Drawer, Skeleton, Tooltip } from 'antd';
import {
  BellOutlined,
  CheckOutlined,
  CheckCircleOutlined,
  CheckSquareOutlined,
  CloseOutlined,
  ClockCircleOutlined,
  DollarCircleOutlined,
  FileProtectOutlined,
  FolderOpenOutlined,
  ExclamationCircleOutlined,
  CloseCircleOutlined,
  ArrowRightOutlined,
  ReloadOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import { useUIStore } from '@/lib/stores/ui-store';
import { safeRedirectPath } from '@/lib/session-manager';
import {
  AppNotification,
  mapBackendToAppNotification,
} from '@/lib/notification-mapper';
import {
  useNotificationsQuery,
  useUnreadNotificationsCountQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
} from '@/hooks/useNotificationsRealtime';

const DRAWER_NOTIFICATION_LIMIT = 50;

function formatNotificationTime(createdAt?: string): string {
  if (!createdAt) return '';
  const date = new Date(createdAt);
  if (isNaN(date.getTime())) return '';

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return 'Vừa xong';
  if (diffMins < 60) return `${diffMins} phút trước`;
  if (diffHours < 24 && now.getDate() === date.getDate()) {
    return `Hôm nay ${date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
  }
  if (diffDays === 1 || (diffHours < 48 && now.getDate() - date.getDate() === 1)) {
    return `Hôm qua ${date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
  }

  return `${date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} · ${date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}`;
}

interface NotificationMeta {
  category: string;
  icon: React.ReactNode;
  statusClass: string;
}

function getNotificationMeta(item: AppNotification): NotificationMeta {
  const action = item.action;

  if (action === 'APPROVE' || action === 'APPROVED') {
    return {
      category: 'Đã duyệt',
      icon: <CheckCircleOutlined className="text-sm" />,
      statusClass: 'skylux-status-valid',
    };
  }

  if (action === 'COMPLETE' || action === 'COMPLETED') {
    return {
      category: 'Hoàn thành',
      icon: <CheckCircleOutlined className="text-sm" />,
      statusClass: 'skylux-status-valid',
    };
  }

  if (
    action === 'SUBMIT' ||
    action === 'RESUBMIT' ||
    action === 'START_REVIEW'
  ) {
    return {
      category: 'Thẩm định',
      icon: <FileProtectOutlined className="text-sm" />,
      statusClass: 'skylux-status-info',
    };
  }

  if (
    action === 'REQUEST_CHANGES' ||
    action === 'NEED_CHANGES' ||
    action === 'RETURN_TO_OPERATIONS' ||
    action === 'EXTENDED'
  ) {
    return {
      category: action === 'EXTENDED' ? 'Gia hạn' : 'Cần chỉnh sửa',
      icon: <ExclamationCircleOutlined className="text-sm" />,
      statusClass: 'skylux-status-warning',
    };
  }

  if (
    action === 'REJECT' ||
    action === 'REJECTED' ||
    action === 'CANCEL' ||
    action === 'CANCELLED'
  ) {
    return {
      category: 'Từ chối',
      icon: <CloseCircleOutlined className="text-sm" />,
      statusClass: 'skylux-status-danger',
    };
  }

  if (item.domainType === 'PAYMENT') {
    return {
      category: 'Thanh toán',
      icon: <DollarCircleOutlined className="text-sm" />,
      statusClass: 'skylux-status-valid',
    };
  }

  if (item.domainType === 'TASK') {
    return {
      category: 'Công việc',
      icon: <CheckSquareOutlined className="text-sm" />,
      statusClass: 'skylux-status-info',
    };
  }

  if (item.domainType === 'KPI') {
    return {
      category: 'KPI',
      icon: <TrophyOutlined className="text-sm" />,
      statusClass: 'skylux-status-purple',
    };
  }

  if (item.domainType === 'APPROVAL' || item.domainType === 'ESTIMATE') {
    return {
      category: item.domainType === 'ESTIMATE' ? 'Dự toán' : 'Phê duyệt',
      icon: <FileProtectOutlined className="text-sm" />,
      statusClass: 'skylux-status-info',
    };
  }

  if (item.domainType === 'DOSSIER') {
    return {
      category: action === 'LOCK' ? 'Đã khóa' : 'Hồ sơ',
      icon: <FolderOpenOutlined className="text-sm" />,
      statusClass: 'skylux-status-purple',
    };
  }

  if (item.type === 'success') {
    return {
      category: 'Thành công',
      icon: <CheckCircleOutlined className="text-sm" />,
      statusClass: 'skylux-status-valid',
    };
  }

  if (item.type === 'warning') {
    return {
      category: 'Cần chú ý',
      icon: <ExclamationCircleOutlined className="text-sm" />,
      statusClass: 'skylux-status-warning',
    };
  }

  if (item.type === 'error') {
    return {
      category: 'Cảnh báo',
      icon: <CloseCircleOutlined className="text-sm" />,
      statusClass: 'skylux-status-danger',
    };
  }

  return {
    category: 'Hệ thống',
    icon: <BellOutlined className="text-sm" />,
    statusClass: 'skylux-status-info',
  };
}

export function NotificationDrawer() {
  const router = useRouter();
  const open = useUIStore((state) => state.notificationsDrawerOpen);
  const setOpen = useUIStore((state) => state.setNotificationsDrawerOpen);

  const [activeFilter, setActiveFilter] = useState<'all' | 'unread'>('all');
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 480);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const allQuery = useNotificationsQuery(
    { limit: DRAWER_NOTIFICATION_LIMIT },
    { enabled: open },
  );
  const unreadQuery = useNotificationsQuery(
    { isRead: false, limit: DRAWER_NOTIFICATION_LIMIT },
    { enabled: open && activeFilter === 'unread' },
  );
  const { data: unreadCountData } = useUnreadNotificationsCountQuery();

  const activeQuery = activeFilter === 'unread' ? unreadQuery : allQuery;

  const displayedNotifications = useMemo<AppNotification[]>(() => {
    return (activeQuery.data?.data || []).map(mapBackendToAppNotification);
  }, [activeQuery.data?.data]);

  const markNotificationReadMutation = useMarkNotificationReadMutation();
  const markAllNotificationsReadMutation = useMarkAllNotificationsReadMutation();

  const allTotal =
    allQuery.data?.meta?.total ?? allQuery.data?.data?.length ?? 0;
  const activeTotal =
    activeQuery.data?.meta?.total ?? displayedNotifications.length;
  const unreadCount = unreadCountData?.unreadCount ?? 0;

  const handleCardClick = (item: AppNotification) => {
    if (!item.read) {
      markNotificationReadMutation.mutate(item.id);
    }
    const safeUrl = safeRedirectPath(item.actionUrl, '');
    if (safeUrl) {
      router.push(safeUrl);
      setOpen(false);
    }
  };

  const handleMarkSingleRead = (item: AppNotification) => {
    if (!item.read) {
      markNotificationReadMutation.mutate(item.id);
    }
  };

  return (
    <Drawer
      closable={false}
      placement="right"
      onClose={() => setOpen(false)}
      open={open}
      size={isMobile ? '100%' : 440}
      className="max-w-full"
      styles={{
        header: { display: 'none' },
        body: { padding: 0, background: 'var(--color-bg)', display: 'flex', flexDirection: 'column' },
      }}
    >
      {/* Luxury Corporate Header synchronized with globals.css tokens */}
      <div
        className="sticky top-0 z-10 px-5 pt-4 pb-0 shadow-[0_1px_3px_rgba(0,0,0,0.02)]"
        style={{
          background: 'var(--color-surface)',
          borderBottom: '1px solid var(--color-divider)',
        }}
      >
        {/* Top Header Row */}
        <div className="flex items-start justify-between gap-3 mb-1">
          <div>
            <div className="flex items-center gap-2.5">
              <h3
                className="text-base font-bold tracking-tight m-0"
                style={{ color: 'var(--color-text)' }}
              >
                Thông báo
              </h3>
              {unreadCount > 0 && (
                <span
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums"
                  style={{
                    background: 'var(--color-primary-soft)',
                    color: 'var(--color-primary-800)',
                    border: '1px solid var(--color-primary-soft-2)',
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ background: 'var(--color-gold-strong)' }}
                  />
                  {unreadCount} mới
                </span>
              )}
            </div>
            <p
              className="text-xs m-0 mt-0.5"
              style={{ color: 'var(--color-text-muted)' }}
            >
              Tiến trình hồ sơ và cập nhật phê duyệt
            </p>
          </div>

          {/* Top Actions */}
          <div className="flex items-center gap-1 pt-0.5">
            {unreadCount > 0 && (
              <Tooltip title="Đánh dấu tất cả đã đọc" placement="bottom">
                <button
                  type="button"
                  onClick={() => markAllNotificationsReadMutation.mutate()}
                  disabled={markAllNotificationsReadMutation.isPending}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer border border-transparent hover:bg-[var(--color-primary-soft)]"
                  style={{
                    color: 'var(--color-primary-700)',
                    background: 'transparent',
                  }}
                >
                  <CheckOutlined className="text-xs" />
                  <span className="hidden sm:inline">Đọc tất cả</span>
                </button>
              </Tooltip>
            )}

            {/* Close Button */}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-hover)] transition-colors ml-1 cursor-pointer border-0 bg-transparent"
              aria-label="Đóng"
            >
              <CloseOutlined className="text-sm" />
            </button>
          </div>
        </div>

        {/* Minimalist Corporate Underline Tabs */}
        <div className="flex items-center gap-6 mt-3" role="tablist" aria-label="Bộ lọc thông báo">
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === 'all'}
            onClick={() => setActiveFilter('all')}
            className="relative pb-2.5 text-xs font-semibold transition-all cursor-pointer border-0 bg-transparent flex items-center gap-2"
            style={{
              color: activeFilter === 'all' ? 'var(--color-primary-700)' : 'var(--color-text-muted)',
            }}
          >
            <span>Tất cả</span>
            <span
              className="text-[11px] px-1.5 py-0.2 rounded-full font-medium tabular-nums"
              style={{
                background: activeFilter === 'all' ? 'var(--color-primary-soft)' : 'var(--color-divider)',
                color: activeFilter === 'all' ? 'var(--color-primary-800)' : 'var(--color-text-soft)',
              }}
            >
              {allTotal}
            </span>
            {activeFilter === 'all' && (
              <span
                className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-t-full"
                style={{ background: 'var(--color-primary-700)' }}
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === 'unread'}
            onClick={() => setActiveFilter('unread')}
            className="relative pb-2.5 text-xs font-semibold transition-all cursor-pointer border-0 bg-transparent flex items-center gap-2"
            style={{
              color: activeFilter === 'unread' ? 'var(--color-primary-700)' : 'var(--color-text-muted)',
            }}
          >
            <span>Chưa đọc</span>
            {unreadCount > 0 ? (
              <span
                className="text-[11px] px-1.5 py-0.2 rounded-full font-semibold tabular-nums"
                style={{
                  background: 'var(--color-gold-soft)',
                  color: 'var(--color-gold-strong)',
                  border: '1px solid var(--color-warning-border)',
                }}
              >
                {unreadCount}
              </span>
            ) : (
              <span
                className="text-[11px] px-1.5 py-0.2 rounded-full font-medium tabular-nums"
                style={{
                  background: 'var(--color-divider)',
                  color: 'var(--color-text-soft)',
                }}
              >
                0
              </span>
            )}
            {activeFilter === 'unread' && (
              <span
                className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-t-full"
                style={{ background: 'var(--color-primary-700)' }}
              />
            )}
          </button>
        </div>
      </div>

      {/* Notification Items List */}
      <div className="flex-1 overflow-y-auto" style={{ background: 'var(--color-surface)' }}>
        {activeQuery.isLoading ? (
          <div className="divide-y" style={{ borderColor: 'var(--color-divider)' }} aria-busy="true" aria-label="Đang tải thông báo">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="px-5 py-4"
                style={{
                  borderBottom: '1px solid var(--color-divider)',
                }}
              >
                <Skeleton active paragraph={{ rows: 2 }} title={{ width: '65%' }} />
              </div>
            ))}
          </div>
        ) : activeQuery.isError ? (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
            <ExclamationCircleOutlined
              className="text-2xl mb-3"
              style={{ color: 'var(--color-danger)' }}
            />
            <h4
              className="text-sm font-bold mb-1"
              style={{ color: 'var(--color-text)' }}
            >
              Không thể tải danh sách thông báo
            </h4>
            <p
              className="text-xs max-w-[260px] leading-relaxed m-0"
              style={{ color: 'var(--color-text-muted)' }}
            >
              Đã xảy ra lỗi kết nối. Vui lòng thử tải lại.
            </p>
            <button
              type="button"
              onClick={() => void activeQuery.refetch()}
              className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer border"
              style={{
                color: 'var(--color-primary-700)',
                background: 'var(--color-surface)',
                borderColor: 'var(--color-border)',
              }}
            >
              <ReloadOutlined className="text-xs" />
              <span>Thử lại</span>
            </button>
          </div>
        ) : displayedNotifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
            <div className="mb-3 text-2xl">
              {activeFilter === 'unread' ? (
                <CheckCircleOutlined style={{ color: 'var(--color-primary-700)' }} />
              ) : (
                <BellOutlined style={{ color: 'var(--color-text-soft)' }} />
              )}
            </div>
            <h4
              className="text-sm font-bold mb-1"
              style={{ color: 'var(--color-text)' }}
            >
              {activeFilter === 'unread'
                ? 'Không có thông báo chưa đọc'
                : 'Chưa có thông báo nào'}
            </h4>
            <p
              className="text-xs max-w-[240px] leading-relaxed m-0"
              style={{ color: 'var(--color-text-muted)' }}
            >
              {activeFilter === 'unread'
                ? 'Tuyệt vời! Bạn đã cập nhật mọi thông tin quan trọng trong hệ thống.'
                : 'Khi có thay đổi về tiến trình hồ sơ hoặc phê duyệt, thông báo sẽ hiển thị ở đây.'}
            </p>
            {activeFilter === 'unread' && allTotal > 0 && (
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className="mt-4 text-xs font-semibold cursor-pointer bg-transparent border-0 flex items-center gap-1 mx-auto hover:underline"
                style={{ color: 'var(--color-primary-700)' }}
              >
                <span>Xem tất cả ({allTotal} thông báo)</span>
                <ArrowRightOutlined className="text-[10px]" />
              </button>
            )}
          </div>
        ) : (
          <div>
            {displayedNotifications.map((item) => {
              const meta = getNotificationMeta(item);
              const isUnread = !item.read;
              const safeUrl = safeRedirectPath(item.actionUrl, '');
              const isActionable = isUnread || Boolean(safeUrl);

              return (
                <article
                  key={item.id}
                  className="group relative px-5 py-3.5 transition-colors duration-150 hover:bg-[var(--color-surface-hover)]"
                  style={{
                    background: isUnread ? 'var(--color-primary-soft)' : 'var(--color-surface)',
                    borderBottom: '1px solid var(--color-divider)',
                  }}
                >
                  {/* Subtle Left Accent for Unread */}
                  {isUnread && (
                    <div
                      className="absolute left-0 top-0 bottom-0 w-[3px] pointer-events-none"
                      style={{ background: 'var(--color-gold-strong)' }}
                    />
                  )}

                  <div className="flex items-start gap-3">
                    {/* Naked Status Icon (no icon-in-a-box) */}
                    <span
                      className="shrink-0 mt-0.5 text-base pointer-events-none"
                      style={{
                        color: isUnread ? 'var(--color-primary-700)' : 'var(--color-text-muted)',
                      }}
                      aria-hidden="true"
                    >
                      {meta.icon}
                    </span>

                    {/* Main Content */}
                    <div className="flex-1 min-w-0">
                      {/* Header: Title + Category Tag + Unread Dot */}
                      <div className="flex items-start justify-between gap-2">
                        {isActionable ? (
                          <button
                            type="button"
                            onClick={() => handleCardClick(item)}
                            aria-label={`${item.title} — ${item.message}`}
                            className="flex items-center gap-1.5 min-w-0 flex-1 text-left bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-700)] after:content-[''] after:absolute after:inset-0 after:z-0"
                          >
                            {isUnread && (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ background: 'var(--color-gold-strong)' }}
                                title="Chưa đọc"
                              />
                            )}
                            <span
                              className="text-[13px] font-semibold leading-snug line-clamp-1 transition-colors"
                              style={{
                                color: isUnread ? 'var(--color-text)' : 'var(--color-text-muted)',
                              }}
                            >
                              {item.title}
                            </span>
                          </button>
                        ) : (
                          <span className="flex items-center gap-1.5 min-w-0 flex-1 text-left">
                            <span
                              className="text-[13px] font-semibold leading-snug line-clamp-1"
                              style={{ color: 'var(--color-text-muted)' }}
                            >
                              {item.title}
                            </span>
                          </span>
                        )}

                        {/* Tag using system status class from globals.css */}
                        <span
                          className={`ant-tag ${meta.statusClass} shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full pointer-events-none`}
                          style={{ margin: 0, height: 'auto', lineHeight: '18px' }}
                        >
                          {meta.category}
                        </span>
                      </div>

                      {/* Message Body */}
                      <p
                        className="text-xs mt-1 mb-2 leading-relaxed line-clamp-2 pointer-events-none"
                        style={{
                          color: isUnread ? 'var(--color-text)' : 'var(--color-text-muted)',
                          opacity: isUnread ? 0.92 : 0.8,
                        }}
                      >
                        {item.message}
                      </p>

                      {/* Footer Row: Timestamp + Actions */}
                      <div
                        className="flex items-center justify-between text-[11px]"
                        style={{ color: 'var(--color-text-soft)' }}
                      >
                        <div className="flex items-center gap-1 pointer-events-none">
                          <ClockCircleOutlined className="text-[10px]" />
                          <span>{formatNotificationTime(item.createdAt)}</span>
                        </div>

                        {/* Right Action Area */}
                        <div className="flex items-center gap-1.5">
                          {safeUrl && (
                            <span
                              className="inline-flex items-center gap-0.5 text-xs font-semibold transition-colors pointer-events-none"
                              style={{ color: 'var(--color-primary-700)' }}
                            >
                              <span>Chi tiết</span>
                              <ArrowRightOutlined className="text-[10px] transform group-hover:translate-x-0.5 transition-transform" />
                            </span>
                          )}

                          {isUnread && (
                            <div className="relative z-10 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity flex items-center gap-1 ml-1.5">
                              <Tooltip title="Đánh dấu đã đọc" placement="top">
                                <button
                                  type="button"
                                  onClick={() => handleMarkSingleRead(item)}
                                  className="w-6 h-6 rounded flex items-center justify-center transition-colors cursor-pointer border-0 bg-transparent hover:bg-[var(--color-surface)]"
                                  style={{ color: 'var(--color-primary-700)' }}
                                  aria-label="Đánh dấu đã đọc"
                                >
                                  <CheckOutlined className="text-[10px]" />
                                </button>
                              </Tooltip>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}

            {activeTotal > DRAWER_NOTIFICATION_LIMIT && (
              <p
                className="text-center text-xs py-3 m-0 tabular-nums"
                style={{ color: 'var(--color-text-soft)' }}
              >
                {activeFilter === 'unread'
                  ? `Hiển thị ${DRAWER_NOTIFICATION_LIMIT} thông báo chưa đọc gần nhất`
                  : `Hiển thị ${DRAWER_NOTIFICATION_LIMIT} thông báo gần nhất`}
              </p>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}

export default NotificationDrawer;
