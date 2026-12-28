import { BadRequestException } from '@nestjs/common';
import { CUSTOMER_BUDGET_FORMAT } from './customer-budget.parser';
import {
  CustomerIdentityMatcher,
  evaluateCustomerContact,
} from './customer-contact-policy';
import {
  extractDatesFromStagingRecord,
  normalizeCalendarDate,
} from './schedule-date-extractor';
import { sanitizeSpreadsheetCellValue } from '../../common/utils/spreadsheet-sanitizer.util';
import { evaluateImportRequirements, readImportMarketType } from './import-required-fields';

export interface StagingMappingKeys {
  codeKey: string;
  nameKey: string;
  customerKey: string;
  startDateKey: string;
  endDateKey: string;
  routeKey: string;
  customerNameKey: string;
  phoneKey: string;
  emailKey: string;
  dobKey: string;
}

export function resolveStagingMappingKeys(
  mappingConfig?: Record<string, any> | null,
): StagingMappingKeys {
  const mapping = mappingConfig || {};
  return {
    codeKey: mapping.codeColumn || 'Mã hồ sơ',
    nameKey: mapping.nameColumn || 'Tên hồ sơ',
    customerKey: mapping.customerColumn || 'Mã khách hàng',
    startDateKey: mapping.startDateColumn || 'Ngày bắt đầu',
    endDateKey: mapping.endDateColumn || 'Ngày kết thúc',
    routeKey: mapping.routeColumn || 'Tuyến đường',
    customerNameKey: mapping.customerNameColumn || 'Tên khách hàng',
    phoneKey: mapping.phoneColumn || 'Số điện thoại',
    emailKey: mapping.emailColumn || 'Email',
    dobKey:
      mapping.dobColumn || mapping.birthDateColumn || 'Ngày sinh nhật',
  };
}

function readRawField(
  raw: Record<string, any>,
  primaryKey: string,
  ...fallbackKeys: string[]
): unknown {
  if (raw[primaryKey] !== undefined) return raw[primaryKey];
  for (const key of fallbackKeys) {
    if (raw[key] !== undefined) return raw[key];
  }
  return undefined;
}

export interface SyncStagingRowResult {
  rawData: Record<string, any>;
  normalizedData: Record<string, any> | null;
  status: 'PENDING' | 'VALID' | 'ERROR';
  errors: string[];
}

/**
 * Synchronously normalizes and validates a single staged import row during
 * interactive edit using optional template `mappingConfig` and `ScheduleDateExtractor`.
 */
