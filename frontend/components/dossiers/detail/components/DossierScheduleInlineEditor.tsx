'use client';

import React, { useEffect, useState } from 'react';
import { App, Button, DatePicker } from 'antd';
import { EditOutlined, LockOutlined } from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import { useUpdateDossierMetadata } from '@/hooks/dossiers';
import { hasPermission, isExecutiveAdmin } from '@/lib/authorization-policy';
import { useAuthStore } from '@/lib/stores/auth-store';
import type { UserProfile } from '@/types/auth';
import type { DossierItem } from '@/types/dossier';
import {
  formatScheduleDateIso,
  isScheduleRangeOrderValid,
  parseScheduleDateInput,
  SCHEDULE_RANGE_ORDER_ERROR,
} from '@/lib/schedule-date-utils';

type ScheduleDossierShape = Pick<
  DossierItem,
  | 'id'
  | 'startDate'
  | 'endDate'
  | 'status'
  | 'version'
  | 'salesUserId'
  | 'operatorUserId'
  | 'createdBy'
>;

export function canEditDossierSchedule(
  user: UserProfile | null | undefined,
  dossier?: Partial<ScheduleDossierShape> | null,
): boolean {
  if (!user || !dossier) return false;
  if (dossier.status === 'LOCKED') return false;

  if (
    isExecutiveAdmin(user) ||
    hasPermission(user.permissions, 'dossier.manage.all') ||
    hasPermission(user.permissions, '*')
  ) {
    return true;
  }

  const hasUpdatePerm =
    hasPermission(user.permissions, 'dossier.update') ||
    hasPermission(user.permissions, 'dossier.manage.own');
  if (!hasUpdatePerm) return false;

  if (user.roles?.includes('OPERATOR')) return true;

  return [dossier.salesUserId, dossier.operatorUserId, dossier.createdBy]
    .filter(Boolean)
    .includes(user.id);
}

export interface DossierScheduleInlineEditorProps {
  dossier?: Partial<ScheduleDossierShape> | null;
  compact?: boolean;
}

export const DossierScheduleInlineEditor: React.FC<
  DossierScheduleInlineEditorProps
> = ({ dossier, compact = false }) => {
  const { message } = App.useApp();
  const user = useAuthStore((state) => state.user);
  const updateMutation = useUpdateDossierMetadata();

  const [isEditing, setIsEditing] = useState(false);
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null]>([
    parseScheduleDateInput(dossier?.startDate),
    parseScheduleDateInput(dossier?.endDate),
  ]);

  useEffect(() => {
    if (!isEditing) {
      setRange([
        parseScheduleDateInput(dossier?.startDate),
        parseScheduleDateInput(dossier?.endDate),
      ]);
    }
  }, [dossier?.startDate, dossier?.endDate, isEditing]);

  if (!dossier?.id) return null;

  const isLocked = dossier.status === 'LOCKED';
  const canEdit = canEditDossierSchedule(user, dossier);

  if (isLocked) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] text-[var(--color-text-soft)]"
        data-testid="schedule-locked-readonly"
      >
        <LockOutlined />
        <span>Đã khóa lịch trình</span>
      </span>
    );
  }

  if (!canEdit) return null;

  if (!isEditing) {
    return (
      <Button
        size="small"
        type="link"
        icon={<EditOutlined />}
        className={`px-0 text-xs font-medium ${compact ? 'h-auto' : ''}`}
        onClick={() => {
          setRange([
            parseScheduleDateInput(dossier.startDate),
            parseScheduleDateInput(dossier.endDate),
          ]);
          setIsEditing(true);
        }}
      >
        {dossier.startDate ? 'Sửa lịch trình' : 'Thêm lịch trình'}
      </Button>
    );
  }

  const handleSave = async () => {
    const [start, end] = range;
    if (!start || !end) {
      message.warning('Vui lòng chọn đầy đủ ngày khởi hành và ngày kết thúc');
      return;
    }
    if (!isScheduleRangeOrderValid(start, end)) {
      message.error(SCHEDULE_RANGE_ORDER_ERROR);
      return;
    }

    try {
      await updateMutation.mutateAsync({
        id: dossier.id!,
        data: {
          startDate: formatScheduleDateIso(start),
          endDate: formatScheduleDateIso(end),
          ...(dossier.version !== undefined ? { version: dossier.version } : {}),
        },
      });
      message.success('Đã cập nhật ngày lịch trình hồ sơ');
      setIsEditing(false);
    } catch (err: any) {
      message.error(
        err?.response?.data?.message ||
          err?.message ||
          'Không thể cập nhật lịch trình hồ sơ',
      );
    }
  };

  return (
    <div className="space-y-1.5" data-testid="dossier-schedule-editor">
      <DatePicker.RangePicker
        size="small"
        format="DD/MM/YYYY"
        value={range}
        onChange={(values) => setRange([values?.[0] ?? null, values?.[1] ?? null])}
        placeholder={['Ngày bắt đầu', 'Ngày kết thúc']}
        allowClear={false}
        className="w-full"
      />
      <div className="flex items-center gap-1.5">
        <Button
          size="small"
          type="primary"
          loading={updateMutation.isPending}
          onClick={handleSave}
        >
          Lưu
        </Button>
        <Button
          size="small"
          disabled={updateMutation.isPending}
          onClick={() => setIsEditing(false)}
        >
          Hủy
        </Button>
      </div>
    </div>
  );
};
