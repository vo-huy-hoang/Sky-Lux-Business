import { create } from 'zustand';
import { DEFAULT_FINANCIAL_TAX_RATES, type FinancialTaxRates } from '@/lib/financial-tax-settings';
import { useAuthStore } from '@/lib/stores/auth-store';

interface FinancialTaxState {
  organizationId?: string;
  rates: FinancialTaxRates;
  setRates: (organizationId: string, rates: FinancialTaxRates) => void;
}

export const useFinancialTaxStore = create<FinancialTaxState>((set) => ({
  rates: { ...DEFAULT_FINANCIAL_TAX_RATES },
  setRates: (organizationId, rates) => set({ organizationId, rates }),
}));

export function useFinancialTaxRates(): FinancialTaxRates {
  const organizationId = useAuthStore((state) => state.user?.organizationId);
  return useFinancialTaxStore((state) =>
    state.organizationId === organizationId ? state.rates : DEFAULT_FINANCIAL_TAX_RATES,
  );
}
