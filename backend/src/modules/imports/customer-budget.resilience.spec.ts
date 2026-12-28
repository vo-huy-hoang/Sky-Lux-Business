jest.mock('./dossier-import-code.util', () => {
  const actual = jest.requireActual<typeof import('./dossier-import-code.util')>('./dossier-import-code.util');
  const { importCodeManagerFixture } = jest.requireActual<typeof import('../../common/testing/import-fixtures')>('../../common/testing/import-fixtures');
  return {
    ...actual,
    createDossierImportCodeAllocator: (_manager: unknown, organizationId: string, userId: string | undefined, now?: Date) =>
      actual.createDossierImportCodeAllocator(importCodeManagerFixture() as unknown as import('typeorm').EntityManager, organizationId, userId, now),
  };
});

import { validImportFixture } from '../../common/testing/import-fixtures';
import * as xlsx from 'xlsx';
import * as fs from 'fs';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { getQueueToken } from '@nestjs/bullmq';
import {
  CUSTOMER_BUDGET_FORMAT,
  isCustomerBudgetWorkbook,
  parseCustomerBudgetWorkbook,
  computeFinancialReconciliation,
} from './customer-budget.parser';
import { ImportsService } from './imports.service';
import { ImportSession } from './entities/import-session.entity';
import { ImportRow } from './entities/import-row.entity';
import { ImportError } from './entities/import-error.entity';
import { ImportTemplate } from './entities/import-template.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Customer } from '../customers/entities/customer.entity';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ImportProcessor } from './queue/import.processor';
import { ImportSessionStatus } from '../../common/enums';

