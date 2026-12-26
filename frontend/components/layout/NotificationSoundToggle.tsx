'use client';

import React, { useCallback } from 'react';
import { Button, Tooltip } from 'antd';
import { MutedOutlined, SoundOutlined } from '@ant-design/icons';
import { notificationSound } from '@/lib/notification-sound';
import { useUIStore } from '@/lib/stores/ui-store';

export function NotificationSoundToggle() {
  const soundEnabled = useUIStore((state) => state.notificationSoundEnabled);
  const setNotificationSoundEnabled = useUIStore(
    (state) => state.setNotificationSoundEnabled,
  );

  const handleToggle = useCallback(() => {
    const nextEnabled = !soundEnabled;
    setNotificationSoundEnabled(nextEnabled);
    if (nextEnabled) {
      // Silently unlock Web Audio on user click without playing a test chime
      void notificationSound.unlock();
    }
  }, [setNotificationSoundEnabled, soundEnabled]);

  const tooltipTitle = soundEnabled
    ? 'Tắt âm thanh thông báo'
    : 'Bật âm thanh thông báo';

  return (
    <Tooltip title={tooltipTitle} trigger={['hover', 'focus']}>
      <Button
        type="text"
        shape="circle"
        aria-label="Âm thanh thông báo"
        aria-pressed={soundEnabled}
        onClick={handleToggle}
        icon={
          soundEnabled ? (
            <SoundOutlined className="text-[16px]" />
          ) : (
            <MutedOutlined className="text-[16px]" />
          )
        }
        className={`flex items-center justify-center min-w-[44px] min-h-[44px] hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-primary-900)] ${
          soundEnabled
            ? 'text-[var(--color-text-muted)]'
            : 'text-[var(--color-text-soft)]'
        }`}
      />
    </Tooltip>
  );
}
