import { buildSalesReportPdf } from '@/lib/sales-report-pdf';
import { buildDossierPdfDefinition } from '@/lib/dossier-pdf';
import type { EstimateItem } from '@/types/estimate';

describe('PDF director signature', () => {
  it.each(['Trần Minh Anh', 'Super Administrator'])('uses the CEO profile name %s for PDFs', (directorName) => {
    const salesPdf = buildSalesReportPdf({ salesName: 'Nhân viên', directorName: ` ${directorName} `, rows: [] }, '');
    const dossierPdf = buildDossierPdfDefinition({}, {} as EstimateItem, '', { directorName: ` ${directorName} ` });
    expect(JSON.stringify(salesPdf.content)).toContain(`"text":"${directorName}"`);
    expect(JSON.stringify(dossierPdf.content)).toContain(`"text":"${directorName}"`);
  });

  it('leaves signatures blank without a CEO profile', () => {
    const salesPdf = buildSalesReportPdf({ salesName: 'Nhân viên', rows: [] }, '');
    const dossierPdf = buildDossierPdfDefinition({}, {} as EstimateItem);
    expect(JSON.stringify(salesPdf.content)).not.toContain('Nguyễn Viết Trãi');
    expect(JSON.stringify(dossierPdf.content)).not.toContain('Nguyễn Viết Trãi');
  });
});
