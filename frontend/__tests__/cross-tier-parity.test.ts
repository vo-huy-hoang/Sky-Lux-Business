/* eslint-disable @typescript-eslint/no-require-imports */
import * as frontendEstimate from '@/lib/estimate-valuation';
import * as frontendKpiPeriod from '@/lib/kpi-period';
import * as frontendContact from '@/lib/customer-contact-validation';
import { UPLOAD_POLICY_CONFIG as frontendUploadPolicies } from '@/lib/upload-policy';

const backendEstimate = require('../../backend/src/common/utils/estimate-valuation.util');
const backendPeriodRange = require('../../backend/src/common/utils/period-range.util');
const backendContact = require('../../backend/src/modules/imports/customer-contact-policy');
const backendUploadConstants = require('../../backend/src/shared/storage/upload-policy.constants');

describe('Cross-tier parity between backend and frontend modules', () => {
  describe('Estimate VAT 1.08 valuation parity', () => {
    it('shares exact EXCEL_VAT_DIVISOR and parseVatRate normalization', () => {
      expect(frontendEstimate.EXCEL_VAT_DIVISOR).toBe(
        backendEstimate.EXCEL_VAT_DIVISOR,
      );

      const vatSamples = [0.08, 0.1, '0.08', 1, '1%', 8, 10, '10%', '8,5%', 0, -5, null, undefined, ''];
      for (const sample of vatSamples) {
        expect(frontendEstimate.parseVatRate(sample)).toBe(
          backendEstimate.parseVatRate(sample),
        );
      }

      const lineSamples = [
        { quantity: 10, multiplier: 2, unitPrice: 5_400_000, vatRate: 0.08 },
        { quantity: '4', multiplier: '1.5', unitPrice: '270000', vatRate: 0 },
        { quantity: 0, multiplier: 2, unitPrice: 1_000_000, vatRate: 8 },
      ];
      for (const line of lineSamples) {
        const feGross = frontendEstimate.calculateWorkbookGrossAmount(line);
        const beGross = backendEstimate.calculateWorkbookGrossAmount(line);
        expect(feGross).toBe(beGross);
        for (const isTaxable of [true, false]) {
          expect(frontendEstimate.calculateValuedNetAmount(line, isTaxable)).toBe(
            backendEstimate.calculateValuedNetAmount(line, isTaxable),
          );
        }
      }
    });

    it('computes identical valuation and reconciliation outputs across complex lines', () => {
      const revenueLines = [
        { quantity: 10, multiplier: 2, unitPrice: 5_400_000, vatRate: 0.08 },
        { quantity: '4', multiplier: '1.5', unitPrice: '270000', vatRate: '8%' },
        { quantity: 0, multiplier: 2, unitPrice: 1_000_000, vatRate: 8 },
      ];
      const costLines = [
        { quantity: 10, multiplier: 2, unitPrice: 4_320_000, vatRate: 8 },
        { quantity: 2, multiplier: 1, unitPrice: 1_000_000, vatRate: 0 },
      ];

      expect(frontendEstimate.valuateEstimate(revenueLines, costLines)).toEqual(
        backendEstimate.valuateEstimate(revenueLines, costLines),
      );

      const summaries = [
        { totalRevenue: 109_620_000, totalCost: 88_400_000, totalProfit: 20_500_000 },
        { totalRevenue: 109_620_500, totalCost: 88_400_000, totalProfit: 21_220_500 },
        { totalRevenue: 50_000_000, totalCost: 40_000_000, totalProfit: 10_000_000 },
      ];

      for (const summary of summaries) {
        const { warnings: _feWarnings, ...feReconciledCore } =
          frontendEstimate.reconcileEstimateValuation(
            revenueLines,
            costLines,
            summary,
          );
        expect(Array.isArray(_feWarnings)).toBe(true);
        expect(feReconciledCore).toEqual(
          backendEstimate.reconcileEstimateValuation(
            revenueLines,
            costLines,
            summary,
          ),
        );
      }
    });
  });

  describe('KPI period boundary parity', () => {
    it('resolves identical periodStart and periodEnd across MONTHLY, QUARTERLY, and YEARLY', () => {
      const periodTypes = ['MONTHLY', 'QUARTERLY', 'YEARLY'] as const;
      const dates = [
        '2026-02-15',
        '2024-02-10',
        '2026-07-01',
        '2026-12-31T20:00:00Z',
        '2026-01-31T23:30:00+07:00',
        new Date('2026-04-01T00:00:00+07:00'),
        '2026-02-31',
      ];

      for (const periodType of periodTypes) {
        for (const refDate of dates) {
          const fe = frontendKpiPeriod.resolveKpiPeriodBounds(periodType, refDate);
          const be = backendPeriodRange.resolvePeriodRange(
            periodType,
            refDate,
            frontendKpiPeriod.KPI_BUSINESS_TIMEZONE,
          );
          expect(fe).toEqual({
            periodStart: be.periodStart,
            periodEnd: be.periodEnd,
          });
        }
      }
    });
  });

  describe('Customer phone and email validation parity', () => {
    it('normalizes and validates non-empty phones and emails identically', () => {
      const phoneSamples = [
        '0901234567',
        '901234567',
        '+84 912 345 678',
        '840912345678',
        '024 3942 1234',
        '(+84) 98-765-4321',
        '145,800,000',
        '350.500.000',
        '200000000',
        '350000000',
        '12345',
        'abc1234567',
        '+1 (415) 555-2671',
      ];

      for (const phone of phoneSamples) {
        expect(frontendContact.normalizeImportPhoneInput(phone)).toBe(
          backendContact.normalizeCustomerPhone(phone),
        );
        expect(frontendContact.isValidImportPhoneInput(phone)).toBe(
          backendContact.isValidCustomerPhone(phone),
        );
      }

      const emailSamples = [
        'Customer@SkyLux.VN ',
        'sales.team+vip@company.com',
        'invalid-email',
        'missing@domain',
      ];

      for (const email of emailSamples) {
        expect(frontendContact.normalizeImportEmailInput(email)).toBe(
          backendContact.normalizeCustomerEmail(email),
        );
        expect(frontendContact.isValidImportEmailInput(email)).toBe(
          backendContact.isValidCustomerEmail(email),
        );
      }

      // Empty inputs are explicitly optional in UI forms (true) vs non-empty required on backend check (false)
      expect(frontendContact.isValidImportPhoneInput('')).toBe(true);
      expect(backendContact.isValidCustomerPhone('')).toBe(false);
      expect(frontendContact.isValidImportEmailInput('')).toBe(true);
      expect(backendContact.isValidCustomerEmail('')).toBe(false);
    });
  });

  describe('Upload policy cap and extension parity', () => {
    it('matches maxFileSizeBytes, allowed extensions, and attachment cumulative limits', () => {
      const policyKeys = ['import', 'chat', 'document', 'attachment'] as const;

      for (const key of policyKeys) {
        const fePolicy = frontendUploadPolicies[key];
        const bePolicy = backendUploadConstants.UPLOAD_POLICY_CONFIG[key];
        expect(fePolicy.maxFileSizeBytes).toBe(bePolicy.maxFileSizeBytes);
        expect([...fePolicy.extensions].sort()).toEqual(
          [...bePolicy.allowedExtensions].sort(),
        );
      }

      expect(frontendUploadPolicies.attachment.maxFiles).toBe(
        backendUploadConstants.ATTACHMENT_UPLOAD_LIMITS.maxFiles,
      );
      expect(frontendUploadPolicies.attachment.maxTotalBytes).toBe(
        backendUploadConstants.ATTACHMENT_UPLOAD_LIMITS.maxTotalBytes,
      );
    });
  });
});
