'use client';

import { useState } from 'react';
import { App, Button, Checkbox, DatePicker, Modal, Space } from 'antd';
import { DownloadOutlined, FilePdfOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { dossiersService } from '@/services/dossiers.service';
import { downloadNamedReport, salesReportFilename, showPdfPreview } from '@/lib/report-download';

export function SalesReportButton() {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<Dayjs | null>(() => dayjs());
  const [allTime, setAllTime] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastPdf, setLastPdf] = useState<{ blob: Blob; filename: string } | null>(null);

  async function exportReport() {
    if (!allTime && !month) return;
    const reportMonth = allTime ? undefined : month?.format('YYYY-MM');
    const preview = window.open('', '_blank');
    if (!preview) {
      message.warning('Vui lòng cho phép mở cửa sổ mới để xem PDF');
      return;
    }
    preview.document.write(
      '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Báo cáo PDF</title><body style="font:16px Arial;padding:32px">Đang tạo báo cáo PDF…</body></html>',
    );
    preview.document.close();
    setExporting(true);
    try {
      const report = await dossiersService.getMySalesReport(reportMonth);
      if (!report.rows.length) {
        preview.close();
        message.info('Không có hồ sơ import đã duyệt và khóa trong kỳ đã chọn');
        return;
      }
      const [{ default: pdfMake }, { default: vfs }, logo, { buildSalesReportPdf }] = await Promise.all([
        import('pdfmake/build/pdfmake'),
        import('pdfmake/build/vfs_fonts'),
        import('@/lib/dossier-pdf').then(({ loadDossierPdfLogo }) => loadDossierPdfLogo(report.logoUrl)),
        import('@/lib/sales-report-pdf'),
      ]);
      pdfMake.addVirtualFileSystem(vfs);
      const blob = await pdfMake.createPdf(buildSalesReportPdf(report, logo, reportMonth)).getBlob();
      if (preview.closed) return;
      showPdfPreview(preview, blob);
      setLastPdf({ blob, filename: salesReportFilename(report.salesName, reportMonth) });
      setOpen(false);
      message.success('Đã tạo bản xem trước báo cáo PDF');
    } catch (error: any) {
      if (!preview.closed) preview.close();
      message.error(error?.response?.data?.message || error?.message || 'Không thể xuất báo cáo PDF');
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <Button icon={<FilePdfOutlined />} onClick={() => setOpen(true)}>
        Xuất báo cáo sale PDF
      </Button>
      {lastPdf && (
        <Button
          icon={<DownloadOutlined />}
          title={lastPdf.filename}
          onClick={() => downloadNamedReport(lastPdf.blob, lastPdf.filename)}
        >
          Tải PDF đã xuất
        </Button>
      )}
      <Modal
        title="Xuất báo cáo kết quả kinh doanh"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={exportReport}
        okText="Xuất PDF"
        cancelText="Hủy"
        confirmLoading={exporting}
        cancelButtonProps={{ disabled: exporting }}
        closable={!exporting}
        mask={{ closable: !exporting }}
        okButtonProps={{ disabled: !allTime && !month }}
      >
        <Space orientation="vertical" size={12} className="w-full">
          <p>Chọn kỳ theo ngày duyệt của hồ sơ import đã khóa.</p>
          <DatePicker
            picker="month"
            format="MM/YYYY"
            value={month}
            onChange={setMonth}
            disabled={allTime || exporting}
            className="w-full"
            placeholder="Chọn tháng"
          />
          <Checkbox checked={allTime} disabled={exporting} onChange={(event) => setAllTime(event.target.checked)}>
            Tất cả thời gian
          </Checkbox>
        </Space>
      </Modal>
    </>
  );
}
