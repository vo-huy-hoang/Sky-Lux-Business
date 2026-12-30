import { OrganizationSetting } from '../../organizations/entities/organization-setting.entity';
import { readFinancialTaxRates } from '../../financials/financial-tax-settings.repository';
import { Optional, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import * as xlsx from 'xlsx';

import { ImportSession } from '../entities/import-session.entity';
import { ImportRow } from '../entities/import-row.entity';
import { ImportError } from '../entities/import-error.entity';
import { ImportSessionStatus, PriorityLevel } from '../../../common/enums';
import { Customer } from '../../customers/entities/customer.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { Dossier } from '../../dossiers/entities/dossier.entity';
import {
  CUSTOMER_BUDGET_FORMAT,
  businessLineCode,
  computeFinancialReconciliation,
  findCustomerBudgetSheet,
  looksLikeCustomerBudgetWorkbook,
  parseCustomerBudgetWorkbook,
} from '../customer-budget.parser';
import {
  ImportedBudgetPayload,
  ImportedNormalizedDossierPayload,
  ImportedSupplierResolutionItem,
  ImportStagingWarning,
  resolveReconciliationResolution,
} from '../imported-budget-payload.types';
import {
  extractDatesFromStagingRecord,
  normalizeCalendarDate,
} from '../schedule-date-extractor';
import { resolveStagingMappingKeys } from '../staging-row-validator';
import { evaluateCustomerContact } from '../customer-contact-policy';
import { matchCustomerCodeName } from '../customer-code-name-match';
import { evaluateImportRequirements, readImportMarketType } from '../import-required-fields';
import {
  CustomerIdentity,
  CustomerIdentityIndex,
} from './customer-identity-index';
import { sanitizeSpreadsheetCellValue } from '../../../common/utils/spreadsheet-sanitizer.util';

@Processor('import-queue')
export class ImportProcessor extends WorkerHost {
  private readonly logger = new Logger(ImportProcessor.name);

  constructor(
    @InjectRepository(ImportSession)
    private readonly sessionRepository: Repository<ImportSession>,
    @InjectRepository(ImportRow)
    private readonly rowRepository: Repository<ImportRow>,
    @InjectRepository(ImportError)
    private readonly errorRepository: Repository<ImportError>,
    @InjectRepository(Customer)
    private readonly customerRepository: Repository<Customer>,
    @Optional()
    @InjectRepository(Supplier)
    private readonly supplierRepository?: Repository<Supplier>,
    @Optional()
    @InjectRepository(Dossier)
    private readonly dossierRepository?: Repository<Dossier>,
    @Optional() @InjectRepository(OrganizationSetting)
    private readonly taxSettingRepository?: Repository<OrganizationSetting>,
  ) {
    super();
  }

  async process(job: Job<any>): Promise<any> {
    const { sessionId } = job.data;

    try {
      if (job.name === 'parse-excel') {
        await this.handleParseExcel(job);
      } else if (job.name === 'validate-rows') {
        await this.handleValidateRows(sessionId);
      }
    } catch (error) {
      // Log errors to session
      await this.sessionRepository.update(sessionId, {
        status: ImportSessionStatus.FAILED,
        summary: { error: error.message },
      });
      throw error;
    }
  }

  private async handleParseExcel(job: Job<any>) {
    const { sessionId, filePath } = job.data;

    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
    });

    if (!session) return;

    // Update status to PROCESSING
    await this.sessionRepository.update(sessionId, {
      status: ImportSessionStatus.PROCESSING,
    });

    // Parse Excel File
    if (!fs.existsSync(filePath)) {
      throw new Error(`Không tìm thấy tệp tin Excel tại: ${filePath}`);
    }

    const workbook = xlsx.readFile(filePath, { cellDates: true });
    const detectedBudgetSheet = findCustomerBudgetSheet(workbook);
    const sheetName = detectedBudgetSheet || workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];

    let rowsData: any[] = [];
    let budgetParsingError: string | null = null;
    const isBudgetCandidate = looksLikeCustomerBudgetWorkbook(workbook);

    if (isBudgetCandidate) {
      const financialTaxRates = await readFinancialTaxRates(this.taxSettingRepository, session.organizationId);
      try {
        rowsData = [parseCustomerBudgetWorkbook(workbook, { financialTaxRates })];
      } catch (err: any) {
        budgetParsingError =
          err?.message || 'Cấu trúc file Dự toán không hợp lệ';
      }
    } else {
      rowsData = xlsx.utils.sheet_to_json(sheet, { defval: '' });
    }

    // Clear existing raw rows in staging
    await this.rowRepository.delete({ sessionId });
    await this.errorRepository.delete({ sessionId });

    if (budgetParsingError) {
      const errorRow = this.rowRepository.create({
        sessionId,
        sheetName,
        rowNumber: 1,
        rawData: { error: budgetParsingError },
        status: 'ERROR',
        normalizedData: undefined,
      });
      await this.rowRepository.save(errorRow);

      const errorEntity = this.errorRepository.create({
        sessionId,
        rowNumber: 1,
        errorCode: 'BUDGET_FORMAT_ERROR',
        errorMessage: budgetParsingError,
      });
      await this.errorRepository.save(errorEntity);

      await this.sessionRepository.update(sessionId, {
        status: ImportSessionStatus.READY_FOR_REVIEW,
        totalRows: 1,
        processedRows: 1,
        validRows: 0,
        errorRows: 1,
      });
      return;
    }

    // Save staging records
    const importRows = rowsData.map((data, index) => {
      return this.rowRepository.create({
        sessionId,
        sheetName,
        rowNumber: isBudgetCandidate ? 1 : index + 2,
        rawData: data,
        status: 'PENDING',
      });
    });

    await this.rowRepository.save(importRows);

    // The upload is the original file used by dossier downloads. Keep it.

    // Update session status to READY_FOR_REVIEW
    await this.sessionRepository.update(sessionId, {
      status: ImportSessionStatus.READY_FOR_REVIEW,
      totalRows: importRows.length,
    });

    // Auto-trigger validation
    await this.handleValidateRows(sessionId);
  }

  private async handleValidateRows(sessionId: string) {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
      relations: { template: true },
    });

    if (!session) return;

    // Update status to PROCESSING
    await this.sessionRepository.update(sessionId, {
      status: ImportSessionStatus.PROCESSING,
    });

    // Delete existing errors for session
    await this.errorRepository.delete({ sessionId });

    // Fetch all staging rows
    const rows = await this.rowRepository.find({
      where: { sessionId },
      order: { rowNumber: 'ASC' },
    });

    const hasCustomerBudgetRows = rows.some(
      (row) => row.rawData?.__importFormat === CUSTOMER_BUDGET_FORMAT,
    );
    const financialTaxRates = hasCustomerBudgetRows
      ? await readFinancialTaxRates(this.taxSettingRepository, session.organizationId)
      : undefined;
    const identityCandidates: CustomerIdentity[] = hasCustomerBudgetRows
      ? await this.customerRepository.find({
          where: { organizationId: session.organizationId },
          order: { createdAt: 'ASC' },
        })
      : [];
    const identityIndex = new CustomerIdentityIndex(identityCandidates);

    let validRowsCount = 0;
    let errorRowsCount = 0;
    let warningRowsCount = 0;
    let requiredFieldErrorRows = 0;

    const mapping = session.template?.mappingConfig || {};
    const {
      codeKey,
      nameKey,
      customerKey,
      startDateKey,
      endDateKey,
      routeKey,
      customerNameKey,
      phoneKey,
      emailKey,
      dobKey,
    } = resolveStagingMappingKeys(mapping);
    const priorityKey = mapping.priorityColumn || 'Mức độ ưu tiên';

    for (const row of rows) {
      const errors: string[] = [];
      const data = row.rawData;

      const isCustomerBudget = data.__importFormat === CUSTOMER_BUDGET_FORMAT;
      const budgetData = isCustomerBudget
        ? (data as ImportedBudgetPayload)
        : undefined;

      // 1. Basic validation rules for Dossier import
      const rawCode = String(data[codeKey] || '');
      const rawName = String(data[nameKey] || '');
      const rawCustomerCode = String(
        data[customerKey] || (isCustomerBudget ? data['Mã khách hàng'] : '') || '',
      );
      const code = rawCode.trim();
      const name = rawName.trim();
      const customerCode = rawCustomerCode.trim();
      const startDate = String(data[startDateKey] || '').trim();
      const endDate = String(data[endDateKey] || '').trim();

      // Additional customer info fields if present in Excel
      const rawCustomerName = String(
        data[customerNameKey] !== undefined
          ? data[customerNameKey]
          : data['Tên khách hàng'] || '',
      );
      const customerName = rawCustomerName.trim();
      const phone = String(
        data[phoneKey] !== undefined
          ? data[phoneKey]
          : data['Số điện thoại'] || data['Số ĐT'] || '',
      ).trim();
      const email = String(
        data[emailKey] !== undefined ? data[emailKey] : data['Email'] || '',
      ).trim();
      const dob = String(
        data[dobKey] !== undefined
          ? data[dobKey]
          : data['Ngày sinh nhật'] || data['Ngày sinh'] || '',
      ).trim();
      if (!name) {
        errors.push(`${nameKey} không được để trống`);
      }
      if (!customerCode && !isCustomerBudget) {
        errors.push(`${customerKey} không được để trống`);
      }
      const requirements = evaluateImportRequirements({
        customerName,
        phone,
        email,
        marketType: readImportMarketType(data, mapping),
      });
      errors.push(...requirements.warnings.map((warning) => warning.message));
      if (requirements.warnings.length) requiredFieldErrorRows++;

      // Customer fields validation & canonical normalization via shared policy seam
      const preContactEvaluation = evaluateCustomerContact({
        customerName,
        phone,
        email,
        phoneLabel: phoneKey,
        emailLabel: emailKey,
      });
      for (const contactErr of preContactEvaluation.errors) {
        errors.push(contactErr.message);
      }
      const {
        hasEmailError: hasEmailSyntaxError,
        hasPhoneError: hasPhoneSyntaxError,
        normalizedPhone,
        normalizedEmail,
        resolvedPhone,
        resolvedEmail,
      } = preContactEvaluation;

      const normalizedDob = dob ? normalizeCalendarDate(dob) : undefined;
      if (dob) {
        const now = new Date();
        const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        if (!normalizedDob) {
          errors.push(`${dobKey} không đúng định dạng ngày hợp lệ`);
        } else if (normalizedDob > todayIso) {
          errors.push(`${dobKey} không thể lớn hơn ngày hiện tại`);
        }
      }

      // Check customer exist in organization (strictly read-only validation)
      let customer: Customer | null = null;
      let customerStatus: 'EXISTING' | 'NEW_TO_BE_CREATED' =
        'NEW_TO_BE_CREATED';
      if (customerCode) {
        customer = await this.customerRepository.findOne({
          where: { code: customerCode, organizationId: session.organizationId },
        });
        if (customer) {
          customerStatus = 'EXISTING';
          if (isCustomerBudget && matchCustomerCodeName(customer, customerName) === 'CONFLICT') {
            errors.push(
              `Mã khách hàng ${customerCode} đang thuộc “${customer.displayName}”, khác tên trong Excel “${customerName}”. Vui lòng kiểm tra lại mã hoặc tên khách hàng.`,
            );
          }
        } else {
          customerStatus = 'NEW_TO_BE_CREATED';
        }
      } else if (isCustomerBudget && (normalizedPhone || normalizedEmail)) {
        const matched = identityIndex.findReturningCustomer({
          name: customerName,
          phone: normalizedPhone,
          email: normalizedEmail,
        });
        if (matched && !matched.id.startsWith('import-')) {
          customer = matched as any;
          customerStatus = 'EXISTING';
        } else {
          customerStatus = 'NEW_TO_BE_CREATED';
        }
      }

      const effectiveCustomerName =
        customerName ||
        customer?.displayName ||
        (customerCode ? `Khách hàng ${customerCode}` : '');

      // Date parsing & logical order validation via ScheduleDateExtractor
      const stagingDates = extractDatesFromStagingRecord({
        rawStartDate: startDate,
        rawEndDate: endDate,
        tourDuration: data.tourDuration,
      });
      if (stagingDates.startDateInvalid) {
        errors.push(
          `${startDateKey} không đúng định dạng ngày hợp lệ (DD/MM/YYYY hoặc YYYY-MM-DD)`,
        );
      }
      if (stagingDates.endDateInvalid) {
        errors.push(
          `${endDateKey} không đúng định dạng ngày hợp lệ (DD/MM/YYYY hoặc YYYY-MM-DD)`,
        );
      }
      if (stagingDates.invalidRangeOrder) {
        errors.push(
          `${endDateKey} (${stagingDates.endDate}) không thể trước ${startDateKey} (${stagingDates.startDate})`,
        );
      }

      const normalizedStartDate = stagingDates.startDate;
      const normalizedEndDate = stagingDates.endDate;

      let supplierResolution: ImportedSupplierResolutionItem[] = [];
      let supplierLookupUnavailable = false;

      if (
        budgetData &&
        budgetData.__costLines &&
        Array.isArray(budgetData.__costLines)
      ) {
        const rawSupplierNames = Array.from(
          new Set(
            budgetData.__costLines
              .map((l) => String(l.supplierName || '').trim())
              .filter(Boolean),
          ),
        );

        if (rawSupplierNames.length > 0 && this.supplierRepository) {
          try {
            const existingSuppliers = await this.supplierRepository.find({
              where: { organizationId: session.organizationId },
            });
            const existingMap = new Map(
              existingSuppliers.map((s) => [s.name.trim().toLowerCase(), s.id]),
            );
            supplierResolution = rawSupplierNames.map((supplierName) => {
              const existingId = existingMap.get(supplierName.toLowerCase());
              return {
                name: supplierName,
                status: existingId ? 'EXISTING' : 'NEW_TO_BE_CREATED',
                ...(existingId ? { id: existingId } : {}),
              };
            });
          } catch (supErr: any) {
            supplierLookupUnavailable = true;
            this.logger.warn(
              `Lỗi đối soát nhà cung cấp khi kiểm duyệt import (session ${sessionId}, row ${row.rowNumber}): ${supErr?.message || supErr}`,
            );
            supplierResolution = rawSupplierNames.map((supplierName) => ({
              name: supplierName,
              status: 'NEW_TO_BE_CREATED',
            }));
          }
        } else if (rawSupplierNames.length > 0) {
          supplierResolution = rawSupplierNames.map((supplierName) => ({
            name: supplierName,
            status: 'NEW_TO_BE_CREATED',
          }));
        }
      }

      const baseWarnings: ImportStagingWarning[] = [...requirements.warnings];
      if (supplierLookupUnavailable) {
        baseWarnings.push({
          type: 'SUPPLIER_LOOKUP_UNAVAILABLE',
          message:
            'Không thể đối soát danh sách nhà cung cấp hiện có do lỗi truy vấn tạm thời. Hệ thống sẽ đối chiếu lại khi xác nhận import.',
        });
      }

      const reconciliationResolution = resolveReconciliationResolution(
        row.normalizedData as ImportedNormalizedDossierPayload | undefined,
        budgetData,
      );

      const resolvedCustomerCode =
        customer?.code ||
        (customerCode
          ? sanitizeSpreadsheetCellValue(rawCustomerCode)
          : undefined);

      const baseNormalizedData: ImportedNormalizedDossierPayload = {
        code: sanitizeSpreadsheetCellValue(rawCode),
        name: sanitizeSpreadsheetCellValue(rawName),
        customerId: customer?.id || undefined,
        customerStatus,
        customerCode: resolvedCustomerCode,
        customerResolution: {
          status: customerStatus,
          ...(customer?.id ? { id: customer.id } : {}),
          code: resolvedCustomerCode,
          name:
            (customer && isCustomerBudget && matchCustomerCodeName(customer, customerName) === 'PLACEHOLDER'
              ? sanitizeSpreadsheetCellValue(customerName)
              : customer?.displayName) ||
            (effectiveCustomerName
              ? sanitizeSpreadsheetCellValue(effectiveCustomerName)
              : undefined),
        },
        route: sanitizeSpreadsheetCellValue(String(data[routeKey] || '')),
        startDate: normalizedStartDate,
        endDate: normalizedEndDate,
        marketTypeName: requirements.marketType,
        marketTypeCode: requirements.marketTypeCode,
        warnings: baseWarnings,
        hasWarning: baseWarnings.length > 0,
        ...(isCustomerBudget && data.tourDuration
          ? {
              tourDuration: sanitizeSpreadsheetCellValue(data.tourDuration),
            }
          : {}),
        priority: (data[priorityKey] as PriorityLevel) || PriorityLevel.MEDIUM,
        ...(effectiveCustomerName
          ? {
              customerName: sanitizeSpreadsheetCellValue(
                customerName && !customer
                  ? rawCustomerName
                  : effectiveCustomerName,
              ),
            }
          : {}),
        ...(resolvedPhone
          ? {
              phone: hasPhoneSyntaxError
                ? sanitizeSpreadsheetCellValue(resolvedPhone)
                : resolvedPhone,
            }
          : {}),
        ...(resolvedEmail
          ? {
              email: hasEmailSyntaxError
                ? sanitizeSpreadsheetCellValue(resolvedEmail)
                : resolvedEmail,
            }
          : {}),
        ...(normalizedDob ? { dateOfBirth: normalizedDob } : {}),
        ...(!budgetData && (data.__businessLineName || data['Mảng'] || data['MẢNG'])
          ? {
              businessLineName: sanitizeSpreadsheetCellValue(data.__businessLineName || data['Mảng'] || data['MẢNG']),
              businessLineCode: String(data.__businessLineCode || ''),
            }
          : {}),
        ...(budgetData
          ? {
              importFormat: CUSTOMER_BUDGET_FORMAT,
              businessLineCode: budgetData.__selectedBusinessLineCode || businessLineCode(
                budgetData.__businessLineName ?? '',
                requirements.marketType ?? '',
              ),
              businessLineName: budgetData.__businessLineName
                ? sanitizeSpreadsheetCellValue(budgetData.__businessLineName)
                : undefined,
              revenueLines: (budgetData.__revenueLines || []).map((line) => ({
                ...line,
                description: line.description
                  ? sanitizeSpreadsheetCellValue(line.description)
                  : line.description,
              })),
              costLines: (budgetData.__costLines || []).map((line) => ({
                ...line,
                description: line.description
                  ? sanitizeSpreadsheetCellValue(line.description)
                  : line.description,
                ...(line.supplierName
                  ? {
                      supplierName: sanitizeSpreadsheetCellValue(
                        line.supplierName,
                      ),
                    }
                  : {}),
                ...(line.categoryName
                  ? {
                      categoryName: sanitizeSpreadsheetCellValue(
                        line.categoryName,
                      ),
                    }
                  : {}),
                ...(line.note
                  ? { note: sanitizeSpreadsheetCellValue(line.note) }
                  : {}),
              })),
              sourceSummary: budgetData.__sourceSummary,
              financialReconciliation: computeFinancialReconciliation(
                budgetData.__revenueLines || [],
                budgetData.__costLines || [],
                budgetData.__sourceSummary,
                financialTaxRates,
              ),
              reconciliationResolution,
              supplierResolution,
            }
          : {}),
      };

      if (errors.length > 0) {
        // Save errors while preserving parsed preview normalizedData
        errorRowsCount++;
        if (baseNormalizedData.hasWarning) {
          warningRowsCount++;
        }
        row.status = 'ERROR';
        row.normalizedData = baseNormalizedData;

        const errorEntities = errors.map((msg) =>
          this.errorRepository.create({
            sessionId,
            rowNumber: row.rowNumber,
            errorCode: 'VALIDATION_FAILED',
            errorMessage: msg,
          }),
        );
        await this.errorRepository.save(errorEntities);
      } else {
        // Evaluate contact conflicts against existing customers & prior rows BEFORE inserting this row
        const contactPolicyEval = evaluateCustomerContact({
          customerName: effectiveCustomerName,
          phone: resolvedPhone || customer?.phone || '',
          email: resolvedEmail || customer?.email || '',
          phoneLabel: phoneKey,
          emailLabel: emailKey,
          identityIndex: customerCode ? undefined : identityIndex,
        });

        if (
          isCustomerBudget &&
          (resolvedPhone || resolvedEmail) &&
          !identityIndex.hasExactIdentity(resolvedPhone, resolvedEmail)
        ) {
          identityIndex.addCandidate({
            id: `import-${row.id}`,
            displayName: effectiveCustomerName || customerName,
            phone: resolvedPhone,
            email: resolvedEmail,
          });
        }

        // Save normalized data structure for Dossier & Customer migration (with formula sanitization)
        validRowsCount++;
        row.status = 'VALID';

        // Check duplicate with active dossiers (deletedAt IS NULL)
        let duplicateWarning: Extract<
          ImportStagingWarning,
          { type: 'DUPLICATE_ACTIVE_DOSSIER' }
        > | null = null;
        let duplicateCheckUnavailable = false;

        if (this.dossierRepository) {
          try {
            let matchingDossier: Dossier | null = null;

            // Layer 1: Check match by dossier code
            if (code) {
              matchingDossier = await this.dossierRepository.findOne({
                where: {
                  organizationId: session.organizationId,
                  code,
                },
              });
            }

            // Layer 2: Check matching customer + startDate + route
            const normalizedRoute = String(data[routeKey] || '').trim();
            if (
              !matchingDossier &&
              (customer?.id || effectiveCustomerName) &&
              normalizedStartDate &&
              normalizedRoute
            ) {
              const query = this.dossierRepository
                .createQueryBuilder('dossier')
                .where('dossier.organizationId = :organizationId', {
                  organizationId: session.organizationId,
                })
                .andWhere('dossier.startDate = :startDate', {
                  startDate: normalizedStartDate,
                })
                .andWhere('dossier.route ILIKE :route', {
                  route: `%${normalizedRoute}%`,
                });

              if (customer?.id) {
                query.andWhere('dossier.customerId = :customerId', {
                  customerId: customer.id,
                });
              } else if (effectiveCustomerName) {
                query
                  .leftJoin('dossier.customer', 'customer')
                  .andWhere('customer.displayName ILIKE :custName', {
                    custName: `%${effectiveCustomerName}%`,
                  });
              }

              matchingDossier = await query.getOne();
            }

            if (matchingDossier) {
              const matchingCode =
                matchingDossier.displayCode || matchingDossier.code;
              duplicateWarning = {
                type: 'DUPLICATE_ACTIVE_DOSSIER',
                existingDossierId: matchingDossier.id,
                existingDossierCode: matchingCode,
                message: `Hồ sơ có nguy cơ trùng lặp với hồ sơ đang hoạt động [Mã: ${matchingCode} - ${matchingDossier.name}].`,
              };
            }
          } catch (err: any) {
            duplicateCheckUnavailable = true;
            this.logger.warn(
              `Lỗi đối soát trùng lặp hồ sơ import (session ${sessionId}, row ${row.rowNumber}): ${err?.message || err}`,
            );
          }
        }

        const rowWarnings: ImportStagingWarning[] = [
          ...baseWarnings,
          ...(isCustomerBudget ? contactPolicyEval.warnings : []),
        ];
        if (duplicateWarning) {
          rowWarnings.push(duplicateWarning);
        }
        if (duplicateCheckUnavailable) {
          rowWarnings.push({
            type: 'DUPLICATE_CHECK_UNAVAILABLE',
            message:
              'Không thể kiểm tra trùng lặp với hồ sơ đang hoạt động do lỗi truy vấn tạm thời. Vui lòng kiểm tra thủ công trước khi xác nhận.',
          });
        }
        if (!normalizedStartDate) {
          rowWarnings.push({
            type: 'MISSING_SCHEDULE_DATE',
            message:
              'Hồ sơ chưa có ngày khởi hành (Ngày bắt đầu). Bạn vẫn có thể xác nhận import và bổ sung ngày đi sau.',
          });
        }
        if (rowWarnings.length > 0) {
          warningRowsCount++;
        }

        row.normalizedData = {
          ...baseNormalizedData,
          warnings: rowWarnings,
          hasWarning: rowWarnings.length > 0,
        };
      }

      await this.rowRepository.save(row);
    }

    // Update session status and counts
    await this.sessionRepository.update(sessionId, {
      status: ImportSessionStatus.READY_FOR_REVIEW,
      processedRows: rows.length,
      validRows: validRowsCount,
      errorRows: errorRowsCount,
      summary: {
        ...(session.summary || {}),
        warningRows: warningRowsCount,
        requiredFieldErrorRows,
      } as any,
    });
  }
}