export function normalizeAndValidateStagingRowSync(params: {
  incomingRawData?: Record<string, any> | null;
  existingNormalizedData?: Record<string, any> | null;
  mappingConfig?: Record<string, any> | null;
  identityIndex?: CustomerIdentityMatcher | null;
}): SyncStagingRowResult {
  const keys = resolveStagingMappingKeys(params.mappingConfig);
  const incomingRawData: Record<string, any> = {
    ...(params.incomingRawData || {}),
  };
  const existingNormalized =
    params.existingNormalizedData &&
    typeof params.existingNormalizedData === 'object'
      ? params.existingNormalizedData
      : null;

  const rawStartDate = readRawField(
    incomingRawData,
    keys.startDateKey,
    'Ngày bắt đầu',
    'startDate',
  );
  const rawEndDate = readRawField(
    incomingRawData,
    keys.endDateKey,
    'Ngày kết thúc',
    'endDate',
  );
  const rawDob = readRawField(
    incomingRawData,
    keys.dobKey,
    'Ngày sinh nhật',
    'Ngày sinh',
    'dateOfBirth',
  );
  const tourDuration =
    readRawField(
      incomingRawData,
      'Thời lượng',
      'Thời gian',
      '__tourDuration',
      'tourDuration',
    ) ?? existingNormalized?.tourDuration;

  const stagingDates = extractDatesFromStagingRecord({
    rawStartDate,
    rawEndDate,
    tourDuration,
  });

  if (stagingDates.startDateInvalid) {
    throw new BadRequestException(
      `${keys.startDateKey} không đúng định dạng ngày hợp lệ (DD/MM/YYYY hoặc YYYY-MM-DD)`,
    );
  }
  if (stagingDates.endDateInvalid) {
    throw new BadRequestException(
      `${keys.endDateKey} không đúng định dạng ngày hợp lệ (DD/MM/YYYY hoặc YYYY-MM-DD)`,
    );
  }
  if (stagingDates.invalidRangeOrder) {
    throw new BadRequestException(
      `${keys.endDateKey} (${stagingDates.endDate}) không thể trước ${keys.startDateKey} (${stagingDates.startDate})`,
    );
  }

  const dobProvided = rawDob !== undefined && String(rawDob).trim() !== '';
  const normalizedDob = dobProvided ? normalizeCalendarDate(rawDob) : undefined;
  if (dobProvided && !normalizedDob) {
    throw new BadRequestException(
      `${keys.dobKey} không đúng định dạng ngày hợp lệ (DD/MM/YYYY hoặc YYYY-MM-DD)`,
    );
  }

  if (stagingDates.startDate) {
    if (
      keys.startDateKey in incomingRawData ||
      'Ngày bắt đầu' in incomingRawData ||
      'startDate' in incomingRawData
    ) {
      incomingRawData[keys.startDateKey] = stagingDates.startDate;
    }
    if ('Ngày bắt đầu' in incomingRawData) {
      incomingRawData['Ngày bắt đầu'] = stagingDates.startDate;
    }
    if ('startDate' in incomingRawData) {
      incomingRawData.startDate = stagingDates.startDate;
    }
  }
  if (stagingDates.endDate) {
    if (
      keys.endDateKey in incomingRawData ||
      'Ngày kết thúc' in incomingRawData ||
      'endDate' in incomingRawData
    ) {
      incomingRawData[keys.endDateKey] = stagingDates.endDate;
    }
    if ('Ngày kết thúc' in incomingRawData) {
      incomingRawData['Ngày kết thúc'] = stagingDates.endDate;
    }
    if ('endDate' in incomingRawData) {
      incomingRawData.endDate = stagingDates.endDate;
    }
  }
  if (normalizedDob) {
    if (
      keys.dobKey in incomingRawData ||
      'Ngày sinh nhật' in incomingRawData ||
      'Ngày sinh' in incomingRawData ||
      'dateOfBirth' in incomingRawData
    ) {
      incomingRawData[keys.dobKey] = normalizedDob;
    }
    if ('Ngày sinh nhật' in incomingRawData) {
      incomingRawData['Ngày sinh nhật'] = normalizedDob;
    }
    if ('Ngày sinh' in incomingRawData) {
      incomingRawData['Ngày sinh'] = normalizedDob;
    }
    if ('dateOfBirth' in incomingRawData) {
      incomingRawData.dateOfBirth = normalizedDob;
    }
  }

  const isCustomerBudget =
    incomingRawData.__importFormat === CUSTOMER_BUDGET_FORMAT ||
    existingNormalized?.importFormat === CUSTOMER_BUDGET_FORMAT;

  const hasStructuredFields = Boolean(
    existingNormalized ||
      isCustomerBudget ||
      keys.nameKey in incomingRawData ||
      'Tên hồ sơ' in incomingRawData ||
      keys.startDateKey in incomingRawData ||
      'Ngày bắt đầu' in incomingRawData ||
      'startDate' in incomingRawData ||
      keys.endDateKey in incomingRawData ||
      'Ngày kết thúc' in incomingRawData ||
      'endDate' in incomingRawData,
  );

  if (!hasStructuredFields) {
    return {
      rawData: incomingRawData,
      normalizedData: existingNormalized,
      status: 'PENDING',
      errors: [],
    };
  }

  const currentNormalized: Record<string, any> = {
    ...(existingNormalized || {}),
  };

  const nameRaw = readRawField(incomingRawData, keys.nameKey, 'Tên hồ sơ', 'name');
  const nextName = sanitizeSpreadsheetCellValue(
    nameRaw ?? currentNormalized.name ?? '',
  );

  const customerNameRaw = readRawField(
    incomingRawData,
    keys.customerNameKey,
    'Tên khách hàng',
    'customerName',
  );
  const nextCustomerName = sanitizeSpreadsheetCellValue(
    customerNameRaw ?? currentNormalized.customerName ?? '',
  );

  const customerCodeRaw = readRawField(
    incomingRawData,
    keys.customerKey,
    'Mã khách hàng',
    'customerCode',
  );
  const nextCustomerCode = sanitizeSpreadsheetCellValue(
    customerCodeRaw ?? currentNormalized.customerCode ?? '',
  );

  const codeRaw = readRawField(incomingRawData, keys.codeKey, 'Mã hồ sơ', 'code');
  const nextCode = sanitizeSpreadsheetCellValue(
    codeRaw ?? currentNormalized.code ?? '',
  );

  const phoneRaw = readRawField(
    incomingRawData,
    keys.phoneKey,
    'Số điện thoại',
    'Số ĐT',
    'phone',
  );
  const nextPhone = String(phoneRaw ?? currentNormalized.phone ?? '').trim();

  const emailRaw = readRawField(incomingRawData, keys.emailKey, 'Email', 'email');
  const nextEmail = String(emailRaw ?? currentNormalized.email ?? '').trim();
  const requirements = evaluateImportRequirements({
    customerName: nextCustomerName,
    phone: nextPhone,
    email: nextEmail,
    marketType: readImportMarketType(incomingRawData, params.mappingConfig),
  });

  const routeRaw = readRawField(
    incomingRawData,
    keys.routeKey,
    'Tuyến đường',
    'route',
  );
  const nextRoute = sanitizeSpreadsheetCellValue(
    routeRaw ?? currentNormalized.route ?? '',
  );

  const syncErrors: string[] = [];
  if (!nextName) {
    syncErrors.push(`${keys.nameKey} không được để trống`);
  }
  syncErrors.push(...requirements.warnings.map((warning) => warning.message));
  if (
    !isCustomerBudget &&
    keys.customerKey in incomingRawData &&
    !nextCustomerCode
  ) {
    syncErrors.push(`${keys.customerKey} không được để trống`);
  }

  const contactEvaluation = evaluateCustomerContact({
    customerName: nextCustomerName,
    phone: nextPhone,
    email: nextEmail,
    phoneLabel: keys.phoneKey,
    emailLabel: keys.emailKey,
    identityIndex: isCustomerBudget && !nextCustomerCode ? params.identityIndex : undefined,
  });
  for (const err of contactEvaluation.errors) {
    syncErrors.push(err.message);
  }

  const { resolvedPhone, resolvedEmail } = contactEvaluation;

  const existingWarnings = Array.isArray(currentNormalized.warnings)
    ? currentNormalized.warnings.filter(
        (w: any) =>
          w?.type !== 'MISSING_SCHEDULE_DATE' &&
          w?.type !== 'MISSING_CUSTOMER_CONTACT' &&
          w?.type !== 'MISSING_REQUIRED_CUSTOMER_FIELDS' &&
          w?.type !== 'INVALID_MARKET_TYPE' &&
          w?.type !== 'CUSTOMER_IDENTITY_CONFLICT',
      )
    : [];
  existingWarnings.push(...requirements.warnings);

  if (!stagingDates.startDate) {
    existingWarnings.push({
      type: 'MISSING_SCHEDULE_DATE',
      message:
        'Hồ sơ chưa có ngày khởi hành (Ngày bắt đầu). Bạn vẫn có thể xác nhận import và bổ sung ngày đi sau.',
    });
  }

  if (syncErrors.length === 0 && isCustomerBudget) {
    for (const warning of contactEvaluation.warnings) {
      existingWarnings.push(warning);
    }
  }

  const budgetIdentityChanged =
    isCustomerBudget &&
    existingNormalized !== null &&
    (nextCustomerCode !== String(currentNormalized.customerCode ?? '').trim() ||
      nextCustomerName !== String(currentNormalized.customerName ?? '').trim() ||
      resolvedPhone !== String(currentNormalized.phone ?? '').trim() ||
      resolvedEmail !== String(currentNormalized.email ?? '').trim());

  const resolvedCustomerPatch =
    syncErrors.length === 0 &&
    isCustomerBudget &&
    params.identityIndex &&
    contactEvaluation.customerResolution
      ? {
          customerId: contactEvaluation.customerResolution.id,
          customerStatus: contactEvaluation.customerResolution.status,
          customerResolution: {
            status: contactEvaluation.customerResolution.status,
            ...(contactEvaluation.customerResolution.id
              ? { id: contactEvaluation.customerResolution.id }
              : {}),
            name:
              contactEvaluation.customerResolution.name ||
              nextCustomerName ||
              undefined,
          },
        }
      : budgetIdentityChanged
        ? {
            customerId: undefined,
            customerStatus: 'NEW_TO_BE_CREATED',
            customerResolution: {
              status: 'NEW_TO_BE_CREATED',
              name: nextCustomerName || undefined,
            },
          }
        : {};

  const safePhone = contactEvaluation.hasPhoneError
    ? sanitizeSpreadsheetCellValue(
        phoneRaw ?? currentNormalized.phone ?? resolvedPhone,
      )
    : resolvedPhone;
  const safeEmail = contactEvaluation.hasEmailError
    ? sanitizeSpreadsheetCellValue(
        emailRaw ?? currentNormalized.email ?? resolvedEmail,
      )
    : resolvedEmail;

  const normalizedData: Record<string, any> = {
    ...currentNormalized,
    ...(nextCode ? { code: nextCode } : {}),
    name: nextName,
    customerCode: nextCustomerCode || undefined,
    customerName: nextCustomerName,
    phone: safePhone,
    email: safeEmail,
    businessLineName: incomingRawData.__businessLineName !== undefined
      ? sanitizeSpreadsheetCellValue(incomingRawData.__businessLineName) || undefined
      : currentNormalized.businessLineName,
    businessLineCode: incomingRawData.__businessLineCode !== undefined
      ? String(incomingRawData.__businessLineCode || '') || undefined
      : currentNormalized.businessLineCode,
    marketTypeName: requirements.marketType,
    marketTypeCode: requirements.marketTypeCode,
    route: nextRoute,
    startDate: stagingDates.startDate,
    endDate: stagingDates.endDate,
    ...(rawDob !== undefined ? { dateOfBirth: normalizedDob } : {}),
    ...resolvedCustomerPatch,
    warnings: existingWarnings,
    hasWarning: existingWarnings.length > 0,
  };

  return {
    rawData: incomingRawData,
    normalizedData,
    status: syncErrors.length > 0 ? 'ERROR' : 'VALID',
    errors: syncErrors,
  };
}