describe('Customer Budget Import - E2E Resilience & Stress Verification Suite', () => {
  let service: ImportsService;
  let sessionRepository: any;
  let rowRepository: any;
  let dossierRepository: any;
  let dataSource: any;
  let savedEntities: Map<string, any[]>;

  beforeEach(async () => {
    savedEntities = new Map();

    sessionRepository = {
      findOne: jest.fn(),
      save: jest.fn((s) => Promise.resolve(s)),
    };

    rowRepository = {
      find: jest.fn(),
      save: jest.fn((r) => Promise.resolve(r)),
    };

    dossierRepository = {
      create: jest.fn((dto) => dto),
    };

    const transactionManager = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((_entity, data) => data),
      save: jest.fn().mockImplementation((entity, data) => {
        const entityName = entity?.name || 'Entity';
        if (!savedEntities.has(entityName)) {
          savedEntities.set(entityName, []);
        }
        const record = {
          id: `${entityName.toLowerCase()}-${savedEntities.get(entityName)!.length + 1}`,
          ...data,
        };
        savedEntities.get(entityName)!.push(record);
        return Promise.resolve(record);
      }),
      update: jest.fn(),
    };

    dataSource = {
      transaction: jest.fn().mockImplementation((cb) => cb(transactionManager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportsService,
        {
          provide: getRepositoryToken(ImportSession),
          useValue: sessionRepository,
        },
        {
          provide: getRepositoryToken(ImportRow),
          useValue: rowRepository,
        },
        {
          provide: getRepositoryToken(ImportError),
          useValue: { findAndCount: jest.fn() },
        },
        {
          provide: getRepositoryToken(ImportTemplate),
          useValue: { findOne: jest.fn() },
        },
        {
          provide: getRepositoryToken(Dossier),
          useValue: dossierRepository,
        },
        {
          provide: getQueueToken('import-queue'),
          useValue: { add: jest.fn() },
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<ImportsService>(ImportsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // =========================================================================
  // SCENARIO 1: STANDARD TEMPLATE - 100% MATCHED RECONCILIATION
  // =========================================================================
  it('Scenario 1: Automated integration test for standard template passes 100% with MATCHED reconciliation', async () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    // Metadata
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR ĐÀ NẴNG - BÀ NÀ 4N3Đ', t: 's' };
    sheet['C10'] = { v: 'Khách hàng:', t: 's' };
    sheet['D10'] = { v: 'Công ty Cổ phần Alpha', t: 's' };
    sheet['E10'] = { v: 'Điện thoại:', t: 's' };
    sheet['F10'] = { v: '0912345678', t: 's' };
    sheet['B11'] = { v: 'Tuyến:', t: 's' };
    sheet['C11'] = { v: 'Hà Nội - Đà Nẵng', t: 's' };
    sheet['E11'] = { v: 'Thời gian:', t: 's' };
    sheet['F11'] = { v: '15/10-18/10/2026', t: 's' };
    sheet['H11'] = { v: '4 ngày 3 đêm', t: 's' };

    // Revenue
    sheet['B13'] = { v: 'Người lớn', t: 's' };
    sheet['C13'] = { v: 25, t: 'n' };
    sheet['F13'] = { v: 8000000, t: 'n' };
    sheet['G13'] = { v: 200000000, t: 'n' };

    // Header STT
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['C18'] = { v: 'NHÀ CUNG CẤP', t: 's' };
    sheet['D18'] = { v: 'SL', t: 's' };
    sheet['E18'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F18'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G18'] = { v: 'THÀNH TIỀN', t: 's' };

    // Section I (VAT)
    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    sheet['A21'] = { v: '1.1', t: 's' };
    sheet['B21'] = { v: 'VẬN CHUYỂN', t: 's' };
    sheet['B22'] = { v: 'Xe 29 chỗ đời mới', t: 's' };
    sheet['C22'] = { v: 'Nhà xe Minh Đức', t: 's' };
    sheet['D22'] = { v: 1, t: 'n' };
    sheet['E22'] = { v: 1, t: 'n' };
    sheet['F22'] = { v: 30000000, t: 'n' };
    sheet['G22'] = { v: 30000000, t: 'n' };

    // Section II (No VAT)
    sheet['A24'] = { v: 'II', t: 's' };
    sheet['B24'] = { v: 'DỊCH VỤ KHÔNG CÓ VAT', t: 's' };
    sheet['A25'] = { v: '2.1', t: 's' };
    sheet['B25'] = { v: 'VÉ THAM QUAN', t: 's' };
    sheet['B26'] = { v: 'Vé cáp treo Bà Nà Hills', t: 's' };
    sheet['C26'] = { v: 'Sun World Bà Nà', t: 's' };
    sheet['D26'] = { v: 25, t: 'n' };
    sheet['E26'] = { v: 1, t: 'n' };
    sheet['F26'] = { v: 900000, t: 'n' };
    sheet['G26'] = { v: 22500000, t: 'n' };

    // Summary (Total cost = 52,500,000 VND; Total Rev = 200,000,000 VND; Profit = 147,500,000 VND)
    sheet['C16'] = { v: 200000000, t: 'n' };
    sheet['G52'] = { v: 52500000, t: 'n' };
    sheet['C17'] = { v: 147500000, t: 'n' };
    sheet['A27'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G27'] = { v: 52500000, t: 'n' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');

    // 1. Parser verification
    expect(isCustomerBudgetWorkbook(wb)).toBe(true);
    const parsed = parseCustomerBudgetWorkbook(wb);

    expect(parsed['Tên hồ sơ']).toBe('TOUR ĐÀ NẴNG - BÀ NÀ 4N3Đ');
    expect(parsed['Tên khách hàng']).toBe('Công ty Cổ phần Alpha');
    expect(parsed.__financialReconciliation?.status).toBe('MATCHED');
    expect(parsed.__financialReconciliation?.revenueDelta).toBe(0);
    expect(parsed.__financialReconciliation?.costDelta).toBe(0);
    expect(parsed.__financialReconciliation?.profitDelta).toBe(0);

    // 2. Full Confirmation lifecycle in database
    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-std',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'user-1',
      fileName: 'standard_budget.xlsx',
    });
    rowRepository.find.mockResolvedValue([
      {
        id: 'row-1',
        sessionId: 'sess-std',
        status: 'VALID',
        rawData: validImportFixture({}),
          normalizedData: {
          code: 'TOUR-STD-001',
          name: parsed['Tên hồ sơ'],
          customerName: parsed['Tên khách hàng'],
          phone: parsed['Số điện thoại'],
          route: parsed['Tuyến đường'],
          startDate: parsed['Ngày bắt đầu'],
          endDate: parsed['Ngày kết thúc'],
          importFormat: CUSTOMER_BUDGET_FORMAT,
          revenueLines: parsed.__revenueLines,
          costLines: parsed.__costLines,
          sourceSummary: parsed.__sourceSummary,
          financialReconciliation: parsed.__financialReconciliation,
        },
      },
    ]);

    const result = await service.confirm('org-1', 'sess-std');
    expect(result.importedRowsCount).toBe(1);

    // Verify Estimate created
    const estimates = savedEntities.get('Estimate') || [];
    expect(estimates).toHaveLength(1);
    expect(estimates[0].note).toContain('Đối soát tài chính: MATCHED');

    // Verify Cost Lines created
    const costLines = savedEntities.get('EstimateCostLine') || [];
    expect(costLines).toHaveLength(2);
    expect(costLines[0].grossAmount).toBe(30000000 * 1.08); // 8% VAT default for section I
    expect(costLines[1].grossAmount).toBe(22500000); // 0% VAT for section II
  });

  // =========================================================================
  // SCENARIO 2: USER'S ACTUAL mau.xlsx FILE STRUCTURE (STT at A17, Sheet1)
  // =========================================================================
  it("Scenario 2: Test with user's actual mau.xlsx structure (STT at row 17, Sheet1) parses all customer info and cost lines accurately", async () => {
    // If the file exists on disk, we test directly against it; otherwise against its precise sheet representation
    const userFilePath =
      'C:/Users/Admin/.gemini/antigravity/brain/c3f2171c-5047-4928-ad14-83c8a2949a5f/.user_uploaded/media_1794653927919_d6fba883.xlsx';

    const isLocalFilePresent = fs.existsSync(userFilePath);
    let wb: xlsx.WorkBook;
    if (isLocalFilePresent) {
      wb = xlsx.readFile(userFilePath, { cellDates: true });
    } else {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
      sheet['D9'] = { v: 'TOUR CÔNG TY CP CÔNG NGHỆ', t: 's' };
      sheet['C10'] = { v: 'Khách hàng:', t: 's' };
      sheet['D10'] = { v: 'Anh Nguyễn Minh Đức', t: 's' };
      sheet['A17'] = { v: 'STT', t: 's' }; // Shifted up 1 row because row 10 was deleted!
      sheet['B17'] = { v: 'NỘI DUNG', t: 's' };
      sheet['A19'] = { v: 'I', t: 's' };
      sheet['B19'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
      sheet['B20'] = { v: 'Dịch vụ lưu trú', t: 's' };
      sheet['D20'] = { v: 10, t: 'n' };
      sheet['E20'] = { v: 2, t: 'n' };
      sheet['F20'] = { v: 1500000, t: 'n' };
      sheet['G20'] = { v: 30000000, t: 'n' };
      sheet['A21'] = { v: 'TỔNG CỘNG', t: 's' };
      sheet['G21'] = { v: 30000000, t: 'n' };

      wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, sheet, 'Sheet1');
    }

    expect(isCustomerBudgetWorkbook(wb)).toBe(true);
    const parsed = parseCustomerBudgetWorkbook(wb);

    expect(parsed['Tên hồ sơ']).toBeDefined();
    expect(parsed['Tên hồ sơ'].length).toBeGreaterThan(0);
    expect(parsed['Tên khách hàng']).toBeDefined();

    if (isLocalFilePresent) {
      expect(parsed.__costLines.length).toBe(21);
      expect(parsed.__financialReconciliation?.revenueDelta).toBe(0);
      expect(parsed.__financialReconciliation?.costDelta).toBe(0);
    } else {
      expect(parsed.__costLines.length).toBe(1);
      expect(parsed.__costLines[0].description).toBe('Dịch vụ lưu trú');
      expect(parsed.__costLines[0].sourceAmount).toBe(30000000);
      expect(parsed.__financialReconciliation?.costDelta).toBe(0);
      expect(parsed.__financialReconciliation?.status).toBe('MATCHED');
    }
  });

  // =========================================================================
  // SCENARIO 3: EXTRA BANNER & 5 BLANK ROWS INSERTED ABOVE ROW 1
  // =========================================================================
  it('Scenario 3: Test with extra banner rows inserted above row 1 parses identical data', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    // Rows 1-6: Company Logo, decorative greeting, banner
    sheet['A1'] = { v: 'SKYLUX LUXURY TRAVEL GROUP', t: 's' };
    sheet['A2'] = { v: 'CÔNG TY TNHH DU LỊCH & SỰ KIỆN QUỐC TẾ', t: 's' };
    sheet['A3'] = { v: 'Hotline: 1900 6868 | Email: booking@skyluxtravel.com', t: 's' };

    // Shifted Title from row 9 down to row 15
    sheet['A15'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D15'] = { v: 'TOUR PHÚ QUỐC RESORT 5 SAO', t: 's' };
    sheet['C16'] = { v: 'Khách hàng:', t: 's' };
    sheet['D16'] = { v: 'Bà Lê Thu Hà', t: 's' };
    sheet['E16'] = { v: 'SĐT:', t: 's' };
    sheet['F16'] = { v: '0978999888', t: 's' };
    sheet['B17'] = { v: 'Tuyến:', t: 's' };
    sheet['C17'] = { v: 'Hà Nội - Phú Quốc', t: 's' };

    // Shifted STT Header down to row 25
    sheet['A25'] = { v: 'STT', t: 's' };
    sheet['B25'] = { v: 'NỘI DUNG CHI PHÍ', t: 's' };
    sheet['C25'] = { v: 'NHÀ CUNG CẤP', t: 's' };
    sheet['D25'] = { v: 'SL', t: 's' };
    sheet['E25'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F25'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G25'] = { v: 'THÀNH TIỀN', t: 's' };

    // Service line at row 27
    sheet['A27'] = { v: 'I', t: 's' };
    sheet['B27'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    sheet['B28'] = { v: 'JW Marriott Phu Quoc Emerald Bay', t: 's' };
    sheet['C28'] = { v: 'JW Marriott PQ', t: 's' };
    sheet['D28'] = { v: 5, t: 'n' };
    sheet['E28'] = { v: 3, t: 'n' };
    sheet['F28'] = { v: 6000000, t: 'n' };
    sheet['G28'] = { v: 90000000, t: 'n' };

    sheet['A29'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G29'] = { v: 90000000, t: 'n' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'Du_Toan_Banner');

    expect(isCustomerBudgetWorkbook(wb)).toBe(true);
    const parsed = parseCustomerBudgetWorkbook(wb);

    expect(parsed['Tên hồ sơ']).toBe('TOUR PHÚ QUỐC RESORT 5 SAO');
    expect(parsed['Tên khách hàng']).toBe('Bà Lê Thu Hà');
    expect(parsed['Số điện thoại']).toBe('0978999888');
    expect(parsed['Tuyến đường']).toBe('Hà Nội - Phú Quốc');
    expect(parsed.__costLines).toHaveLength(1);
    expect(parsed.__costLines[0].description).toBe('JW Marriott Phu Quoc Emerald Bay');
    expect(parsed.__costLines[0].supplierName).toBe('JW Marriott PQ');
    expect(parsed.__costLines[0].sourceAmount).toBe(90000000);
    expect(parsed.__financialReconciliation?.status).toBe('MATCHED');
  });

  // =========================================================================
  // SCENARIO 4: 75 COST ROWS VERIFIES ZERO TRUNCATION (NO 51-ROW LIMIT)
  // =========================================================================
  it('Scenario 4: Test with 75 cost rows verifies all 75 items are created in database without truncation', async () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR GRAND TOUR VIỆT NAM 30 NGÀY', t: 's' };
    sheet['C10'] = { v: 'Khách hàng:', t: 's' };
    sheet['D10'] = { v: 'Đoàn Khách Thụy Sĩ', t: 's' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['C18'] = { v: 'NHÀ CUNG CẤP', t: 's' };
    sheet['D18'] = { v: 'SL', t: 's' };
    sheet['E18'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F18'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G18'] = { v: 'THÀNH TIỀN', t: 's' };

    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };

    let totalSum = 0;
    // Generate exactly 75 cost lines from row 21 to row 95
    for (let i = 1; i <= 75; i++) {
      const rowNum = 20 + i;
      const unitPrice = 1000000 * i;
      sheet[`B${rowNum}`] = { v: `Dịch vụ cao cấp ngày thứ ${i}`, t: 's' };
      sheet[`C${rowNum}`] = { v: `Nhà cung cấp số ${i}`, t: 's' };
      sheet[`D${rowNum}`] = { v: 1, t: 'n' };
      sheet[`E${rowNum}`] = { v: 1, t: 'n' };
      sheet[`F${rowNum}`] = { v: unitPrice, t: 'n' };
      sheet[`G${rowNum}`] = { v: unitPrice, t: 'n' };
      totalSum += unitPrice;
    }

    // Summary row at row 96
    sheet['A96'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G96'] = { v: totalSum, t: 'n' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(wb);
    expect(parsed.__costLines).toHaveLength(75);
    expect(parsed.__sourceSummary.totalCost).toBe(totalSum);

    // Confirm session with 75 lines
    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-75',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'user-1',
      fileName: 'tour-75-services.xlsx',
    });
    rowRepository.find.mockResolvedValue([
      {
        id: 'row-1',
        sessionId: 'sess-75',
        status: 'VALID',
        rawData: validImportFixture({}),
          normalizedData: {
          code: 'TOUR-75-001',
          name: parsed['Tên hồ sơ'],
          customerName: parsed['Tên khách hàng'],
          importFormat: CUSTOMER_BUDGET_FORMAT,
          costLines: parsed.__costLines,
          sourceSummary: parsed.__sourceSummary,
          financialReconciliation: parsed.__financialReconciliation,
        },
      },
    ]);

    await service.confirm('org-1', 'sess-75');

    const savedCostLines = savedEntities.get('EstimateCostLine') || [];
    expect(savedCostLines).toHaveLength(75);
    expect(savedCostLines[74].description).toBe('Dịch vụ cao cấp ngày thứ 75');
  });

  // =========================================================================
  // SCENARIO 5: CUSTOM 8% VAT HEADER APPLIES 8% TAX
  // =========================================================================
  it('Scenario 5: Test with custom 8% VAT header verifies 8% tax application across section I lines', async () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR KÍCH CẦU DU LỊCH VAT 8%', t: 's' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };

    // Header specifies 8% VAT
    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'CHI PHÍ ĐẦU VÀO CÓ VAT (8%)', t: 's' };
    sheet['B21'] = { v: 'Phòng khách sạn 5 sao', t: 's' };
    sheet['D21'] = { v: 2, t: 'n' };
    sheet['E21'] = { v: 1, t: 'n' };
    sheet['F21'] = { v: 2500000, t: 'n' };
    sheet['G21'] = { v: 5000000, t: 'n' };

    // Section II has 0% VAT
    sheet['A23'] = { v: 'II', t: 's' };
    sheet['B23'] = { v: 'CHI PHÍ KHÔNG CÓ VAT', t: 's' };
    sheet['B24'] = { v: 'Vé thắng cảnh', t: 's' };
    sheet['D24'] = { v: 2, t: 'n' };
    sheet['E24'] = { v: 1, t: 'n' };
    sheet['F24'] = { v: 100000, t: 'n' };
    sheet['G24'] = { v: 200000, t: 'n' };

    sheet['A25'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G25'] = { v: 5200000, t: 'n' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(wb);
    expect(parsed.__costLines).toHaveLength(2);
    expect(parsed.__costLines[0].vatRate).toBe(8);
    expect(parsed.__costLines[1].vatRate).toBe(0);

    // Verify grossAmount calculation upon confirmation
    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-vat8',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'user-1',
      fileName: 'budget_vat8.xlsx',
    });
    rowRepository.find.mockResolvedValue([
      {
        id: 'row-1',
        sessionId: 'sess-vat8',
        status: 'VALID',
        rawData: validImportFixture({}),
          normalizedData: {
          name: parsed['Tên hồ sơ'],
          importFormat: CUSTOMER_BUDGET_FORMAT,
          costLines: parsed.__costLines,
        },
      },
    ]);

    await service.confirm('org-1', 'sess-vat8');

    const savedCostLines = savedEntities.get('EstimateCostLine') || [];
    expect(savedCostLines).toHaveLength(2);
    // Line 1: netAmount = 5,000,000; grossAmount = 5,000,000 * 1.08 = 5,400,000
    expect(savedCostLines[0].vatRate).toBe(8);
    expect(savedCostLines[0].netAmount).toBe(5000000);
    expect(savedCostLines[0].grossAmount).toBe(5400000);

    // Line 2: netAmount = 200,000; grossAmount = 200,000 * 1.0 = 200,000
    expect(savedCostLines[1].vatRate).toBe(0);
    expect(savedCostLines[1].grossAmount).toBe(200000);
  });

  // =========================================================================
  // SCENARIO 6: TAMPERED EXCEL SUMMARY TRIGGERS MISMATCH & RESPECTS OVERRIDE
  // =========================================================================
  it('Scenario 6: Test with manually edited summary cell triggers MISMATCH alert and respects user override selection', async () => {
    const revenueLines = [{ quantity: 1, unitPrice: 150000000 }]; // 150M
    const costLines = [
      { quantity: 1, multiplier: 1, unitPrice: 100000000, sourceAmount: 100000000 }, // 100M
    ];

    // Tampered sourceSummary: User changed summary total cost in Excel cell G52 from 100M to 85M
    const tamperedSummary = {
      totalRevenue: 150000000,
      totalCost: 85000000, // 15M discrepancy!
      totalProfit: 65000000,
    };

    const reconciliation = computeFinancialReconciliation(
      revenueLines,
      costLines,
      tamperedSummary,
    );

    expect(reconciliation.status).toBe('MISMATCH');
    expect(reconciliation.costDelta).toBe(15000000);
    expect(reconciliation.warnings).toHaveLength(2); // cost and profit delta warnings
    expect(reconciliation.warnings[0]).toContain('Chênh lệch chi phí');

    // Confirm with user selection "PRESERVE_EXCEL_SUMMARY"
    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-override',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'user-1',
      fileName: 'budget_tampered.xlsx',
    });
    rowRepository.find.mockResolvedValue([
      {
        id: 'row-1',
        sessionId: 'sess-override',
        status: 'VALID',
        rawData: validImportFixture({}),
          normalizedData: {
          name: 'Tour Có Chênh Lệch Đối Soát',
          customerName: 'Khách VIP Alpha',
          importFormat: CUSTOMER_BUDGET_FORMAT,
          revenueLines,
          costLines,
          sourceSummary: tamperedSummary,
          financialReconciliation: reconciliation,
          reconciliationResolution: 'PRESERVE_EXCEL_SUMMARY',
        },
      },
    ]);

    await service.confirm('org-1', 'sess-override');

    const estimates = savedEntities.get('Estimate') || [];
    expect(estimates).toHaveLength(1);
    const estimateNote = estimates[0].note;
    expect(estimateNote).toContain('Đối soát tài chính: MISMATCH');
    expect(estimateNote).toContain('Lựa chọn đối soát: Giữ nguyên số tổng Excel');
    expect(estimateNote).toContain('Chi phí nguồn: 85.000.000 đ');
  });

  it('Ticket 06 - independently calculates cost amounts and flags line-level formula tampering', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TOÁN', t: 's' };
    sheet['D9'] = { v: 'TOUR TÍNH TOÁN ĐỘC LẬP', t: 's' };
    sheet['B10'] = { v: 'Tuyến:', t: 's' };
    sheet['C10'] = { v: 'Hà Nội - Sapa', t: 's' };
    sheet['A11'] = { v: 'STT', t: 's' };
    sheet['B11'] = { v: 'NỘI DUNG', t: 's' };
    sheet['D11'] = { v: 'SL', t: 's' };
    sheet['E11'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F11'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G11'] = { v: 'THÀNH TIỀN', t: 's' };

    sheet['A12'] = { v: 'I', t: 's' };
    sheet['B12'] = { v: 'CHI PHÍ CÓ VAT', t: 's' };

    // Line 1: Normal formula (10 * 1 * 100,000 = 1,000,000)
    sheet['A13'] = { v: 1, t: 'n' };
    sheet['B13'] = { v: 'Vé tham quan Fansipan', t: 's' };
    sheet['D13'] = { v: 10, t: 'n' };
    sheet['E13'] = { v: 1, t: 'n' };
    sheet['F13'] = { v: 100000, t: 'n' };
    sheet['G13'] = { v: 1000000, t: 'n' };

    // Line 2: Tampered cell (10 * 1 * 200,000 = 2,000,000, but cell G14 was edited to 3,500,000)
    sheet['A14'] = { v: 2, t: 'n' };
    sheet['B14'] = { v: 'Xe đưa đón Sapa', t: 's' };
    sheet['D14'] = { v: 10, t: 'n' };
    sheet['E14'] = { v: 1, t: 'n' };
    sheet['F14'] = { v: 200000, t: 'n' };
    sheet['G14'] = { v: 3500000, t: 'n' }; // Tampered!

    sheet['A15'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G15'] = { v: 4500000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(workbook);
    expect(parsed.__costLines).toHaveLength(2);
    expect(parsed.__costLines[0].isTamperedFormula).toBe(false);
    expect(parsed.__costLines[0].calculatedAmount).toBe(1000000);

    // Verify tampered line was caught independently
    expect(parsed.__costLines[1].isTamperedFormula).toBe(true);
    expect(parsed.__costLines[1].calculatedAmount).toBe(2000000);
    expect(parsed.__costLines[1].sourceAmount).toBe(3500000);

    // Reconciliation reflects independent sum (1M + 2M = 3M) vs Excel summary (4.5M)
    expect(parsed.__financialReconciliation?.status).toBe('MISMATCH');
    expect(parsed.__financialReconciliation?.calculatedCost).toBe(3000000);
    expect(parsed.__financialReconciliation?.costDelta).toBe(1500000);
    expect(
      parsed.__financialReconciliation?.warnings.some((w) =>
        w.includes('có công thức lệch'),
      ),
    ).toBe(true);
  });

  it('Ticket 06 - auto-calculates revenue unit price when unit price is missing but total is provided', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TOÁN', t: 's' };
    sheet['D9'] = { v: 'TOUR GIÁ DOANH THU', t: 's' };
    // Revenue row: 10 pax, unit price omitted in col F, total amount in col G = 60,000,000
    sheet['B10'] = { v: 'Người lớn', t: 's' };
    sheet['C10'] = { v: 10, t: 'n' }; // Quantity
    sheet['G10'] = { v: 60000000, t: 'n' }; // Total amount in column G (col 6)

    sheet['A11'] = { v: 'STT', t: 's' };
    sheet['B11'] = { v: 'NỘI DUNG', t: 's' };
    sheet['D11'] = { v: 'SL', t: 's' };
    sheet['F11'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G11'] = { v: 'THÀNH TIỀN', t: 's' };
    sheet['A12'] = { v: 'I', t: 's' };
    sheet['B12'] = { v: 'CHI PHÍ CÓ VAT', t: 's' };
    sheet['A13'] = { v: 1, t: 'n' };
    sheet['B13'] = { v: 'Khách sạn Sapa', t: 's' };
    sheet['D13'] = { v: 10, t: 'n' };
    sheet['F13'] = { v: 500000, t: 'n' };
    sheet['G13'] = { v: 5000000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(workbook);
    expect(parsed.__revenueLines).toHaveLength(1);
    expect(parsed.__revenueLines[0].quantity).toBe(10);
    // Unit price must be derived as 60,000,000 / 10 = 6,000,000, NOT 60,000,000!
    expect(parsed.__revenueLines[0].unitPrice).toBe(6000000);
  });

  it('Ticket 06 - stops parsing after 3 consecutive blank rows when TỔNG CỘNG is missing, avoiding footer notes', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TOÁN', t: 's' };
    sheet['D9'] = { v: 'TOUR KHÔNG CÓ DÒNG TỔNG CỘNG', t: 's' };
    sheet['A11'] = { v: 'STT', t: 's' };
    sheet['B11'] = { v: 'NỘI DUNG', t: 's' };
    sheet['D11'] = { v: 'SL', t: 's' };
    sheet['F11'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G11'] = { v: 'THÀNH TIỀN', t: 's' };

    sheet['A12'] = { v: 'I', t: 's' };
    sheet['B12'] = { v: 'CHI PHÍ CÓ VAT', t: 's' };
    sheet['A13'] = { v: 1, t: 'n' };
    sheet['B13'] = { v: 'Dịch vụ 1', t: 's' };
    sheet['D13'] = { v: 1, t: 'n' };
    sheet['F13'] = { v: 100000, t: 'n' };
    sheet['G13'] = { v: 100000, t: 'n' };

    // Rows 14, 15, 16 are completely blank!
    // Row 17 has footer remarks that should NOT be ingested as cost lines
    sheet['B17'] = { v: 'Lưu ý: Báo giá chưa bao gồm tiền tip hướng dẫn viên', t: 's' };
    sheet['D17'] = { v: 1, t: 'n' };
    sheet['F17'] = { v: 500000, t: 'n' };
    sheet['G17'] = { v: 500000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(workbook);
    // Must contain only Dịch vụ 1, NOT the footer remark!
    expect(parsed.__costLines).toHaveLength(1);
    expect(parsed.__costLines[0].description).toBe('Dịch vụ 1');
  });

  it('Ticket 06 - evaluates candidate header rows by keyword scoring and picks the highest scoring row', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TOÁN', t: 's' };
    sheet['D9'] = { v: 'TOUR NHIỀU DÒNG TIÊU ĐỀ', t: 's' };

    // Row 10: Partial match (only has STT and NỘI DUNG -> score 4)
    sheet['A10'] = { v: 'STT', t: 's' };
    sheet['B10'] = { v: 'NỘI DUNG TỔNG THỂ', t: 's' };

    // Row 12: Full match (STT + NỘI DUNG + SL + HỆ SỐ + ĐƠN GIÁ + THÀNH TIỀN -> score 8)
    sheet['A12'] = { v: 'STT', t: 's' };
    sheet['B12'] = { v: 'NỘI DUNG DỊCH VỤ', t: 's' };
    sheet['C12'] = { v: 'NHÀ CUNG CẤP', t: 's' };
    sheet['D12'] = { v: 'SL', t: 's' };
    sheet['E12'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F12'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G12'] = { v: 'THÀNH TIỀN', t: 's' };

    sheet['A13'] = { v: 'I', t: 's' };
    sheet['B13'] = { v: 'CHI PHÍ CÓ VAT', t: 's' };
    sheet['A14'] = { v: 1, t: 'n' };
    sheet['B14'] = { v: 'Ăn trưa Sapa', t: 's' };
    sheet['C14'] = { v: 'Nhà hàng Hoa Ban', t: 's' };
    sheet['D14'] = { v: 20, t: 'n' };
    sheet['E14'] = { v: 1, t: 'n' };
    sheet['F14'] = { v: 150000, t: 'n' };
    sheet['G14'] = { v: 3000000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(workbook);
    expect(parsed.__costLines).toHaveLength(1);
    expect(parsed.__costLines[0].description).toBe('Ăn trưa Sapa');
    expect(parsed.__costLines[0].supplierName).toBe('Nhà hàng Hoa Ban');
    expect(parsed.__costLines[0].quantity).toBe(20);
    expect(parsed.__costLines[0].unitPrice).toBe(150000);
  });

  it('correctly reconciles net profit using the standard 1.08 travel agency VAT divisor', () => {
    const revenueLines = [
      { quantity: 30, unitPrice: 4500000 },
      { quantity: 2, unitPrice: 3150000 },
      { quantity: 2, unitPrice: 2250000 },
    ]; // 145,800,000
    const costLines = [
      {
        quantity: 1,
        multiplier: 1,
        unitPrice: 196310006,
        vatRate: 10,
        description: 'Chi phí có VAT',
      },
      {
        quantity: 1,
        multiplier: 1,
        unitPrice: 4850000,
        vatRate: 0,
        description: 'Chi phí chưa VAT',
      },
    ];
    // Source summary from Excel computed with 1.08 divisor:
    // Net Revenue = 145,800,000 / 1.08 = 135,000,000
    // Net Cost = 196,310,006 / 1.08 + 4,850,000 = 186,618,524.07407406
    // Net Profit = 135,000,000 - 186,618,524.07407406 = -51,618,524.07407406
    const sourceSummary = {
      totalRevenue: 145800000,
      totalCost: 201160006,
      totalProfit: -51618524.07407406,
    };

    const rec = computeFinancialReconciliation(
      revenueLines,
      costLines,
      sourceSummary,
    );
    expect(rec.status).toBe('MATCHED');
    expect(rec.calculatedRevenue).toBe(145800000);
    expect(rec.calculatedCost).toBe(201160006);
    expect(rec.calculatedGrossProfit).toBeCloseTo(-51618524.074, 2);
    expect(rec.profitDelta).toBeLessThan(1);
    expect(rec.calculatedProfitMarginPercent).toBe(-38.24);
  });

  it('persists startDate, endDate, and default revenueRecognitionDate (endDate || startDate) on dossier confirmation, and allows missing-date warning confirmation', async () => {
    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-dates-confirm',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'user-1',
      fileName: 'dates_confirm.xlsx',
    });
    rowRepository.find.mockResolvedValue([
      {
        id: 'row-with-dates',
        sessionId: 'sess-dates-confirm',
        status: 'VALID',
        rawData: validImportFixture({}),
          normalizedData: {
          code: 'TOUR-DEC-02',
          name: 'Tour Đà Nẵng 4N3Đ',
          customerName: 'Khách A',
          startDate: '2026-12-02',
          endDate: '2026-12-05',
          importFormat: CUSTOMER_BUDGET_FORMAT,
          revenueLines: [],
          costLines: [],
          warnings: [],
          hasWarning: false,
        },
      },
      {
        id: 'row-without-dates',
        sessionId: 'sess-dates-confirm',
        status: 'VALID',
        rawData: validImportFixture({}),
          normalizedData: {
          code: 'TOUR-NO-DATE',
          name: 'Tour Chưa Có Ngày',
          customerName: 'Khách B',
          importFormat: CUSTOMER_BUDGET_FORMAT,
          revenueLines: [],
          costLines: [],
          warnings: [{ type: 'MISSING_SCHEDULE_DATE', message: 'Missing date' }],
          hasWarning: true,
        },
      },
    ]);

    const result = await service.confirm('org-1', 'sess-dates-confirm');
    expect(result.importedRowsCount).toBe(2);
    expect(result.createdDossiers[0].hasDuplicateWarning).toBe(false);
    expect(result.createdDossiers[1].hasDuplicateWarning).toBe(false);

    const dossiers = savedEntities.get('Dossier') || [];
    expect(dossiers).toHaveLength(2);
    expect(dossiers[0].startDate).toBe('2026-12-02');
    expect(dossiers[0].endDate).toBe('2026-12-05');
    expect(dossiers[0].revenueRecognitionDate).toBe('2026-12-05');
    expect(dossiers[1].startDate).toBeUndefined();
    expect(dossiers[1].revenueRecognitionDate).toBeUndefined();
  });

  it('SATGURU agency E2E: parses dates, requires a phone, and reuses matching customers without overwriting', async () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['G15'] = { v: 'LOẠI HÌNH', t: 's' };
    sheet['H15'] = { v: 'INBOUND', t: 's' };
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'SATGURU HANOI - HALONG 4N3Đ', t: 's' };
    sheet['C10'] = { v: 'Khách hàng:', t: 's' };
    sheet['D10'] = { v: 'Ms. Priya (SATGURU)', t: 's' };
    sheet['E10'] = { v: 'Email:', t: 's' };
    sheet['F10'] = { v: 'booking@satguru.com', t: 's' };
    sheet['B11'] = { v: 'Tuyến:', t: 's' };
    sheet['C11'] = { v: 'Hà Nội - Hạ Long', t: 's' };
    sheet['E11'] = { v: 'Thời gian:', t: 's' };
    sheet['F11'] = { v: '11-14/12/2026', t: 's' };

    sheet['B13'] = { v: 'Người lớn', t: 's' };
    sheet['C13'] = { v: 10, t: 'n' };
    sheet['F13'] = { v: 5000000, t: 'n' };
    sheet['G13'] = { v: 50000000, t: 'n' };

    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['C18'] = { v: 'NHÀ CUNG CẤP', t: 's' };
    sheet['D18'] = { v: 'SL', t: 's' };
    sheet['E18'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F18'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G18'] = { v: 'THÀNH TIỀN', t: 's' };

    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    // Real cost row
    sheet['A21'] = { v: 1, t: 'n' };
    sheet['B21'] = { v: 'Xe 16 chỗ đón tiễn', t: 's' };
    sheet['C21'] = { v: 'Nhà xe Alpha', t: 's' };
    sheet['D21'] = { v: 1, t: 'n' };
    sheet['E21'] = { v: 4, t: 'n' };
    sheet['F21'] = { v: 2000000, t: 'n' };
    sheet['G21'] = { v: 8000000, t: 'n' };
    // Zero-value (0/0/0/0) template placeholder cost row
    sheet['A22'] = { v: 2, t: 'n' };
    sheet['B22'] = { v: 'Chi phí phát sinh dự phòng', t: 's' };
    sheet['D22'] = { v: 0, t: 'n' };
    sheet['E22'] = { v: 0, t: 'n' };
    sheet['F22'] = { v: 0, t: 'n' };
    sheet['G22'] = { v: 0, t: 'n' };

    sheet['A23'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G23'] = { v: 8000000, t: 'n' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(wb);
    expect(parsed['Ngày bắt đầu']).toBe('2026-12-11');
    expect(parsed['Ngày kết thúc']).toBe('2026-12-14');
    expect(parsed['Số điện thoại']).toBe('');
    expect(parsed['Email']).toBe('booking@satguru.com');
    expect(parsed.__costLines).toHaveLength(2);
    expect(parsed.__costLines[1]).toEqual(
      expect.objectContaining({
        description: 'Chi phí phát sinh dự phòng',
        quantity: 0,
        multiplier: 0,
        unitPrice: 0,
        sourceAmount: 0,
      }),
    );

    (parsed as any)['Số điện thoại'] = '0912345678';

    const existingAgencyCustomer = {
      id: 'cust-satguru-1',
      organizationId: 'org-1',
      code: 'KH-SATGURU',
      displayName: 'SATGURU Travel',
      phone: '02439998888',
      email: 'booking@satguru.com',
      dateOfBirth: '1990-01-01',
    };

    const processorRowRepo = {
      delete: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn(async (r) => r),
      find: jest.fn().mockResolvedValue([
        {
          id: 'row-satguru-1',
          sessionId: 'sess-satguru',
          rowNumber: 1,
          rawData: parsed,
          status: 'PENDING',
        },
      ]),
    };
    const processorErrorRepo = {
      delete: jest.fn(),
      create: jest.fn((dto) => dto),
      save: jest.fn(),
    };
    const processorSessionRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sess-satguru',
        organizationId: 'org-1',
        template: null,
      }),
      update: jest.fn(),
    };
    const processorCustomerRepo = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([existingAgencyCustomer]),
    };

    const processor = new ImportProcessor(
      processorSessionRepo as any,
      processorRowRepo as any,
      processorErrorRepo as any,
      processorCustomerRepo as any,
    );

    await (processor as any).handleValidateRows('sess-satguru');

    expect(processorErrorRepo.save).not.toHaveBeenCalled();
    const validatedRow = processorRowRepo.save.mock.calls[0][0];
    expect(validatedRow.status).toBe('VALID');
    expect(validatedRow.normalizedData.customerId).toBeUndefined();
    expect(validatedRow.normalizedData.customerStatus).toBe('NEW_TO_BE_CREATED');
    expect(validatedRow.normalizedData.customerName).toBe(
      'Ms. Priya (SATGURU)',
    );
    expect(validatedRow.normalizedData.startDate).toBe('2026-12-11');
    expect(validatedRow.normalizedData.endDate).toBe('2026-12-14');
    expect(validatedRow.normalizedData.costLines).toHaveLength(2);

    // Confirm through ImportsService creates a new Customer for Ms. Priya (SATGURU) without mutating existingAgencyCustomer
    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-satguru',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'sales-1',
      fileName: 'satguru.xlsx',
    });
    rowRepository.find.mockResolvedValue([validatedRow]);

    const txUpdate = jest.fn();
    const txManager = {
      findOne: jest.fn(async (entity, options) => {
        if (entity !== Customer) return null;
        const where = options?.where || {};
        return (where.id === existingAgencyCustomer.id || where.code === existingAgencyCustomer.code)
          ? existingAgencyCustomer : null;
      }),
      find: jest.fn().mockImplementation(async (entity: any) => {
        if (entity === Customer) return [existingAgencyCustomer];
        return [];
      }),
      create: jest.fn((_entity, data) => data),
      save: jest.fn().mockImplementation((entity, data) => {
        const entityName = entity?.name || 'Entity';
        if (!savedEntities.has(entityName)) {
          savedEntities.set(entityName, []);
        }
        const record = {
          id: `${entityName.toLowerCase()}-${savedEntities.get(entityName)!.length + 1}`,
          ...data,
        };
        savedEntities.get(entityName)!.push(record);
        return Promise.resolve(record);
      }),
      update: txUpdate,
    };
    dataSource.transaction.mockImplementationOnce((cb: any) => cb(txManager));

    const confirmResult = await service.confirm('org-1', 'sess-satguru');
    expect(confirmResult.importedRowsCount).toBe(1);

    const createdCustomers = savedEntities.get('Customer') || [];
    expect(createdCustomers).toHaveLength(1);
    expect(createdCustomers[0].displayName).toBe('Ms. Priya (SATGURU)');
    expect(createdCustomers[0].email).toBe('booking@satguru.com');
    expect(createdCustomers[0].assignedSalesId).toBe('sales-1');

    const dossiers = savedEntities.get('Dossier') || [];
    expect(dossiers).toHaveLength(1);
    expect(dossiers[0].customerId).toBe(createdCustomers[0].id);
    expect(dossiers[0]).not.toHaveProperty('customerName');
    expect(dossiers[0].startDate).toBe('2026-12-11');
    expect(dossiers[0].endDate).toBe('2026-12-14');
    expect(dossiers[0].salesUserId).toBe('sales-1');
    expect(dossiers[0].createdBy).toBe('sales-1');

    const savedCostLines = savedEntities.get('EstimateCostLine') || [];
    expect(savedCostLines).toHaveLength(2);
    expect(savedCostLines[1]).toEqual(
      expect.objectContaining({
        description: 'Chi phí phát sinh dự phòng',
        quantity: 0,
        multiplier: 0,
        unitPrice: 0,
        sourceAmount: 0,
        netAmount: 0,
        grossAmount: 0,
      }),
    );

    // Existing Customer's non-empty phone, email, dateOfBirth, displayName must remain untouched
    expect(txUpdate).not.toHaveBeenCalled();

    // Returning SATGURU Travel import (same name + shared email) reuses cust-satguru-1 without updating it
    processorRowRepo.save.mockClear();
    processorRowRepo.find.mockResolvedValue([
      {
        id: 'row-satguru-returning',
        sessionId: 'sess-satguru-returning',
        rowNumber: 1,
        rawData: { ...parsed, 'Tên khách hàng': 'satguru travel' },
        status: 'PENDING',
      },
    ]);
    await (processor as any).handleValidateRows('sess-satguru-returning');
    const returningRow = processorRowRepo.save.mock.calls[0][0];
    expect(returningRow.normalizedData.customerId).toBe('cust-satguru-1');
    expect(returningRow.normalizedData.customerStatus).toBe('EXISTING');

    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-satguru-returning',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'sales-1',
      fileName: 'satguru-returning.xlsx',
    });
    rowRepository.find.mockResolvedValue([returningRow]);
    dataSource.transaction.mockImplementationOnce((cb: any) => cb(txManager));

    await service.confirm('org-1', 'sess-satguru-returning');
    expect(savedEntities.get('Customer')).toHaveLength(1);
    expect(dossiers[1].customerId).toBe('cust-satguru-1');
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('attributes newly created customer from customer-budget import to importing sales user', async () => {
    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-new-sales-cust',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'sales-owner-1',
      fileName: 'new_client_budget.xlsx',
    });
    rowRepository.find.mockResolvedValue([
      {
        id: 'row-new-1',
        sessionId: 'sess-new-sales-cust',
        status: 'VALID',
        rawData: validImportFixture({}),
          normalizedData: {
          name: 'Tour Mới Của Sales',
          importFormat: CUSTOMER_BUDGET_FORMAT,
          customerName: 'Khách Mới Tinh',
          phone: '0981112233',
          email: 'khachmoi@skylux.vn',
          revenueLines: [],
          costLines: [],
        },
      },
    ]);

    const result = await service.confirm('org-1', 'sess-new-sales-cust');
    expect(result.importedRowsCount).toBe(1);

    const createdCustomers = savedEntities.get('Customer') || [];
    expect(createdCustomers).toHaveLength(1);
    expect(createdCustomers[0].assignedSalesId).toBe('sales-owner-1');
  });

  it('persists finite unitPrice=0 for zero-quantity cost lines omitting unitPrice during confirmation', async () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR ZERO UNIT PRICE', t: 's' };
    sheet['B10'] = { v: 'Khách hàng:', t: 's' };
    sheet['C10'] = { v: 'Khách Zero Test', t: 's' };
    sheet['C12'] = { v: 0, t: 'n' };
    sheet['F12'] = { v: 2000000, t: 'n' };
    sheet['C13'] = { v: 2, t: 'n' };
    sheet['F13'] = { v: 5400000, t: 'n' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['D18'] = { v: 'SL', t: 's' };
    sheet['E18'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F18'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G18'] = { v: 'THÀNH TIỀN', t: 's' };

    sheet['B19'] = { v: 'Dịch vụ 0 pax', t: 's' };
    sheet['D19'] = { v: 0, t: 'n' };
    sheet['E19'] = { v: 1, t: 'n' };
    sheet['G19'] = { v: 500000, t: 'n' };

    sheet['B20'] = { v: 'Dịch vụ HS 0', t: 's' };
    sheet['D20'] = { v: 2, t: 'n' };
    sheet['E20'] = { v: 0, t: 'n' };
    sheet['G20'] = { v: 0, t: 'n' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
    const parsed = parseCustomerBudgetWorkbook(wb);

    expect(parsed.__financialReconciliation?.calculatedRevenue).toBe(10800000);
    expect(parsed.__financialReconciliation?.calculatedCost).toBe(0);
    expect(parsed.__financialReconciliation?.status).toBe('MISMATCH');

    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-zero-guard',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'user-1',
      fileName: 'zero_guard.xlsx',
    });
    rowRepository.find.mockResolvedValue([
      {
        id: 'row-zero-1',
        sessionId: 'sess-zero-guard',
        status: 'VALID',
        rawData: validImportFixture({}),
          normalizedData: {
          name: parsed['Tên hồ sơ'],
          customerName: parsed['Tên khách hàng'],
          importFormat: CUSTOMER_BUDGET_FORMAT,
          revenueLines: parsed.__revenueLines,
          costLines: parsed.__costLines,
          sourceSummary: parsed.__sourceSummary,
          financialReconciliation: parsed.__financialReconciliation,
        },
      },
    ]);

    await service.confirm('org-1', 'sess-zero-guard');

    const savedCosts = savedEntities.get('EstimateCostLine') || [];
    expect(savedCosts).toHaveLength(2);
    for (const savedCost of savedCosts) {
      expect(Number.isFinite(savedCost.unitPrice)).toBe(true);
      expect(savedCost.unitPrice).toBe(0);
      expect(savedCost.netAmount).toBe(0);
      expect(savedCost.grossAmount).toBe(0);
    }

    const savedRevenues = savedEntities.get('EstimateRevenueLine') || [];
    expect(savedRevenues[0].quantity).toBe(0);
    expect(savedRevenues[0].netAmount).toBe(0);
  });

  it('persists accurate EstimateRevenueLine quantities and unit prices for shifted-column revenue tables on confirmation', async () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR DỊCH CỘT DOANH THU E2E', t: 's' };
    sheet['B10'] = { v: 'Khách hàng:', t: 's' };
    sheet['C10'] = { v: 'Công ty Dịch Cột', t: 's' };

    // Shifted revenue table with explicit headers (cols H..K) and swapped THÀNH TIỀN / ĐƠN GIÁ
    sheet['H11'] = { v: 'ĐỐI TƯỢNG', t: 's' };
    sheet['I11'] = { v: 'SL', t: 's' };
    sheet['J11'] = { v: 'THÀNH TIỀN', t: 's' };
    sheet['K11'] = { v: 'ĐƠN GIÁ', t: 's' };

    sheet['H12'] = { v: 'Người lớn', t: 's' };
    sheet['I12'] = { v: 10, t: 'n' };
    sheet['J12'] = { v: 54000000, t: 'n' };
    sheet['K12'] = { v: 5400000, t: 'n' };

    sheet['H13'] = { v: 'Trẻ em 70%', t: 's' };
    sheet['I13'] = { v: 2, t: 'n' };
    sheet['J13'] = { v: 7560000, t: 'n' };

    sheet['B15'] = { v: 'TỔNG DOANH THU', t: 's' };
    sheet['C15'] = { v: 61560000, t: 'n' };

    // Standard cost table
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['D18'] = { v: 'SL', t: 's' };
    sheet['E18'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F18'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G18'] = { v: 'THÀNH TIỀN', t: 's' };
    sheet['A19'] = { v: 'I', t: 's' };
    sheet['B19'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    sheet['B20'] = { v: 'Xe 29 chỗ', t: 's' };
    sheet['D20'] = { v: 1, t: 'n' };
    sheet['E20'] = { v: 1, t: 'n' };
    sheet['F20'] = { v: 40000000, t: 'n' };
    sheet['G20'] = { v: 40000000, t: 'n' };
    sheet['A21'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G21'] = { v: 40000000, t: 'n' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');

    const parsed = parseCustomerBudgetWorkbook(wb);
    expect(parsed.__revenueLines).toHaveLength(2);
    expect(parsed.__revenueLines[0]).toEqual(
      expect.objectContaining({ quantity: 10, unitPrice: 5400000 }),
    );
    expect(parsed.__revenueLines[1]).toEqual(
      expect.objectContaining({ quantity: 2, unitPrice: 3780000 }),
    );
    expect(parsed.__financialReconciliation?.status).toBe('MATCHED');

    sessionRepository.findOne.mockResolvedValue({
      id: 'sess-shifted-rev',
      organizationId: 'org-1',
      status: ImportSessionStatus.READY_FOR_REVIEW,
      errorRows: 0,
      uploadedBy: 'user-1',
      fileName: 'shifted_revenue.xlsx',
    });
    rowRepository.find.mockResolvedValue([
      {
        id: 'row-shifted-rev-1',
        sessionId: 'sess-shifted-rev',
        status: 'VALID',
        rawData: validImportFixture({}),
          normalizedData: {
          name: parsed['Tên hồ sơ'],
          customerName: parsed['Tên khách hàng'],
          importFormat: CUSTOMER_BUDGET_FORMAT,
          revenueLines: parsed.__revenueLines,
          costLines: parsed.__costLines,
          sourceSummary: parsed.__sourceSummary,
          financialReconciliation: parsed.__financialReconciliation,
        },
      },
    ]);

    const result = await service.confirm('org-1', 'sess-shifted-rev');
    expect(result.importedRowsCount).toBe(1);

    const savedRevenues = savedEntities.get('EstimateRevenueLine') || [];
    expect(savedRevenues).toHaveLength(2);
    expect(savedRevenues[0]).toEqual(
      expect.objectContaining({
        description: 'Người lớn',
        quantity: 10,
        unitPrice: 5400000,
        grossAmount: 54000000,
        netAmount: 54000000,
      }),
    );
    expect(savedRevenues[1]).toEqual(
      expect.objectContaining({
        description: 'Trẻ em 70%',
        quantity: 2,
        unitPrice: 3780000,
        grossAmount: 7560000,
        netAmount: 7560000,
      }),
    );
  });
});
