import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as XLSX from 'xlsx';
import { ReportsService } from './reports.service';
import { ReportDateBasis } from './dto/report-query.dto';
import { SavedReport } from './entities/report.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { ReportExportDto } from './dto/report-export.dto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';

describe('ReportsService', () => {
  let service: ReportsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: getRepositoryToken(SavedReport), useValue: {} },
        { provide: getRepositoryToken(Dossier), useValue: {} },
        { provide: getRepositoryToken(EstimateCostLine), useValue: {} },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('rejects unsupported report types before querying the database', async () => {
    const request: ReportExportDto = {
      reportType: 'unknown',
      format: 'CSV',
    };

    await expect(
      service.exportReport('org-id', 'user-id', request),
    ).rejects.toThrow('reportType phải là revenue');
  });

  it('generates a CSV export from the report rows', async () => {
    jest
      .spyOn(service as never, 'buildRevenueReport' as never)
      .mockResolvedValue({
        data: [
          {
            dossierCode: 'DS-001',
            revenueNet: 1000000,
            costNet: 700000,
          },
        ],
      } as never);

    const result = await service.exportReport('org-id', 'user-id', {
      reportType: 'revenue',
      format: 'CSV',
    });

    expect(result.contentType).toBe('text/csv; charset=utf-8');
    expect(result.filename).toMatch(/^skylux-revenue-.*\.csv$/);
    expect(result.rowCount).toBe(1);
    expect(result.buffer.toString('utf8')).toContain('dossierCode');
    expect(result.buffer.toString('utf8')).toContain('DS-001');
  });

  it('validates export filters before executing a report query', async () => {
    const request: ReportExportDto = {
      reportType: 'revenue',
      format: 'CSV',
      filters: { pageSize: 101 },
    };

    await expect(
      service.exportReport('org-id', 'user-id', request),
    ).rejects.toThrow('Bộ lọc báo cáo không hợp lệ');
  });

  describe('QueryBuilder Isolation & Defensive Clearing', () => {
    it('getFinancialSummary clears orderBys and groupBys before querying raw aggregates', async () => {
      const qbMock: any = {
        expressionMap: {
          orderBys: { 'dossier.revenueRecognitionDate': 'DESC' },
          groupBys: ['salesUser.id'],
        },
        clone() {
          return { ...this, expressionMap: { ...this.expressionMap } };
        },
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockImplementation(function (gb?: string) {
          if (!gb) this.expressionMap.groupBys = [];
          return this;
        }),
        orderBy: jest.fn().mockImplementation(function (ob?: string) {
          if (!ob) this.expressionMap.orderBys = {};
          return this;
        }),
        getRawOne: jest.fn().mockResolvedValue({
          revenueGross: '1000',
          revenueNet: '900',
          costGross: '500',
          costNet: '400',
        }),
      };

      const result = await (service as any).getFinancialSummary(
        qbMock,
        'revGrossSql',
        'revNetSql',
        'costGrossSql',
        'costNetSql',
      );

      expect(qbMock.groupBy).toHaveBeenCalled();
      expect(qbMock.orderBy).toHaveBeenCalled();
      expect(result).toEqual({
        revenueGross: '1000',
        revenueNet: '900',
        costGross: '500',
        costNet: '400',
      });
    });

    it('countDistinct and countDossiers defensively clear orderBys and groupBys', async () => {
      const qbMock: any = {
        expressionMap: {
          orderBys: { 'dossier.createdAt': 'DESC' },
          groupBys: ['customer.id'],
        },
        clone() {
          return { ...this, expressionMap: { ...this.expressionMap } };
        },
        select: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockImplementation(function (gb?: string) {
          if (!gb) this.expressionMap.groupBys = [];
          return this;
        }),
        orderBy: jest.fn().mockImplementation(function (ob?: string) {
          if (!ob) this.expressionMap.orderBys = {};
          return this;
        }),
        getRawOne: jest.fn().mockResolvedValue({ count: '42' }),
      };

      const countDossiers = await (service as any).countDossiers(qbMock);
      expect(countDossiers).toBe(42);
      expect(qbMock.groupBy).toHaveBeenCalled();
      expect(qbMock.orderBy).toHaveBeenCalled();

      const countDistinct = await (service as any).countDistinct(
        qbMock,
        'customer.id',
      );
      expect(countDistinct).toBe(42);
    });

    it('getSupplierCostSummary defensively clears orderBys and groupBys', async () => {
      const qbMock: any = {
        expressionMap: {
          orderBys: { costNet: 'DESC' },
          groupBys: ['supplier.id'],
        },
        clone() {
          return { ...this, expressionMap: { ...this.expressionMap } };
        },
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockImplementation(function (gb?: string) {
          if (!gb) this.expressionMap.groupBys = [];
          return this;
        }),
        orderBy: jest.fn().mockImplementation(function (ob?: string) {
          if (!ob) this.expressionMap.orderBys = {};
          return this;
        }),
        getRawOne: jest
          .fn()
          .mockResolvedValue({ costGross: '500', costNet: '400' }),
      };

      const result = await (service as any).getSupplierCostSummary(qbMock);
      expect(result).toEqual({ costGross: '500', costNet: '400' });
      expect(qbMock.groupBy).toHaveBeenCalled();
      expect(qbMock.orderBy).toHaveBeenCalled();
    });
  });

  describe('Sargable Locked Date Filtering (No Fallback)', () => {
    it('applies sargable range comparison without wrapping column in DATE()', () => {
      const andWhereMock = jest.fn().mockReturnThis();
      const qbMock: any = {
        andWhere: andWhereMock,
      };

      const query: any = {
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
      };

      (service as any).applyDateFilter(qbMock, query);

      expect(andWhereMock).toHaveBeenCalledWith('dossier.lockedAt IS NOT NULL');
      expect(andWhereMock).toHaveBeenCalledWith(
        'dossier.lockedAt >= :periodStart AND dossier.lockedAt <= :periodEnd',
        {
          periodStart: new Date('2025-12-31T17:00:00.000Z'), // 2026-01-01 00:00:00+07:00
          periodEnd: new Date('2026-01-31T16:59:59.999Z'), // 2026-01-31 23:59:59.999+07:00
        },
      );

      // Verify no non-sargable DATE() function wrap and NO COALESCE fallback
      const calls = andWhereMock.mock.calls.map((c) => c[0]);
      for (const callArg of calls) {
        expect(callArg).not.toContain('DATE(dossier.lockedAt)');
        expect(callArg).not.toContain('COALESCE');
      }
    });

    it('skips applying date filter when period boundaries are missing', () => {
      const andWhereMock = jest.fn().mockReturnThis();
      const qbMock: any = {
        andWhere: andWhereMock,
      };

      (service as any).applyDateFilter(qbMock, {} as any);
      expect(andWhereMock).not.toHaveBeenCalled();
    });

    it('filters by estimate.approvedAt in Asia/Ho_Chi_Minh UTC+7 bounds when dateBasis is APPROVED_AT (including ISO inputs)', () => {
      const andWhereMock = jest.fn().mockReturnThis();
      const qbMock: any = {
        andWhere: andWhereMock,
      };

      const query: any = {
        periodStart: '2026-11-01T00:00:00+07:00',
        periodEnd: '2026-11-30',
        dateBasis: ReportDateBasis.APPROVED_AT,
      };

      (service as any).applyDateFilter(qbMock, query);

      expect(andWhereMock).toHaveBeenCalledWith(
        'estimate.approvedAt IS NOT NULL',
      );
      expect(andWhereMock).toHaveBeenCalledWith(
        'estimate.approvedAt >= :periodStart AND estimate.approvedAt <= :periodEnd',
        {
          periodStart: new Date('2026-10-31T17:00:00.000Z'),
          periodEnd: new Date('2026-11-30T16:59:59.999Z'),
        },
      );
    });

    it('rounds repeating-decimal VND amounts in mapSummary and computes customerOutstanding against revenueGross', () => {
      const summary = (service as any).mapSummary({
        revenueGross: '100000000',
        revenueNet: '92592592.59259259',
        costGross: '80000000',
        costNet: '74074074.07407407',
        customerPaid: '60000000',
      });

      expect(summary.revenueGross).toBe(100_000_000);
      expect(summary.revenueNet).toBe(92_592_593);
      expect(summary.costNet).toBe(74_074_074);
      expect(summary.profit).toBe(18_518_519);
      expect(summary.customerOutstanding).toBe(40_000_000);
    });

    it('restricts dossier financial & supplier cost queries to countable post-approval dossier statuses', () => {
      const qbMock: any = {
        leftJoin: jest.fn().mockReturnThis(),
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
      };
      (service as any).dossierRepository = {
        createQueryBuilder: jest.fn(() => qbMock),
      };
      (service as any).costLineRepository = {
        createQueryBuilder: jest.fn(() => qbMock),
      };

      (service as any).createDossierFinancialQuery('org-1', {});
      expect(qbMock.andWhere).toHaveBeenCalledWith(
        'dossier.status IN (:...countableDossierStatuses)',
        {
          countableDossierStatuses: ['APPROVED', 'COMPLETED', 'LOCKED'],
        },
      );

      qbMock.andWhere.mockClear();
      (service as any).createSupplierCostQuery('org-1', {});
      expect(qbMock.andWhere).toHaveBeenCalledWith(
        'dossier.status IN (:...countableDossierStatuses)',
        {
          countableDossierStatuses: ['APPROVED', 'COMPLETED', 'LOCKED'],
        },
      );
    });

    it('neutralizes CSV and XLSX formula-injection prefixes (=, +, -, @, tab, CR) while preserving numeric cells', async () => {
      jest
        .spyOn(service as never, 'buildRevenueReport' as never)
        .mockResolvedValue({
          data: [
            {
              dossierCode: '=cmd|/c calc',
              dossierName: '+SUM(1,2)',
              customerName: '-1+1',
              notes: '@IMPORTXML',
              tabPayload: '\t=1+1',
              crPayload: '\r+cmd',
              revenueNet: 1000000,
              delta: -500,
            },
          ],
        } as never);

      const csvResult = await service.exportReport('org-id', 'user-id', {
        reportType: 'revenue',
        format: 'CSV',
      });
      const csvText = csvResult.buffer.toString('utf8');
      expect(csvText).toContain("'=cmd|/c calc");
      expect(csvText).toContain("'+SUM(1,2)");
      expect(csvText).toContain("'-1+1");
      expect(csvText).toContain("'@IMPORTXML");
      expect(csvText).toContain("'\t=1+1");
      expect(csvText).toContain("'\r+cmd");
      expect(csvText).toContain('-500');

      const xlsxResult = await service.exportReport('org-id', 'user-id', {
        reportType: 'revenue',
        format: 'XLSX',
      });
      const wb = XLSX.read(xlsxResult.buffer, { type: 'buffer' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const parsedRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      expect(parsedRows[0].dossierCode).toBe("'=cmd|/c calc");
      expect(parsedRows[0].dossierName).toBe("'+SUM(1,2)");
      expect(parsedRows[0].customerName).toBe("'-1+1");
      expect(parsedRows[0].notes).toBe("'@IMPORTXML");
      expect(parsedRows[0].revenueNet).toBe(1000000);
      expect(parsedRows[0].delta).toBe(-500);
    });
  });
});
