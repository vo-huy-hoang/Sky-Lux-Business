import { Repository } from 'typeorm';
import {
  FINANCIAL_TAX_SETTING_KEY,
  resolveFinancialTaxRates,
  type FinancialTaxRates,
} from '../../common/utils/financial-tax-settings.util';
import { OrganizationSetting } from '../organizations/entities/organization-setting.entity';

export async function readFinancialTaxRates(
  repository: Repository<OrganizationSetting> | undefined,
  organizationId: string,
): Promise<FinancialTaxRates> {
  const setting = repository
    ? await repository.findOne({ where: { organizationId, key: FINANCIAL_TAX_SETTING_KEY } })
    : null;
  return resolveFinancialTaxRates(setting?.value);
}
