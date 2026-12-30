import * as xlsx from 'xlsx';
import {
  computeFinancialReconciliation,
  CUSTOMER_BUDGET_FORMAT,
  isCustomerBudgetWorkbook,
  parseCustomerBudgetWorkbook,
} from './customer-budget.parser';

describe('customer-budget.parser', () => {
  it('recognizes and parses the customer budget layout', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    const values: Record<string, unknown> = {
      A9: 'DỰ TRÙ',
      D9: 'TOUR CÔNG TY ABC',
      C10: 'Nguyễn Văn A',
      E10: 974231555,
      G10: 'nguyenvana@gmail.com',
      I10: new Date('2020-08-19T00:00:00.000Z'),
      C11: 'Đà Nẵng - Hội An - Huế',
      F11: '30/07-02/08/2026',
      G11: 'Số ngày:',
      H11: '3 ngày 2 đêm',
      C12: 30,
      F12: 4500000,
      C13: 2,
      F13: 3150000,
      C14: 2,
      F14: 2250000,
      C15: 2,
      F15: 0,
      G13: 'MẢNG',
      H13: 'TOUR',
      G15: 'LOẠI HÌNH',
        H15: 'NỘI ĐỊA',
      C16: 145800000,
      C17: 27085179.63,
      D17: 0.2,
      A52: 'TỔNG CỘNG',
      G52: 201160006,
      A18: 'STT',
      A20: 'I',
      B20: 'DỊCH VỤ ĐẦU VÀO CÓ VAT',
      A21: '1.1',
      B21: 'VÉ THAM QUAN',
      B22: 'Hội An - Người lớn',
      C22: 'Công ty Vé Hội An',
      D22: 30,
      E22: 1,
      F22: 80000,
      G22: 2400000,
      H22: 'HOÀN THÀNH',
      A45: 'II',
      B45: 'DỊCH VỤ ĐẦU VÀO CHƯA VAT',
      A46: 1,
      B46: 'Khăn +Nước',
      D46: 30,
      E46: 3,
      F46: 10000,
      G46: 900000,
      A51: 7,
      B51: 'Bảo hiểm Du lịch trong nước',
      C51: '120tr/vụ/ngày',
      D51: 30,
      E51: 1,
      F51: 5000,
      G51: 150000,
    };
    for (const [address, value] of Object.entries(values)) {
      sheet[address] = {
        v: value,
        t: value instanceof Date ? 'd' : typeof value === 'number' ? 'n' : 's',
      };
    }
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    expect(isCustomerBudgetWorkbook(workbook)).toBe(true);
    const row = parseCustomerBudgetWorkbook(workbook);

    expect(row.__importFormat).toBe(CUSTOMER_BUDGET_FORMAT);
    expect(row['Mã hồ sơ']).toBe('300726-TOUR-CONG-TY-ABC');
    expect(row['Tên hồ sơ']).toBe('TOUR CÔNG TY ABC');
    expect(row['Số điện thoại']).toBe('0974231555');
    expect(row['Ngày bắt đầu']).toBe('2026-07-30');
    expect(row['Ngày kết thúc']).toBe('2026-08-02');
    expect(row.tourDuration).toBe('3 ngày 2 đêm');
    expect(row.__businessLineCode).toBe('TOUR_DOMESTIC');
    expect(row.__businessLineName).toBe('TOUR');
    expect(row.__marketTypeCode).toBe('DOMESTIC');
    expect(row.__marketTypeName).toBe('NỘI ĐỊA');
    expect(row.__revenueLines).toHaveLength(4);
    expect(row.__costLines).toHaveLength(3);
    expect(row.__costLines[0]).toEqual(
      expect.objectContaining({
        serviceCategoryCode: 'ENTRANCE_FEE',
        categoryName: 'VÉ THAM QUAN',
        supplierName: 'Công ty Vé Hội An',
        quantity: 30,
        unitPrice: 80000,
        vatRate: 10,
        sourceAmount: 2400000,
      }),
    );
    expect(row.__costLines[2].supplierName).toBeUndefined();
  });

  it('preserves SỰ KIỆN and INBOUND classifications for confirmation', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    const values: Record<string, unknown> = {
      A9: 'DỰ TRÙ',
      D9: 'TOUR CÔNG TY ABC',
      F11: '30/08-02/09/2026',
      G13: 'MẢNG',
        H13: 'SỰ KIỆN',
      G15: 'LOẠI HÌNH',
      H15: 'INBOUND',
      A18: 'STT',
    };
    for (const [address, value] of Object.entries(values)) {
      sheet[address] = {
        v: value,
        t: typeof value === 'number' ? 'n' : 's',
      };
    }
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);

    expect(row.__businessLineName).toBe('SỰ KIỆN');
    expect(row.__businessLineCode).toBe('MICE');
    expect(row.__marketTypeName).toBe('INBOUND');
    expect(row.__marketTypeCode).toBe('INBOUND');
  });

  it('maps VÉ LẺ to the ticket business line and keeps INBOUND', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    const values: Record<string, unknown> = {
      A9: 'DỰ TRÙ',
      D9: 'TOUR CÔNG TY ABC',
      F11: '30/09-02/10/2026',
      G13: 'MẢNG',
      H13: 'VÉ LẺ',
      G15: 'LOẠI HÌNH',
      H15: 'INBOUND',
      A18: 'STT',
    };
    for (const [address, value] of Object.entries(values)) {
      sheet[address] = { v: value, t: 's' };
    }
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);

    expect(row.__businessLineName).toBe('VÉ LẺ');
    expect(row.__businessLineCode).toBe('TICKET_VISA');
    expect(row.__marketTypeCode).toBe('INBOUND');
  });

  it('infers the start year as the previous year when a range crosses New Year', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    const values: Record<string, unknown> = {
      A9: 'DỰ TRÙ',
      D9: 'TOUR TẾT',
      F11: '30/12-02/01/2027',
      A18: 'STT',
    };
    for (const [address, value] of Object.entries(values)) {
      sheet[address] = { v: value, t: 's' };
    }
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);

    expect(row['Ngày bắt đầu']).toBe('2026-12-30');
    expect(row['Ngày kết thúc']).toBe('2027-01-02');
  });

  it('preserves explicit years when a range crosses New Year', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    const values: Record<string, unknown> = {
      A9: 'DỰ TRÙ',
      D9: 'TOUR TẾT',
      F11: '30/12/2026-02/01/2027',
      A18: 'STT',
    };
    for (const [address, value] of Object.entries(values)) {
      sheet[address] = { v: value, t: 's' };
    }
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);

    expect(row['Ngày bắt đầu']).toBe('2026-12-30');
    expect(row['Ngày kết thúc']).toBe('2027-01-02');
  });
  it('parses cost lines with blank descriptions as empty strings instead of generating synthetic text', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    const values: Record<string, unknown> = {
      A9: 'DỰ TRÙ',
      D9: 'TOUR CÔNG TY ABC',
      F11: '30/07-02/08/2026',
      A18: 'STT',
      A20: 'I',
      B20: 'DỊCH VỤ ĐẦU VÀO CÓ VAT',
      A21: '1.2b',
      B21: 'ĂN UỐNG',
      B22: 'Trưa ngày 30/07',
      C22: 'NH MADAM LÂN',
      D22: 30,
      E22: 1,
      F22: 200000,
      G22: 6000000,
      // Row 23 has empty description (B23 is blank)
      D23: 2,
      E23: 1,
      F23: 200001,
      G23: 400002,
      // Row 24 has empty description (B24 is blank)
      D24: 2,
      E24: 1,
      F24: 200002,
      G24: 400004,
    };
    for (const [address, value] of Object.entries(values)) {
      sheet[address] = {
        v: value,
        t: typeof value === 'number' ? 'n' : 's',
      };
    }
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);
    expect(row.__costLines).toHaveLength(3);
    expect(row.__costLines[0].description).toBe('Trưa ngày 30/07');
    expect(row.__costLines[1].description).toBe('');
    expect(row.__costLines[2].description).toBe('');
  });

  it('recognizes lowercase and diacritic variation sheet names (e.g. "Dự toán")', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR MIỀN TÂY', t: 's' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'Dự toán');

    expect(isCustomerBudgetWorkbook(workbook)).toBe(true);
    const row = parseCustomerBudgetWorkbook(workbook);
    expect(row['Tên hồ sơ']).toBe('TOUR MIỀN TÂY');
  });

  it('dynamically parses a shifted sheet where rows are moved down due to logo/header', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    // Shifting everything down by 5 rows (Logo in rows 1-5)
    // Title at row 14 instead of row 9
    sheet['A14'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D14'] = { v: 'TOUR NHA TRANG', t: 's' };
    // Route at row 16
    sheet['B16'] = { v: 'Tuyến Tour:', t: 's' };
    sheet['C16'] = { v: 'Nha Trang - Bình Ba', t: 's' };
    sheet['E16'] = { v: 'Thời gian:', t: 's' };
    sheet['F16'] = { v: '10/08-14/08/2026', t: 's' };
    sheet['H16'] = { v: '4 ngày 3 đêm', t: 's' };
    // STT at row 23 instead of row 18
    sheet['A23'] = { v: 'STT', t: 's' };
    sheet['B23'] = { v: 'NỘI DUNG', t: 's' };
    sheet['C23'] = { v: 'NHÀ CUNG CẤP', t: 's' };
    sheet['D23'] = { v: 'SL', t: 's' };
    sheet['E23'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F23'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G23'] = { v: 'THÀNH TIỀN', t: 's' };
    // Section I at row 25
    sheet['A25'] = { v: 'I', t: 's' };
    sheet['B25'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    sheet['A26'] = { v: '1.1', t: 's' };
    sheet['B26'] = { v: 'KHÁCH SẠN', t: 's' };
    sheet['B27'] = { v: 'Khách sạn Mường Thanh 4*', t: 's' };
    sheet['C27'] = { v: 'Mường Thanh Hospitality', t: 's' };
    sheet['D27'] = { v: 10, t: 'n' };
    sheet['E27'] = { v: 3, t: 'n' };
    sheet['F27'] = { v: 1200000, t: 'n' };
    sheet['G27'] = { v: 36000000, t: 'n' };
    // Total at row 28
    sheet['A28'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G28'] = { v: 36000000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN TOUR');

    expect(isCustomerBudgetWorkbook(workbook)).toBe(true);
    const row = parseCustomerBudgetWorkbook(workbook);

    expect(row['Tên hồ sơ']).toBe('TOUR NHA TRANG');
    expect(row['Tuyến đường']).toBe('Nha Trang - Bình Ba');
    expect(row['Ngày bắt đầu']).toBe('2026-08-10');
    expect(row['Ngày kết thúc']).toBe('2026-08-14');
    expect(row.tourDuration).toBe('4 ngày 3 đêm');
    expect(row.__costLines).toHaveLength(1);
    expect(row.__costLines[0].supplierName).toBe('Mường Thanh Hospitality');
    expect(row.__costLines[0].sourceAmount).toBe(36000000);
    expect(row.__sourceSummary.totalCost).toBe(36000000);
  });

  it('parses long tours beyond row 51 without truncation', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR XUYÊN VIỆT 21 NGÀY', t: 's' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    sheet['A21'] = { v: '1.1', t: 's' };
    sheet['B21'] = { v: 'VẬN CHUYỂN', t: 's' };

    // Generate 60 service rows from row 22 to row 81
    for (let r = 22; r <= 81; r++) {
      sheet[`B${r}`] = { v: `Chặng di chuyển ngày ${r - 21}`, t: 's' };
      sheet[`D${r}`] = { v: 1, t: 'n' };
      sheet[`E${r}`] = { v: 1, t: 'n' };
      sheet[`F${r}`] = { v: 1000000, t: 'n' };
      sheet[`G${r}`] = { v: 1000000, t: 'n' };
    }
    // Summary at row 82 (far beyond row 51)
    sheet['A82'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G82'] = { v: 60000000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);
    expect(row.__costLines).toHaveLength(60);
    expect(row.__sourceSummary.totalCost).toBe(60000000);
  });

  it('handles row-deleted files matching the structure of mau.xlsx where STT is at A17 and Sheet1', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR CÔNG TY ABC', t: 's' };
    sheet['B10'] = { v: 'Tuyến Tour:', t: 's' };
    sheet['C10'] = { v: 'Đà Nẵng - Hội An - Huế', t: 's' };
    sheet['E10'] = { v: 'Thời gian:', t: 's' };
    sheet['F10'] = { v: '30/07-02/08/2026', t: 's' };
    sheet['G10'] = { v: 'Số ngày:', t: 's' };
    sheet['H10'] = { v: '3 ngày 2 đêm', t: 's' };
    // Revenue at row 11-14
    sheet['B11'] = { v: 'Số lượng người lớn', t: 's' };
    sheet['C11'] = { v: 30, t: 'n' };
    sheet['E11'] = { v: 'Đơn giá NL', t: 's' };
    sheet['F11'] = { v: 4500000, t: 'n' };
    // Summary at row 15-16
    sheet['B15'] = { v: 'Tổng doanh thu', t: 's' };
    sheet['C15'] = { v: 145800000, t: 'n' };
    sheet['B16'] = { v: 'Tổng lợi nhuận', t: 's' };
    sheet['C16'] = { v: 27085179, t: 'n' };
    sheet['D16'] = { v: 0.2, t: 'n' };
    // Header at A17
    sheet['A17'] = { v: 'STT', t: 's' };
    sheet['B17'] = { v: 'NỘI DUNG', t: 's' };
    sheet['A19'] = { v: 'I', t: 's' };
    sheet['B19'] = { v: 'DỊCH VỤ ĐẦU VÀO CÓ VAT', t: 's' };
    sheet['A20'] = { v: '1.1', t: 's' };
    sheet['B20'] = { v: 'VÉ THAM QUAN', t: 's' };
    sheet['B21'] = { v: 'Hội An - Người lớn', t: 's' };
    sheet['D21'] = { v: 30, t: 'n' };
    sheet['E21'] = { v: 1, t: 'n' };
    sheet['F21'] = { v: 80000, t: 'n' };
    sheet['G21'] = { v: 2400000, t: 'n' };
    sheet['A51'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G51'] = { v: 201160006, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'Sheet1');

    expect(isCustomerBudgetWorkbook(workbook)).toBe(true);
    const row = parseCustomerBudgetWorkbook(workbook);

    expect(row['Tên hồ sơ']).toBe('TOUR CÔNG TY ABC');
    expect(row['Tuyến đường']).toBe('Đà Nẵng - Hội An - Huế');
    expect(row['Ngày bắt đầu']).toBe('2026-07-30');
    expect(row['Ngày kết thúc']).toBe('2026-08-02');
    expect(row.__costLines).toHaveLength(1);
    expect(row.__revenueLines).toHaveLength(1);
    expect(row.__revenueLines[0].unitPrice).toBe(4500000);
    expect(row.__sourceSummary.totalCost).toBe(201160006);
    expect(row.__sourceSummary.totalRevenue).toBe(145800000);
  });

  it('detects custom VAT rate from section header (e.g. "CÓ VAT (8%)")', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR HẠ LONG', t: 's' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'DỊCH VỤ ĐẦU VÀO CÓ VAT (8%)', t: 's' };
    sheet['A21'] = { v: '1.1', t: 's' };
    sheet['B21'] = { v: 'DU THUYỀN', t: 's' };
    sheet['B22'] = { v: 'Du thuyền Ambassador 5*', t: 's' };
    sheet['D22'] = { v: 2, t: 'n' };
    sheet['E22'] = { v: 1, t: 'n' };
    sheet['F22'] = { v: 5000000, t: 'n' };
    sheet['G22'] = { v: 10000000, t: 'n' };
    sheet['A23'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G23'] = { v: 10000000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);
    expect(row.__costLines[0].vatRate).toBe(8);
  });

  it('reads inline VAT percentage from dedicated VAT column', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR ĐÀ LẠT', t: 's' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['G18'] = { v: 'THÀNH TIỀN', t: 's' };
    sheet['H18'] = { v: 'VAT (%)', t: 's' };
    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    sheet['A21'] = { v: '1.1', t: 's' };
    sheet['B21'] = { v: 'VÉ THAM QUAN', t: 's' };
    sheet['B22'] = { v: 'Vé Thung Lũng Tình Yêu (Vé ưu đãi 5%)', t: 's' };
    sheet['D22'] = { v: 10, t: 'n' };
    sheet['E22'] = { v: 1, t: 'n' };
    sheet['F22'] = { v: 250000, t: 'n' };
    sheet['G22'] = { v: 2500000, t: 'n' };
    sheet['H22'] = { v: 5, t: 'n' }; // 5% inline
    sheet['A23'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G23'] = { v: 2500000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);
    expect(row.__costLines[0].vatRate).toBe(5);
  });

  it('applies defaultSectionIVatRate option when header does not specify VAT', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR PHÚ QUỐC', t: 's' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    sheet['A21'] = { v: '1.1', t: 's' };
    sheet['B21'] = { v: 'KHÁCH SẠN', t: 's' };
    sheet['B22'] = { v: 'Resort Vinpearl', t: 's' };
    sheet['D22'] = { v: 2, t: 'n' };
    sheet['E22'] = { v: 1, t: 'n' };
    sheet['F22'] = { v: 3000000, t: 'n' };
    sheet['G22'] = { v: 6000000, t: 'n' };
    sheet['A23'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G23'] = { v: 6000000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook, {
      defaultSectionIVatRate: 12,
    });
    expect(row.__costLines[0].vatRate).toBe(12);

    sheet['B20'] = { v: 'DỊCH VỤ CÓ VAT (8%)', t: 's' };
    expect(parseCustomerBudgetWorkbook(workbook, {
      defaultSectionIVatRate: 12,
    }).__costLines[0].vatRate).toBe(8);
  });

  it('computes 2-way financial reconciliation and detects discrepancies', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR SÀI GÒN', t: 's' };
    // Revenue: 10 adults * 2,000,000 = 20,000,000
    sheet['C12'] = { v: 10, t: 'n' };
    sheet['F12'] = { v: 2000000, t: 'n' };
    // Excel source claims Total Revenue is 20,000,000
    sheet['C16'] = { v: 20000000, t: 'n' };

    // Cost: 1 item * 12,000,000
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    sheet['A21'] = { v: '1.1', t: 's' };
    sheet['B21'] = { v: 'XE', t: 's' };
    sheet['B22'] = { v: 'Xe 29 chỗ', t: 's' };
    sheet['D22'] = { v: 1, t: 'n' };
    sheet['E22'] = { v: 1, t: 'n' };
    sheet['F22'] = { v: 12000000, t: 'n' };
    sheet['G22'] = { v: 12000000, t: 'n' };

    // Tampered total cost: Excel cell G52 claims 15,000,000 instead of 12,000,000
    sheet['A23'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G23'] = { v: 15000000, t: 'n' };
    sheet['G52'] = { v: 15000000, t: 'n' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);
    const reconciliation = row.__financialReconciliation;

    expect(reconciliation).toBeDefined();
    expect(reconciliation?.calculatedRevenue).toBe(20000000);
    expect(reconciliation?.calculatedCost).toBe(12000000);
    // When source profit is unset, net profit uses the revenue and cost divisors separately
    expect(reconciliation?.calculatedGrossProfit).toBeCloseTo(
      20000000 / 1.08 - 12000000 / 1.10,
      2,
    );
    expect(reconciliation?.calculatedProfitMarginPercent).toBe(41.09);
    // Discrepancy detected because 15,000,000 in Excel != 12,000,000 calculated
    expect(reconciliation?.status).toBe('MISMATCH');
    expect(reconciliation?.costDelta).toBe(3000000);
    expect(reconciliation?.warnings.length).toBeGreaterThan(0);
    expect(reconciliation?.warnings[0]).toContain('Chênh lệch chi phí');
  });

  it('marks reconciliation status as MATCHED when figures agree within 1 VND', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR CẦN THƠ', t: 's' };
    sheet['C12'] = { v: 5, t: 'n' };
    sheet['F12'] = { v: 1000000, t: 'n' };
    sheet['C16'] = { v: 5000000, t: 'n' }; // Revenue matches

    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['A20'] = { v: 'I', t: 's' };
    sheet['B20'] = { v: 'DỊCH VỤ CÓ VAT', t: 's' };
    sheet['A21'] = { v: '1.1', t: 's' };
    sheet['B21'] = { v: 'TÀU', t: 's' };
    sheet['B22'] = { v: 'Tàu Chợ Nổi', t: 's' };
    sheet['D22'] = { v: 1, t: 'n' };
    sheet['E22'] = { v: 1, t: 'n' };
    sheet['F22'] = { v: 3000000, t: 'n' };
    sheet['G22'] = { v: 3000000, t: 'n' };

    sheet['A23'] = { v: 'TỔNG CỘNG', t: 's' };
    sheet['G23'] = { v: 3000000, t: 'n' }; // Cost matches
    sheet['G52'] = { v: 3000000, t: 'n' };
    sheet['C17'] = { v: 2000000, t: 'n' }; // Profit = 5,000,000 - 3,000,000 = 2,000,000

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);
    const reconciliation = row.__financialReconciliation;

    expect(reconciliation?.status).toBe('MATCHED');
    expect(reconciliation?.revenueDelta).toBe(0);
    expect(reconciliation?.costDelta).toBe(0);
    expect(reconciliation?.profitDelta).toBe(0);
    expect(reconciliation?.warnings).toHaveLength(0);
  });

  it('extracts native Excel Date cells with schedule labels without hijacking customer dob', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR ĐÀ LẠT CAO CẤP', t: 's' };
    sheet['B10'] = { v: 'Ngày sinh:', t: 's' };
    sheet['C10'] = { v: new Date('1991-03-14T00:00:00.000Z'), t: 'd' };
    sheet['B11'] = { v: 'Ngày đi:', t: 's' };
    sheet['C11'] = { v: new Date(2026, 11, 2), t: 'd' };
    sheet['E11'] = { v: 'Ngày về:', t: 's' };
    sheet['F11'] = { v: new Date(2026, 11, 6), t: 'd' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(workbook);
    expect(row['Ngày sinh nhật']).toBe('1991-03-14');
    expect(row['Ngày bắt đầu']).toBe('2026-12-02');
    expect(row['Ngày kết thúc']).toBe('2026-12-06');
  });

  it('extracts prefixed ranges, duration-inferred endDate, and single-day tours accurately', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR HẠ LONG 4N3Đ', t: 's' };
    sheet['B11'] = { v: 'Ngày khởi hành:', t: 's' };
    sheet['C11'] = { v: '02/12/2026', t: 's' };
    sheet['G11'] = { v: 'Số ngày:', t: 's' };
    sheet['H11'] = { v: '4 ngày 3 đêm', t: 's' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
    const inferredRow = parseCustomerBudgetWorkbook(wb);
    expect(inferredRow['Ngày bắt đầu']).toBe('2026-12-02');
    expect(inferredRow['Ngày kết thúc']).toBe('2026-12-05');

    const singleSheet = xlsx.utils.aoa_to_sheet([]);
    singleSheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    singleSheet['D9'] = { v: 'THUÊ XE 1 NGÀY', t: 's' };
    singleSheet['B11'] = { v: 'Từ ngày: 15.12.2026', t: 's' };
    singleSheet['A18'] = { v: 'STT', t: 's' };
    singleSheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    const singleWb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(singleWb, singleSheet, 'DỰ TOÁN');
    const singleRow = parseCustomerBudgetWorkbook(singleWb);
    expect(singleRow['Ngày bắt đầu']).toBe('2026-12-15');
    expect(singleRow['Ngày kết thúc']).toBe('2026-12-15');
  });

  it('preserves explicit zero quantities on revenue/cost lines and canonical unset VAT=0 during financial reconciliation', () => {
    const reconciliation = computeFinancialReconciliation(
      [
        { quantity: 0, unitPrice: 2000000 },
        { quantity: 2, unitPrice: 5400000 },
      ],
      [
        { quantity: 0, multiplier: 2, unitPrice: 1500000 },
        { quantity: 1, multiplier: 1, unitPrice: 5000000 },
      ],
      {
        totalRevenue: 10800000,
        totalCost: 5000000,
        totalProfit: 5000000,
      },
    );

    expect(reconciliation.calculatedRevenue).toBe(10800000);
    expect(reconciliation.calculatedCost).toBe(5000000);
    expect(reconciliation.revenueDelta).toBe(0);
    expect(reconciliation.costDelta).toBe(0);
    expect(reconciliation.profitDelta).toBe(0);
    expect(reconciliation.status).toBe('MATCHED');
    expect(reconciliation.warnings).toHaveLength(0);
  });

  it('guards missing-unitPrice cost rows against zero division when quantity or multiplier is zero', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR CHẶN CHIA 0', t: 's' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['D18'] = { v: 'SL', t: 's' };
    sheet['E18'] = { v: 'ĐVT', t: 's' };
    sheet['F18'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G18'] = { v: 'THÀNH TIỀN', t: 's' };

    sheet['B19'] = { v: 'Phí SL bằng 0 lệch công thức', t: 's' };
    sheet['D19'] = { v: 0, t: 'n' };
    sheet['E19'] = { v: 1, t: 'n' };
    sheet['G19'] = { v: 500000, t: 'n' };

    sheet['B20'] = { v: 'Phí HS bằng 0 đều 0', t: 's' };
    sheet['D20'] = { v: 2, t: 'n' };
    sheet['E20'] = { v: 0, t: 'n' };
    sheet['G20'] = { v: 0, t: 'n' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(wb);
    expect(row.__costLines).toHaveLength(2);

    expect(Number.isFinite(row.__costLines[0].unitPrice)).toBe(true);
    expect(row.__costLines[0].unitPrice).toBe(0);
    expect(row.__costLines[0].calculatedAmount).toBe(0);
    expect(row.__costLines[0].isTamperedFormula).toBe(true);

    expect(Number.isFinite(row.__costLines[1].unitPrice)).toBe(true);
    expect(row.__costLines[1].unitPrice).toBe(0);
    expect(row.__costLines[1].calculatedAmount).toBe(0);
    expect(row.__costLines[1].isTamperedFormula).toBe(false);
  });

  it('resolves shifted revenue tables by explicit revenue header labels (SL, ĐƠN GIÁ, THÀNH TIỀN) regardless of column offset', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR DỊCH CỘT DOANH THU', t: 's' };

    // Revenue table shifted right to cols H..K (cols 7..10), with swapped/non-legacy columns
    sheet['H11'] = { v: 'ĐỐI TƯỢNG', t: 's' };
    sheet['I11'] = { v: 'SL', t: 's' };
    sheet['J11'] = { v: 'THÀNH TIỀN', t: 's' };
    sheet['K11'] = { v: 'ĐƠN GIÁ', t: 's' };

    // Row 12: all 3 values supplied; unitPrice in col K (10) < totalAmount in col J (9)
    sheet['H12'] = { v: 'Người lớn', t: 's' };
    sheet['I12'] = { v: 10, t: 'n' };
    sheet['J12'] = { v: 55000000, t: 'n' };
    sheet['K12'] = { v: 5500000, t: 'n' };

    // Row 13: ĐƠN GIÁ omitted, only SL + THÀNH TIỀN provided (col J < col K)
    sheet['H13'] = { v: 'Trẻ em 70%', t: 's' };
    sheet['I13'] = { v: 2, t: 'n' };
    sheet['J13'] = { v: 7700000, t: 'n' };

    // Row 14: Trẻ em miễn phí with 0 price
    sheet['H14'] = { v: 'Trẻ em miễn phí', t: 's' };
    sheet['I14'] = { v: 1, t: 'n' };
    sheet['K14'] = { v: 0, t: 'n' };

    // Cost table at standard cols A..G
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['D18'] = { v: 'SL', t: 's' };
    sheet['E18'] = { v: 'HỆ SỐ', t: 's' };
    sheet['F18'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['G18'] = { v: 'THÀNH TIỀN', t: 's' };
    sheet['A19'] = { v: 'I', t: 's' };
    sheet['B19'] = { v: 'CHI PHÍ CÓ VAT', t: 's' };
    sheet['B20'] = { v: 'Khách sạn', t: 's' };
    sheet['D20'] = { v: 5, t: 'n' };
    sheet['E20'] = { v: 1, t: 'n' };
    sheet['F20'] = { v: 2000000, t: 'n' };
    sheet['G20'] = { v: 10000000, t: 'n' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');

    const row = parseCustomerBudgetWorkbook(wb);
    expect(row.__revenueLines).toHaveLength(3);
    expect(row.__revenueLines[0]).toEqual(
      expect.objectContaining({
        description: 'Người lớn',
        quantity: 10,
        unitPrice: 5500000,
      }),
    );
    expect(row.__revenueLines[1]).toEqual(
      expect.objectContaining({
        description: 'Trẻ em 70%',
        quantity: 2,
        unitPrice: 3850000,
      }),
    );
    expect(row.__revenueLines[2]).toEqual(
      expect.objectContaining({
        description: 'Trẻ em miễn phí',
        quantity: 1,
        unitPrice: 0,
      }),
    );
  });

  it('disambiguates headerless 2-cell revenue rows against TỔNG DOANH THU when shifted left or right or sharing one convention', () => {
    // Case A: Shifted left (cols C & D, < 6) with totalAmount as 2nd cell
    const leftSheet = xlsx.utils.aoa_to_sheet([]);
    leftSheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    leftSheet['D9'] = { v: 'TOUR DỊCH TRÁI TỔNG TIỀN', t: 's' };
    leftSheet['B12'] = { v: 'Người lớn', t: 's' };
    leftSheet['C12'] = { v: 10, t: 'n' };
    leftSheet['D12'] = { v: 50000000, t: 'n' }; // totalAmount in col D (index 3)
    leftSheet['B13'] = { v: 'Trẻ em 70%', t: 's' };
    leftSheet['C13'] = { v: 2, t: 'n' };
    leftSheet['D13'] = { v: 7000000, t: 'n' }; // totalAmount in col D (index 3)
    leftSheet['B15'] = { v: 'TỔNG DOANH THU', t: 's' };
    leftSheet['C15'] = { v: 57000000, t: 'n' };
    leftSheet['A18'] = { v: 'STT', t: 's' };
    leftSheet['B18'] = { v: 'NỘI DUNG', t: 's' };

    const leftWb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(leftWb, leftSheet, 'DỰ TOÁN');
    const leftRow = parseCustomerBudgetWorkbook(leftWb);

    expect(leftRow.__revenueLines).toHaveLength(2);
    expect(leftRow.__revenueLines[0]).toEqual(
      expect.objectContaining({ quantity: 10, unitPrice: 5000000 }),
    );
    expect(leftRow.__revenueLines[1]).toEqual(
      expect.objectContaining({ quantity: 2, unitPrice: 3500000 }),
    );

    // Case B: Shifted right (cols H & I, >= 6) with unitPrice as 2nd cell
    const rightSheet = xlsx.utils.aoa_to_sheet([]);
    rightSheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    rightSheet['D9'] = { v: 'TOUR DỊCH PHẢI ĐƠN GIÁ', t: 's' };
    rightSheet['B12'] = { v: 'Người lớn', t: 's' };
    rightSheet['H12'] = { v: 10, t: 'n' };
    rightSheet['I12'] = { v: 5000000, t: 'n' }; // unitPrice in col I (index 8 >= 6)
    rightSheet['B13'] = { v: 'Trẻ em 50%', t: 's' };
    rightSheet['H13'] = { v: 4, t: 'n' };
    rightSheet['I13'] = { v: 2500000, t: 'n' }; // unitPrice in col I (index 8 >= 6)
    rightSheet['B15'] = { v: 'TỔNG DOANH THU', t: 's' };
    rightSheet['C15'] = { v: 60000000, t: 'n' };
    rightSheet['A18'] = { v: 'STT', t: 's' };
    rightSheet['B18'] = { v: 'NỘI DUNG', t: 's' };

    const rightWb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(rightWb, rightSheet, 'DỰ TOÁN');
    const rightRow = parseCustomerBudgetWorkbook(rightWb);

    expect(rightRow.__revenueLines).toHaveLength(2);
    expect(rightRow.__revenueLines[0]).toEqual(
      expect.objectContaining({ quantity: 10, unitPrice: 5000000 }),
    );
    expect(rightRow.__revenueLines[1]).toEqual(
      expect.objectContaining({ quantity: 4, unitPrice: 2500000 }),
    );
  });

  it('disambiguates mixed 2-cell revenue rows against TỔNG DOANH THU within 1000 VND tolerance', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR MIXED 2-CELL', t: 's' };
    // Row 12 supplies unitPrice (10 * 5,000,000 = 50,000,000)
    sheet['B12'] = { v: 'Người lớn', t: 's' };
    sheet['C12'] = { v: 10, t: 'n' };
    sheet['D12'] = { v: 5000000, t: 'n' };
    // Row 13 supplies totalAmount (3 * 3,333,333 ~= 10,000,000, within rounding tolerance)
    sheet['B13'] = { v: 'Trẻ em 70%', t: 's' };
    sheet['C13'] = { v: 3, t: 'n' };
    sheet['D13'] = { v: 10000000, t: 'n' };
    // Declared total revenue = 60,000,500 (500 VND rounding diff <= 1000 VND tolerance)
    sheet['B15'] = { v: 'TỔNG DOANH THU', t: 's' };
    sheet['C15'] = { v: 60000500, t: 'n' };
    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
    const row = parseCustomerBudgetWorkbook(wb);

    expect(row.__revenueLines).toHaveLength(2);
    expect(row.__revenueLines[0]).toEqual(
      expect.objectContaining({
        description: 'Người lớn',
        quantity: 10,
        unitPrice: 5000000,
      }),
    );
    expect(row.__revenueLines[1]).toEqual(
      expect.objectContaining({
        description: 'Trẻ em 70%',
        quantity: 3,
        unitPrice: 3333333,
      }),
    );
  });

  it('uses dynamically mapped cost-table colPrice/colAmount in Priority 3 without hardcoded column letters (>= 6 or col F)', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR PRIORITY 3 SHIFTED', t: 's' };

    // No revenue header and no TỔNG DOANH THU.
    // Cost table is shifted right: ĐƠN GIÁ at col I (8), THÀNH TIỀN at col J (9).
    // Row 12: 2-cell revenue with 2nd cell in col G (6 < colPrice=8): must stay unitPrice (not divided because c >= 6!)
    sheet['B12'] = { v: 'Người lớn', t: 's' };
    sheet['C12'] = { v: 10, t: 'n' };
    sheet['G12'] = { v: 4500000, t: 'n' };

    // Row 13: 2-cell revenue with 2nd cell in col J (9 === colAmount): must divide by quantity
    sheet['B13'] = { v: 'Trẻ em 70%', t: 's' };
    sheet['C13'] = { v: 2, t: 'n' };
    sheet['J13'] = { v: 6300000, t: 'n' };

    // Row 14: 3-cell revenue with non-matching total and shifted ĐƠN GIÁ at col I (8): must resolve from colPrice=8
    sheet['B14'] = { v: 'Trẻ em 50%', t: 's' };
    sheet['C14'] = { v: 2, t: 'n' };
    sheet['F14'] = { v: 999, t: 'n' }; // Legacy col F should NOT win over dynamic colPrice=8
    sheet['I14'] = { v: 2250000, t: 'n' };
    sheet['J14'] = { v: 4600000, t: 'n' }; // Intentionally != 2 * 2,250,000 so fallback to colPrice triggers

    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };
    sheet['C18'] = { v: 'NHÀ CUNG CẤP', t: 's' };
    sheet['F18'] = { v: 'SL', t: 's' };
    sheet['G18'] = { v: 'HỆ SỐ', t: 's' };
    sheet['I18'] = { v: 'ĐƠN GIÁ', t: 's' };
    sheet['J18'] = { v: 'THÀNH TIỀN', t: 's' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
    const row = parseCustomerBudgetWorkbook(wb);

    expect(row.__revenueLines).toHaveLength(3);
    expect(row.__revenueLines[0]).toEqual(
      expect.objectContaining({
        description: 'Người lớn',
        quantity: 10,
        unitPrice: 4500000,
      }),
    );
    expect(row.__revenueLines[1]).toEqual(
      expect.objectContaining({
        description: 'Trẻ em 70%',
        quantity: 2,
        unitPrice: 3150000,
      }),
    );
    expect(row.__revenueLines[2]).toEqual(
      expect.objectContaining({
        description: 'Trẻ em 50%',
        quantity: 2,
        unitPrice: 2250000,
      }),
    );
  });

  it('falls back cleanly rather than dropping revenue rows when header maps SL+ĐƠN GIÁ but a row writes THÀNH TIỀN outside mapped header columns', () => {
    const sheet = xlsx.utils.aoa_to_sheet([]);
    sheet['A9'] = { v: 'DỰ TRÙ', t: 's' };
    sheet['D9'] = { v: 'TOUR FALLBACK HEADER', t: 's' };

    // Header maps only SL (col C) and ĐƠN GIÁ (col E), no THÀNH TIỀN header
    sheet['C10'] = { v: 'SL', t: 's' };
    sheet['E10'] = { v: 'ĐƠN GIÁ', t: 's' };

    // Row 11 follows header (col C & col E)
    sheet['B11'] = { v: 'Người lớn', t: 's' };
    sheet['C11'] = { v: 10, t: 'n' };
    sheet['E11'] = { v: 3000000, t: 'n' };

    // Row 12 omits col E (ĐƠN GIÁ) and writes total in col G alongside TỔNG DOANH THU = 34,000,000
    sheet['B12'] = { v: 'Trẻ em 70%', t: 's' };
    sheet['C12'] = { v: 2, t: 'n' };
    sheet['G12'] = { v: 4000000, t: 'n' };
    sheet['B13'] = { v: 'TỔNG DOANH THU', t: 's' };
    sheet['G13'] = { v: 34000000, t: 'n' };

    sheet['A18'] = { v: 'STT', t: 's' };
    sheet['B18'] = { v: 'NỘI DUNG', t: 's' };

    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
    const row = parseCustomerBudgetWorkbook(wb);

    expect(row.__revenueLines).toHaveLength(2);
    expect(row.__revenueLines[0]).toEqual(
      expect.objectContaining({
        description: 'Người lớn',
        quantity: 10,
        unitPrice: 3000000,
      }),
    );
    expect(row.__revenueLines[1]).toEqual(
      expect.objectContaining({
        description: 'Trẻ em 70%',
        quantity: 2,
        unitPrice: 2000000,
      }),
    );
  });

  describe('General Label-First Contact Extraction & Placeholder Filtering', () => {
    it('extracts Họ tên người liên hệ, numeric/international SĐT, and Email across non-legacy columns without label bleeding', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      const values: Record<string, unknown> = {
        A6: 'DỰ TOÁN',
        D6: 'TOUR CORPORATE SHIFTED',
        A8: 'Họ tên người liên hệ',
        B8: 'Võ Huy Hoàng',
        C8: 'SĐT',
        D8: '+84 974 231 560',
        E8: 'Email',
        F8: 'HuyHoangDN2005@Gmail.com',
        B10: 'Tuyến:',
        C10: 'Hà Nội - Đà Nẵng',
        E10: 'Thời gian:',
        F10: '15/10-18/10/2026',
        A14: 'STT',
        B14: 'NỘI DUNG',
      };
      for (const [addr, val] of Object.entries(values)) {
        sheet[addr] = { v: val, t: 's' };
      }

      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
      const row = parseCustomerBudgetWorkbook(wb);

      expect(row['Tên khách hàng']).toBe('Võ Huy Hoàng');
      expect(row['Số điện thoại']).toBe('0974231560');
      expect(row['Email']).toBe('huyhoangdn2005@gmail.com');
    });

    it('never grabs adjacent SĐT label when customer name value cell is empty, and rejects blank phone falling back to 9-digit total revenue', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      const values: Record<string, unknown> = {
        A9: 'DỰ TRÙ',
        D9: 'SATGURU AGENCY TEMPLATE',
        B10: 'Họ tên người liên hệ',
        C10: '',
        D10: 'SĐT',
        E10: '',
        F10: 'Email',
        G10: 'invoice.vn@satgurutravel.com',
        B12: 'Người lớn',
        C12: 10,
        F12: 35000000,
        G12: 350000000, // 9-digit revenue line starting with 3! Must NOT leak as phone 0350000000
        B16: 'TỔNG DOANH THU',
        C16: 145800000, // 9-digit revenue total! Must NOT leak as phone
        A18: 'STT',
        B18: 'NỘI DUNG',
      };
      for (const [addr, val] of Object.entries(values)) {
        sheet[addr] = { v: val, t: typeof val === 'number' ? 'n' : 's' };
      }

      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
      const row = parseCustomerBudgetWorkbook(wb);

      expect(row['Tên khách hàng']).toBe('');
      expect(row['Số điện thoại']).toBe('');
      expect(row['Email']).toBe('invoice.vn@satgurutravel.com');
    });

    it('parses corporate CODLUCK-style layout (numeric 9-digit phone, unnamed zero-cost row dropped, unnamed nonzero rows preserved)', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      const values: Record<string, unknown> = {
        D9: 'TOUR CÔNG TY CODLUCK',
        B10: 'Họ tên người liên hệ',
        C10: 'Võ Huy Hoàng',
        D10: 'SĐT',
        E10: 974231560,
        F10: 'Email',
        G10: 'huyhoangdn2005@gmail.com',
        H10: 'Ngày sinh nhật',
        I10: new Date('2020-08-20T00:00:00.000Z'),
        B16: 'TỔNG DOANH THU',
        C16: '145,800,000*',
        G13: 'MẢNG',
        H13: 'SỰ KIỆN',
        G15: 'LOẠI HÌNH',
        H15: 'OUTBOUND',
        A18: 'STT',
        B18: 'NỘI DUNG',
        C18: 'DIỄN GIẢI',
        D18: 'SL',
        E18: 'HỆ SỐ',
        F18: 'ĐƠN GIÁ',
        G18: 'THÀNH TIỀN',
        A20: 'I',
        B20: 'DỊCH VỤ ĐẦU VÀO CÓ VAT',
        A21: '1.2',
        B21: 'ĂN UỐNG',
        B31: 'Ăn trưa đoàn',
        D31: 30,
        E31: 1,
        F31: 200000,
        G31: 6000000,
        // Row 32-33: blank description with nonzero amounts -> keep for anomaly warning
        D32: 2,
        E32: 1,
        F32: 200001,
        G32: 400002,
        D33: 2,
        E33: 1,
        F33: 200002,
        G33: 400004,
        // Row 34: blank description, blank supplier, SL=2, unitPrice blank, amount=0 -> drop placeholder
        D34: 2,
        E34: 1,
        G34: 0,
        A36: 'TỔNG CỘNG',
        G36: 6800006,
      };
      for (const [addr, val] of Object.entries(values)) {
        sheet[addr] = {
          v: val,
          t: val instanceof Date ? 'd' : typeof val === 'number' ? 'n' : 's',
        };
      }

      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
      const row = parseCustomerBudgetWorkbook(wb);

      expect(row['Tên khách hàng']).toBe('Võ Huy Hoàng');
      expect(row['Số điện thoại']).toBe('0974231560');
      expect(row['Email']).toBe('huyhoangdn2005@gmail.com');
      expect(row['Ngày sinh nhật']).toBe('2020-08-20');
      expect(row.__costLines).toHaveLength(3);
      expect(row.__costLines[0].description).toBe('Ăn trưa đoàn');
      expect(row.__costLines[1].sourceAmount).toBe(400002);
      expect(row.__costLines[2].sourceAmount).toBe(400004);
    });

    it('drops unnamed 0/0/0/0 template placeholder cost rows while keeping named 0 đ complimentary lines', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      const values: Record<string, unknown> = {
        D9: 'SATGURU',
        B10: 'Họ tên người liên hệ',
        C10: 'Anh Min',
        D10: 'SĐT',
        E10: '',
        F10: 'Email',
        G10: 'invoice.vn@satgurutravel.com',
        G13: 'MẢNG',
        H13: 'XE',
        G15: 'LOẠI HÌNH',
        H15: 'NỘI ĐỊA',
        A18: 'STT',
        B18: 'NỘI DUNG',
        C18: 'DIỄN GIẢI',
        D18: 'SL',
        E18: 'HỆ SỐ',
        F18: 'ĐƠN GIÁ',
        G18: 'THÀNH TIỀN',
        A20: 'I',
        B20: 'DỊCH VỤ ĐẦU VÀO CÓ VAT',
        A21: '1',
        B21: 'Xe 45 chỗ Hà Nội',
        C21: 'Nhà xe Minh Việt',
        D21: 1,
        E21: 2,
        F21: 3500000,
        G21: 7000000,
        // Row 22 & 24: unused unnamed 0/0/0/0 template rows -> drop
        D22: 0,
        E22: 0,
        F22: 0,
        G22: 0,
        D24: 0,
        E24: 0,
        F24: 0,
        G24: '0*',
        // Row 25: named complimentary 0 đ item -> retain
        B25: 'Nước suối miễn phí trên xe',
        D25: 30,
        E25: 1,
        F25: 0,
        G25: 0,
      };
      for (const [addr, val] of Object.entries(values)) {
        sheet[addr] = { v: val, t: typeof val === 'number' ? 'n' : 's' };
      }

      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
      const row = parseCustomerBudgetWorkbook(wb);

      expect(row['Tên khách hàng']).toBe('Anh Min');
      expect(row['Số điện thoại']).toBe('');
      expect(row['Email']).toBe('invoice.vn@satgurutravel.com');
      expect(row.__costLines).toHaveLength(2);
      expect(row.__costLines[0].description).toBe('Xe 45 chỗ Hà Nội');
      expect(row.__costLines[1].description).toBe('Nước suối miễn phí trên xe');
      expect(row.__costLines[1].sourceAmount).toBe(0);
    });

    it('supports vertical stacked label+value headers and prevents HOTEL/TÊN KHÁCH SẠN substring collisions', () => {
      const sheet = xlsx.utils.aoa_to_sheet([]);
      const values: Record<string, unknown> = {
        D6: 'TOUR VERTICAL HEADER',
        B7: 'Tên khách sạn lưu trú',
        C7: 'Novotel Đà Nẵng',
        B8: 'Họ tên người liên hệ',
        B9: 'Trần Bảo Ngọc',
        D8: 'SĐT',
        D9: '0905123456',
        F8: 'Email',
        F9: 'ngoc.tran@hotelgroup.vn',
        A14: 'STT',
        B14: 'NỘI DUNG',
      };
      for (const [addr, val] of Object.entries(values)) {
        sheet[addr] = { v: val, t: 's' };
      }

      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, sheet, 'DỰ TOÁN');
      const row = parseCustomerBudgetWorkbook(wb);

      expect(row['Tên khách hàng']).toBe('Trần Bảo Ngọc');
      expect(row['Số điện thoại']).toBe('0905123456');
      expect(row['Email']).toBe('ngoc.tran@hotelgroup.vn');
    });
  });
});
