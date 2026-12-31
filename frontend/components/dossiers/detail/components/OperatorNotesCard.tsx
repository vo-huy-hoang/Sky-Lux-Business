'use client';

import React, { useMemo, useState } from 'react';
import { App, Button, Input, Tag } from 'antd';
import {
  CheckCircleOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  FileExcelOutlined,
  LockOutlined,
  MessageOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { dateTime } from '../types';
import {
  cleanNoteText,
  parseImportReconciliationNote,
  type ParsedImportReconciliation,
} from '../utils/operator-note-parser';
import { parseCurrencyAmount } from '@/lib/financial-calculations';
import { useUpdateDossierMetadata } from '@/hooks/dossiers';
import { useAuthStore } from '@/lib/stores/auth-store';
import { canEditDossierNote } from '@/lib/authorization-policy';

export { cleanNoteText, parseImportReconciliationNote };

const OPERATOR_NOTE_MAX_LENGTH = 2000;

export interface OperatorNotesCardProps {
  estimate?: any;
  dossier?: any;
  isLocked?: boolean;
  className?: string;
}

interface OperatorNoteInlineEditorProps {
  dossierId: string;
  dossierVersion?: number;
  persistedDossierNote: string;
  onClose: () => void;
}

function extractApiErrorMessage(err: any, fallback: string): string {
  const apiMsg = err?.response?.data?.message;
  if (Array.isArray(apiMsg)) {
    const joined = apiMsg.filter(Boolean).join(', ');
    if (joined) return joined;
  }
  if (typeof apiMsg === 'string' && apiMsg.trim()) {
    return apiMsg;
  }
  if (typeof err?.message === 'string' && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

function OperatorNoteInlineEditor({
  dossierId,
  dossierVersion,
  persistedDossierNote,
  onClose,
}: OperatorNoteInlineEditorProps) {
  const { message } = App.useApp();
  const updateMutation = useUpdateDossierMetadata();
  const [draft, setDraft] = useState(persistedDossierNote);

  const handleSave = async () => {
    const trimmed = draft.trim();
    const currentPersisted = persistedDossierNote.trim();

    if (trimmed === currentPersisted) {
      onClose();
      return;
    }

    try {
      await updateMutation.mutateAsync({
        id: dossierId,
        data: {
          note: trimmed,
          ...(dossierVersion !== undefined ? { version: dossierVersion } : {}),
        },
      });
      message.success(
        trimmed
          ? 'Đã lưu ghi chú điều hành'
          : 'Đã xóa ghi chú điều hành',
      );
      onClose();
    } catch (err: any) {
      message.error(
        extractApiErrorMessage(err, 'Không thể lưu ghi chú điều hành'),
      );
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      if (!updateMutation.isPending) {
        void handleSave();
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (!updateMutation.isPending) {
        onClose();
      }
    }
  };

  return (
    <div
      className="rounded-xl border border-emerald-300/90 border-l-[3px] border-l-emerald-600 bg-white px-4 py-3 shadow-xs"
      data-testid="operator-note-editor"
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
          <MessageOutlined className="text-emerald-700" aria-hidden="true" />
          <span>Ghi chú từ điều hành</span>
        </div>
        <span className="hidden text-[11px] text-slate-400 sm:inline">
          Ctrl + Enter để lưu · Esc để hủy
        </span>
      </div>

      <Input.TextArea
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        rows={3}
        maxLength={OPERATOR_NOTE_MAX_LENGTH}
        showCount
        aria-label="Nội dung ghi chú điều hành"
        placeholder="Ví dụ: Khách yêu cầu ăn chay, đã cọc xe 7 chỗ, cần xuất hóa đơn VAT trước ngày đi..."
        disabled={updateMutation.isPending}
        className="resize-y text-[13px]"
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">
          Lưu trực tiếp vào hồ sơ, không ảnh hưởng dữ liệu đối soát Excel.
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="small"
            disabled={updateMutation.isPending}
            onClick={onClose}
          >
            Hủy
          </Button>
          <Button
            size="small"
            type="primary"
            loading={updateMutation.isPending}
            onClick={() => void handleSave()}
          >
            Lưu ghi chú
          </Button>
        </div>
      </div>
    </div>
  );
}

interface ExcelReconciliationStripProps {
  parsed: ParsedImportReconciliation;
  currency: string;
  operatorName: string;
  noteDate?: string;
  canQuickAddNote: boolean;
  onStartAddNote: () => void;
}

function ExcelReconciliationStrip({
  parsed,
  currency,
  operatorName,
  noteDate,
  canQuickAddNote,
  onStartAddNote,
}: ExcelReconciliationStripProps) {
  // Smart auto-expand: collapse quietly when MATCHED, auto-open when discrepancy exists
  const [expanded, setExpanded] = useState<boolean>(() => parsed.isAnomaly);

  const metrics = useMemo(() => {
    const items: Array<{
      key: string;
      label: string;
      value: string;
      accent?: 'profit';
    }> = [];
    if (parsed.sourceRevenue) {
      items.push({
        key: 'revenue',
        label: 'Doanh thu gốc (Excel)',
        value: parsed.sourceRevenue,
      });
    }
    if (parsed.sourceCost) {
      items.push({
        key: 'cost',
        label: 'Chi phí gốc (Excel)',
        value: parsed.sourceCost,
      });
    }
    if (parsed.sourceProfit) {
      items.push({
        key: 'profit',
        label: 'Lợi nhuận gốc (Excel)',
        value: parsed.sourceProfit,
        accent: 'profit',
      });
    }
    return items;
  }, [parsed.sourceRevenue, parsed.sourceCost, parsed.sourceProfit]);

  const containerToneClass =
    parsed.reconTone === 'error'
      ? 'border-rose-200/90 bg-rose-50/40'
      : parsed.reconTone === 'warning'
        ? 'border-amber-200/90 bg-amber-50/45'
        : 'border-slate-200/90 bg-slate-50/75';

  const tagColor =
    parsed.reconTone === 'matched'
      ? 'green'
      : parsed.reconTone === 'error'
        ? 'red'
        : 'orange';

  const gridColsClass =
    metrics.length >= 3
      ? 'sm:grid-cols-3'
      : metrics.length === 2
        ? 'sm:grid-cols-2'
        : 'sm:grid-cols-1';

  return (
    <div
      className={`rounded-xl border px-4 py-2.5 transition-colors ${containerToneClass}`}
      data-testid="operator-import-log-bar"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-xs">
          <FileExcelOutlined
            className="shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <span className="font-semibold text-slate-800">
            Nguồn dự toán Excel
          </span>
          {parsed.fileName && (
            <span
              className="max-w-[260px] truncate text-slate-600 sm:max-w-[380px]"
              title={parsed.fileName}
            >
              • {parsed.fileName}
            </span>
          )}
          {parsed.reconLabel && (
            <Tag
              color={tagColor}
              icon={
                parsed.reconTone === 'matched' ? (
                  <CheckCircleOutlined />
                ) : (
                  <ExclamationCircleOutlined />
                )
              }
              className="m-0 inline-flex items-center gap-1 border-0 text-[11px] font-semibold"
            >
              {parsed.reconLabel}
            </Tag>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canQuickAddNote && (
            <Button
              type="link"
              size="small"
              icon={<EditOutlined />}
              onClick={onStartAddNote}
              className="h-auto p-0 text-xs font-medium text-slate-600 hover:text-emerald-700"
            >
              + Thêm ghi chú điều hành
            </Button>
          )}
          <Button
            type="link"
            size="small"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="h-auto p-0 text-xs font-semibold text-emerald-700"
          >
            {expanded ? 'Thu gọn' : 'Xem số gốc'}
          </Button>
        </div>
      </div>

      {expanded && (
        <div
          className="mt-2.5 border-t border-slate-200/80 pt-3 text-xs"
          data-testid="excel-reconciliation-details"
        >
          {metrics.length > 0 && (
            <div className={`grid grid-cols-1 gap-2.5 ${gridColsClass}`}>
              {metrics.map((metric) => {
                const isNegativeProfit =
                  metric.accent === 'profit' &&
                  parseCurrencyAmount(metric.value, currency) < 0;
                const valueClass =
                  metric.accent === 'profit'
                    ? isNegativeProfit
                      ? 'text-rose-600'
                      : 'text-emerald-700'
                    : 'text-slate-900';

                return (
                  <div
                    key={metric.key}
                    className="rounded-lg border border-slate-200/80 bg-white px-3 py-2"
                  >
                    <div className="text-[11px] font-medium text-slate-500">
                      {metric.label}
                    </div>
                    <div
                      className={`mt-0.5 text-[13px] font-semibold tabular-nums ${valueClass}`}
                    >
                      {metric.value}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {parsed.resolutionNote && (
            <div className="mt-2 rounded-lg bg-white/80 px-3 py-1.5 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-700">
                Phương án đối soát:
              </span>{' '}
              {parsed.resolutionNote}
            </div>
          )}

          {parsed.extraLines.length > 0 && (
            <p className="mt-2 mb-0 whitespace-pre-line break-words text-[12px] leading-relaxed text-slate-600">
              {parsed.extraLines.join('\n')}
            </p>
          )}

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              Nạp bởi{' '}
              <span className="font-semibold text-slate-600">
                {operatorName}
              </span>
            </span>
            {noteDate && <span>{dateTime(noteDate)}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export function OperatorNotesCard({
  estimate,
  dossier,
  isLocked,
  className = '',
}: OperatorNotesCardProps) {
  const user = useAuthStore((state) => state.user);
  const [isEditing, setIsEditing] = useState(false);

  const operatorName =
    dossier?.operatorUser?.fullName ||
    dossier?.operatorUser?.name ||
    'Bộ phận Điều hành';

  const currency = estimate?.currency || dossier?.currency || 'VND';
  const resolvedIsLocked = Boolean(isLocked || dossier?.status === 'LOCKED');
  const canEdit = canEditDossierNote(user, dossier, resolvedIsLocked);

  const parsedImport = useMemo(
    () => parseImportReconciliationNote(estimate?.note, currency),
    [estimate?.note, currency],
  );

  const persistedDossierNote =
    typeof dossier?.note === 'string' ? dossier.note.trim() : '';
  const legacyEstimateNote =
    !parsedImport.isImportLog && typeof estimate?.note === 'string'
      ? cleanNoteText(estimate.note, currency).trim()
      : '';

  const hasPersistedNote = Boolean(persistedDossierNote);
  const hasLegacyEstimateNote = Boolean(legacyEstimateNote);
  const showEditor = Boolean(isEditing && canEdit && dossier?.id);

  const importNoteDate = estimate?.updatedAt || dossier?.updatedAt;

  if (
    !parsedImport.isImportLog &&
    !hasPersistedNote &&
    !hasLegacyEstimateNote &&
    !canEdit &&
    !dossier?.operatorUser
  ) {
    return null;
  }

  return (
    <div className={`space-y-2.5 ${className}`} data-testid="operator-notes-section">
      {/* 1. Ghi chú từ điều hành (dossier.note — tách biệt hoàn toàn khỏi estimate.note) */}
      {showEditor ? (
        <OperatorNoteInlineEditor
          key={dossier.id}
          dossierId={dossier.id}
          dossierVersion={dossier.version}
          persistedDossierNote={persistedDossierNote}
          onClose={() => setIsEditing(false)}
        />
      ) : hasPersistedNote ? (
        <div
          className="rounded-xl border border-emerald-200/80 border-l-[3px] border-l-emerald-600 bg-emerald-50/35 px-4 py-3"
          data-testid="operator-human-note-card"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
              <UserOutlined aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <MessageOutlined
                    className="text-emerald-700"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-slate-900">
                    Ghi chú từ điều hành
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="font-semibold text-emerald-800">
                    {operatorName}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  {dossier?.updatedAt && (
                    <span className="text-[11px] text-slate-400">
                      {dateTime(dossier.updatedAt)}
                    </span>
                  )}
                  {canEdit && (
                    <Button
                      type="link"
                      size="small"
                      icon={<EditOutlined />}
                      onClick={() => setIsEditing(true)}
                      className="h-auto p-0 text-xs font-semibold text-emerald-700"
                    >
                      Sửa
                    </Button>
                  )}
                </div>
              </div>
              <p className="mt-1.5 mb-0 whitespace-pre-line break-words text-[13px] leading-relaxed text-slate-800">
                {persistedDossierNote}
              </p>
            </div>
          </div>
        </div>
      ) : hasLegacyEstimateNote ? (
        <div
          className="rounded-xl border border-slate-200/90 border-l-[3px] border-l-emerald-600/70 bg-slate-50/75 px-4 py-3"
          data-testid="operator-legacy-estimate-note-card"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
              <UserOutlined aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <MessageOutlined
                    className="text-emerald-700"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-slate-900">
                    Ghi chú từ điều hành
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="font-semibold text-emerald-800">
                    {operatorName}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  {(estimate?.updatedAt || dossier?.updatedAt) && (
                    <span className="text-[11px] text-slate-400">
                      {dateTime(estimate?.updatedAt || dossier?.updatedAt)}
                    </span>
                  )}
                  {canEdit && (
                    <Button
                      type="link"
                      size="small"
                      icon={<EditOutlined />}
                      onClick={() => setIsEditing(true)}
                      className="h-auto p-0 text-xs font-semibold text-emerald-700"
                    >
                      + Thêm ghi chú điều hành
                    </Button>
                  )}
                </div>
              </div>
              <p className="mt-1.5 mb-0 whitespace-pre-line break-words text-[13px] leading-relaxed text-slate-700">
                {legacyEstimateNote}
              </p>
            </div>
          </div>
        </div>
      ) : !parsedImport.isImportLog ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-2.5 text-xs"
          data-testid="operator-note-empty-strip"
        >
          <div className="flex flex-wrap items-center gap-2 text-slate-500">
            <MessageOutlined className="text-slate-400" aria-hidden="true" />
            <span className="font-semibold text-slate-700">
              Ghi chú từ điều hành
            </span>
            <span className="text-slate-400">•</span>
            <span>Chưa có ghi chú nội bộ</span>
          </div>
          {canEdit ? (
            <Button
              type="link"
              size="small"
              icon={<EditOutlined />}
              onClick={() => setIsEditing(true)}
              className="h-auto p-0 text-xs font-semibold text-emerald-700"
            >
              + Thêm ghi chú
            </Button>
          ) : resolvedIsLocked ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <LockOutlined aria-hidden="true" />
              <span>Đã khóa</span>
            </span>
          ) : null}
        </div>
      ) : null}

      {/* 1b. Nếu có cả ghi chú hồ sơ mới lẫn ghi chú dự toán thủ công cũ, giữ hiển thị tham chiếu chỉ đọc */}
      {hasPersistedNote && hasLegacyEstimateNote && (
        <div
          className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600"
          data-testid="operator-legacy-estimate-note-ref"
        >
          <span className="font-semibold text-slate-700">
            Ghi chú bản dự toán:
          </span>{' '}
          <span className="whitespace-pre-line break-words">
            {legacyEstimateNote}
          </span>
        </div>
      )}

      {/* 2. Thanh đối soát nguồn Excel (Tách riêng hoàn toàn khỏi ghi chú điều hành) */}
      {parsedImport.isImportLog && (
        <ExcelReconciliationStrip
          key={parsedImport.reconStatus || 'import'}
          parsed={parsedImport}
          currency={currency}
          operatorName={operatorName}
          noteDate={importNoteDate}
          canQuickAddNote={Boolean(!hasPersistedNote && !showEditor && canEdit)}
          onStartAddNote={() => setIsEditing(true)}
        />
      )}
    </div>
  );
}

export default OperatorNotesCard;
