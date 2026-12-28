"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { App, Breadcrumb, Button, Space, Tag, Tooltip, Popconfirm } from "antd";
import {
  ArrowLeftOutlined,
  FilePdfOutlined,
  EditOutlined,
  DownloadOutlined,
  DeleteOutlined,
} from "@ant-design/icons";
import { useAuthStore } from "@/lib/stores/auth-store";
import {
  useDeleteDossier,
  useDossierDisplayCodeHistory,
  useUpdateDossierDisplayCode,
} from "@/hooks/dossiers";
import { DossierDangerDeleteModal } from "@/components/dossiers/DossierDangerDeleteModal";
import { DisplayCodeEditModal } from "@/components/common/DisplayCodeEditModal";
import { DossierItem } from "@/types/dossier";
import { EstimateItem, EstimateStatus } from "@/types/estimate";
import { getDossierDeleteEligibility } from "@/lib/dossier-delete-policy";
import {
  canEditDossierDisplayCode,
  matchesActorFlagOrRole,
} from "@/lib/authorization-policy";
import { getDisplayCode } from "@/lib/display-code";
import { estimatesService } from "@/services/estimates.service";
import { dossiersService } from "@/services/dossiers.service";
import {
  buildDossierPdfDefinition,
  loadDossierPdfLogo,
} from "@/lib/dossier-pdf";

export interface DossierHeaderProps {
  dossier: Partial<DossierItem> | null | undefined;
  isDrawer?: boolean;
  isOperator?: boolean;
  isCeoAdmin?: boolean;
  hasPayments?: boolean;
  currentEstimate?: EstimateItem;
  onDeleted?: () => void;
}

