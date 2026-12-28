import { buildSalesReportPdf } from '@/lib/sales-report-pdf';
import { buildDossierPdfDefinition } from '@/lib/dossier-pdf';
import type { EstimateItem } from '@/types/estimate';

describe('PDF director signature', () => {
  it.each(['Trần Minh Anh', 'Super Administrator'])('prints the CEO profile name %s as supplied', (directorName) => {
    const salesPdf = buildSalesReportPdf({ salesName: 'Nhân viên', directorName: ` ${directorName} `, rows: [] }, '');
    const dossierPdf = buildDossierPdfDefinition({}, {} as EstimateItem, '', { directorName: ` ${directorName} ` });
    expect(JSON.stringify(salesPdf.content)).toContain(`"text":"${directorName}"`);
    expect(JSON.stringify(dossierPdf.content)).toContain(`"text":"${directorName}"`);
  });

  it('does not invent a director name when no CEO profile is available', () => {
    const salesPdf = buildSalesReportPdf({ salesName: 'Nhân viên', rows: [] }, '');
    const dossierPdf = buildDossierPdfDefinition({}, {} as EstimateItem);
    expect(JSON.stringify(salesPdf.content)).not.toContain('Nguyễn Viết Trãi');
    expect(JSON.stringify(dossierPdf.content)).not.toContain('Nguyễn Viết Trãi');
  });
});