export function DossierHeader({
  dossier,
  isDrawer = false,
  isOperator = false,
  isCeoAdmin = false,
  hasPayments = false,
  currentEstimate,
  onDeleted,
}: DossierHeaderProps) {
  const { message } = App.useApp();
  const router = useRouter();
  const [dangerModalOpen, setDangerModalOpen] = useState(false);
  const [displayCodeModalOpen, setDisplayCodeModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const currentUser = useAuthStore((state) => state.user);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const hasRole = useAuthStore((state) => state.hasRole);

  const deleteDossierMutation = useDeleteDossier();
  const updateDisplayCodeMutation = useUpdateDossierDisplayCode();
  const displayCodeHistoryQuery = useDossierDisplayCodeHistory(dossier?.id, {
    enabled: displayCodeModalOpen && Boolean(dossier?.id),
  });

  const isLocked = dossier?.status === "LOCKED";
  const displayCode = getDisplayCode(dossier);
  const hasCustomDisplayCode = Boolean(
    dossier?.displayCode &&
      dossier?.code &&
      dossier.displayCode.trim().toUpperCase() !==
        dossier.code.trim().toUpperCase(),
  );
  const canEditDisplayCode = canEditDossierDisplayCode(
    currentUser,
    dossier,
    isLocked,
  );

  const handleDisplayCodeSubmit = async (values: {
    displayCode: string;
    reason: string;
  }) => {
    if (!dossier?.id) return;
    try {
      await updateDisplayCodeMutation.mutateAsync({
        id: dossier.id,
        payload: {
          ...values,
          ...(typeof dossier.version === "number"
            ? { version: dossier.version }
            : {}),
        },
      });
      message.success("Đã cập nhật mã hiển thị hồ sơ");
      setDisplayCodeModalOpen(false);
    } catch (error: any) {
      message.error(
        error?.response?.data?.message ||
          error?.message ||
          "Không thể cập nhật mã hiển thị hồ sơ",
      );
    }
  };

  const {
    canDelete: canDeleteThisDossier,
    disableReason,
    requiresDangerConfirmation,
    confirmTooltip,
  } = getDossierDeleteEligibility(dossier, currentUser, {
    hasPermission,
    hasRole: (role) => {
      if (typeof hasRole === "function") {
        return hasRole(role);
      }
      return matchesActorFlagOrRole({ isCeoAdmin, isOperator }, role);
    },
    hasPayments,
  });

  const displayCodeButton = dossier?.id ? (
    <Button
      size="small"
      icon={<EditOutlined />}
      className="border-[var(--color-primary-700)] text-[var(--color-primary-900)] hover:text-[var(--color-primary-950)] font-semibold"
      onClick={() => setDisplayCodeModalOpen(true)}
    >
      {canEditDisplayCode ? "Đổi mã" : "Lịch sử mã"}
    </Button>
  ) : null;

  const displayCodeModal =
    displayCodeModalOpen && dossier?.id ? (
      <DisplayCodeEditModal
        open={displayCodeModalOpen}
        entityType="DOSSIER"
        entityId={dossier.id}
        systemCode={dossier.code}
        currentDisplayCode={displayCode}
        entityStatus={dossier.status}
        canEdit={canEditDisplayCode}
        isLocked={isLocked}
        isSubmitting={updateDisplayCodeMutation.isPending}
        history={displayCodeHistoryQuery.data || []}
        isLoadingHistory={displayCodeHistoryQuery.isLoading}
        onClose={() => setDisplayCodeModalOpen(false)}
        onSubmit={handleDisplayCodeSubmit}
      />
    ) : null;

  const handleDelete = async (reason?: string) => {
    if (!dossier?.id) return;
    try {
      setIsDeleting(true);
      await deleteDossierMutation.mutateAsync({ id: dossier.id, reason });
      message.success(`Đã xóa hồ sơ ${displayCode || dossier.code || ""} thành công`);
      setDangerModalOpen(false);
      if (onDeleted) {
        onDeleted();
      } else {
        router.push("/dossiers");
      }
    } catch (error: any) {
      const errorMsg =
        error?.response?.data?.message ||
        error?.message ||
        "Không thể xóa hồ sơ. Vui lòng thử lại sau.";
      message.error(errorMsg);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportExcel = async () => {
    if (!dossier?.id) return;
    try {
      setIsExportingExcel(true);
      const [estimateResponse, { buildDossierExcel }] = await Promise.all([
        estimatesService.getDossierEstimates(dossier.id),
        import('@/lib/dossier-excel'),
      ]);
      const latest = [...(estimateResponse.data || [])].sort((a, b) => b.versionNo - a.versionNo)[0];
      const estimate = latest?.id ? await estimatesService.getEstimate(latest.id) : undefined;
      const objectUrl = URL.createObjectURL(buildDossierExcel(dossier, estimate));
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `${(displayCode || dossier.code || 'ho-so').replace(/[\\/:*?"<>|]/g, '_')}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      message.success('Đã xuất Excel chi tiết hồ sơ');
    } catch (error: any) {
      const errorText = error?.response?.data?.message || error?.message;
      message.error(errorText || 'Không thể xuất Excel chi tiết hồ sơ');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    if (!dossier?.id) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      message.warning('Trình duyệt đang chặn cửa sổ xuất PDF. Vui lòng cho phép popup rồi thử lại.');
      return;
    }
    printWindow.document.write(
      '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Đang tạo PDF</title><body style="font:16px Arial,sans-serif;padding:32px;color:#075d4b">Đang tạo bản xem trước PDF…</body></html>',
    );
    printWindow.document.close();

    try {
      setIsExportingPdf(true);
      const estimateResponse = await estimatesService.getDossierEstimates(dossier.id);
      const latestEstimate = [...(estimateResponse.data || [])].sort(
        (left, right) => right.versionNo - left.versionNo,
      )[0];
      if (!latestEstimate || latestEstimate.status !== EstimateStatus.APPROVED) {
        printWindow.close();
        message.info('Chỉ có thể xuất PDF khi dự toán mới nhất đã được duyệt');
        return;
      }
      const estimate = latestEstimate?.id
        ? await estimatesService.getEstimate(latestEstimate.id)
        : undefined;

      if (printWindow.closed) return;
      const [{ default: pdfMake }, { default: vfs }] = await Promise.all([
        import('pdfmake/build/pdfmake'),
        import('pdfmake/build/vfs_fonts'),
      ]);
      pdfMake.addVirtualFileSystem(vfs);
      const pdfMetadata = await dossiersService.getPdfMetadata(dossier.id, latestEstimate.id);
      const logoDataUrl = await loadDossierPdfLogo(pdfMetadata.logoUrl);
      const pdfBlob = await pdfMake
        .createPdf(buildDossierPdfDefinition(dossier, estimate!, logoDataUrl, pdfMetadata))
        .getBlob();
      if (printWindow.closed) return;

      const previewUrl = URL.createObjectURL(pdfBlob);
      printWindow.location.replace(previewUrl);
      const cleanupPreviewUrl = window.setInterval(() => {
        if (printWindow.closed) {
          URL.revokeObjectURL(previewUrl);
          window.clearInterval(cleanupPreviewUrl);
        }
      }, 1500);
      message.success('Đã tạo bản xem trước PDF');
    } catch (error: any) {
      if (!printWindow.closed) printWindow.close();
      const errorText = error?.response?.data?.message || error?.message;
      message.error(errorText || 'Không thể chuẩn bị bản PDF hồ sơ');
    } finally {
      setIsExportingPdf(false);
    }
  };

  if (isDrawer) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <h3 className="m-0 text-lg font-bold text-slate-900">
            {dossier?.name || "Chi tiết hồ sơ tour"}
          </h3>
          {dossier && <Tag color="blue">{displayCode}</Tag>}
          {displayCodeButton}
        </div>

        {dossier?.id && (
          <Space size="small">
            {!isLocked && (
              <Link href={`/dossiers/${dossier.id}/edit-import`}>
                <Button size="small" type="primary" icon={<EditOutlined />}>
                  Sửa dự toán
                </Button>
              </Link>
            )}
            {canDeleteThisDossier ? (
              requiresDangerConfirmation ? (
                <Tooltip title={confirmTooltip}>
                  <Button
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    loading={isDeleting}
                    onClick={() => setDangerModalOpen(true)}
                    aria-label={`Xóa hồ sơ ${displayCode || ""}`}
                  >
                    Xóa
                  </Button>
                </Tooltip>
              ) : (
                <Popconfirm
                  title="Xác nhận xóa hồ sơ"
                  description="Bạn có chắc chắn muốn xóa hồ sơ này? Dự toán kèm theo sẽ bị xóa tạm thời."
                  onConfirm={() => handleDelete()}
                  okText="Xóa"
                  cancelText="Hủy"
                  okButtonProps={{ danger: true, loading: isDeleting }}
                >
                  <Button
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    loading={isDeleting}
                    aria-label={`Xóa hồ sơ ${displayCode || ""}`}
                  >
                    Xóa
                  </Button>
                </Popconfirm>
              )
            ) : (
              <Tooltip title={disableReason || "Không thể xóa hồ sơ này"}>
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  disabled
                  className="opacity-50"
                  aria-label={`Xóa hồ sơ ${displayCode || ""} (vô hiệu)`}
                >
                  Xóa
                </Button>
              </Tooltip>
            )}
          </Space>
        )}

        <DossierDangerDeleteModal
          open={dangerModalOpen}
          dossier={dossier}
          onClose={() => setDangerModalOpen(false)}
          onConfirm={handleDelete}
          isLoading={isDeleting}
        />

        {displayCodeModal}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <Breadcrumb
          items={[
            {
              title: (
                <Link href="/dossiers" suppressHydrationWarning>
                  <span suppressHydrationWarning>
                    {isOperator
                      ? "Hồ sơ chờ xử lý"
                      : isCeoAdmin
                        ? "Hồ sơ toàn hệ thống"
                        : "Hồ sơ của tôi"}
                  </span>
                </Link>
              ),
            },
            { title: displayCode || "Đang tải" },
            { title: "Chi tiết hồ sơ" },
          ]}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <h2 className="m-0 text-[24px] font-bold">
            Chi tiết hồ sơ - {displayCode || "..."}
          </h2>
          {hasCustomDisplayCode && (
            <Tooltip title={`Mã hệ thống gốc (bất biến): ${dossier?.code}`}>
              <Tag className="m-0 font-mono text-xs">Mã gốc: {dossier?.code}</Tag>
            </Tooltip>
          )}
          {displayCodeButton}
        </div>
      </div>
      <Space wrap>
        <Link href="/dossiers">
          <Button icon={<ArrowLeftOutlined />}>Quay lại danh sách</Button>
        </Link>
        {dossier?.id && !isLocked && (
          <Link href={`/dossiers/${dossier.id}/edit-import`}>
            <Button
              type="primary"
              icon={<EditOutlined />}
              className="skylux-primary-button font-semibold"
            >
              Sửa dự toán
            </Button>
          </Link>
        )}
        <Button
          icon={<DownloadOutlined />}
          loading={isExportingExcel}
          disabled={!dossier?.id}
          title="Xuất thông tin hồ sơ và dự toán mới nhất"
          onClick={handleExportExcel}
        >
          Tải file Excel
        </Button>
        <Button
          icon={<FilePdfOutlined />}
          loading={isExportingPdf}
          disabled={!dossier?.id || currentEstimate?.status !== EstimateStatus.APPROVED}
          title={
            currentEstimate?.status === EstimateStatus.APPROVED
              ? 'Xem trước PDF rồi tải xuống từ thanh công cụ của trình xem'
              : 'Chỉ khả dụng sau khi dự toán mới nhất được duyệt'
          }
          onClick={handleExportPdf}
        >
          Xuất PDF
        </Button>

        {dossier?.id && (
          canDeleteThisDossier ? (
            requiresDangerConfirmation ? (
              <Tooltip title={confirmTooltip}>
                <Button
                  danger
                  icon={<DeleteOutlined />}
                  loading={isDeleting}
                  onClick={() => setDangerModalOpen(true)}
                  className="text-rose-600 hover:text-rose-700 hover:border-rose-400 font-semibold"
                  aria-label={`Xóa hồ sơ ${displayCode || ""}`}
                >
                  Xóa hồ sơ
                </Button>
              </Tooltip>
            ) : (
              <Popconfirm
                title="Xác nhận xóa hồ sơ"
                description="Bạn có chắc chắn muốn xóa hồ sơ này? Dự toán kèm theo sẽ bị xóa tạm thời."
                onConfirm={() => handleDelete()}
                okText="Xóa hồ sơ"
                cancelText="Hủy"
                okButtonProps={{ danger: true, loading: isDeleting }}
              >
                <Tooltip title="Xóa hồ sơ">
                  <Button
                    danger
                    icon={<DeleteOutlined />}
                    loading={isDeleting}
                    className="text-rose-600 hover:text-rose-700 hover:border-rose-400 font-semibold"
                    aria-label={`Xóa hồ sơ ${displayCode || ""}`}
                  >
                    Xóa hồ sơ
                  </Button>
                </Tooltip>
              </Popconfirm>
            )
          ) : (
            <Tooltip title={disableReason || "Không thể xóa hồ sơ này"}>
              <Button
                danger
                icon={<DeleteOutlined />}
                disabled
                className="opacity-50 font-semibold"
                aria-label={`Xóa hồ sơ ${displayCode || ""} (vô hiệu)`}
              >
                Xóa hồ sơ
              </Button>
            </Tooltip>
          )
        )}
      </Space>

      <DossierDangerDeleteModal
        open={dangerModalOpen}
        dossier={dossier}
        onClose={() => setDangerModalOpen(false)}
        onConfirm={handleDelete}
        isLoading={isDeleting}
      />

      {displayCodeModal}
    </div>
  );
}

export default DossierHeader;
