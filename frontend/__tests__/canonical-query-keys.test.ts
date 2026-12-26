import { queryKeys } from '../lib/query-keys';

describe('Phase 26: Canonical Query Keys Synchronization & Ad-hoc Cache Elimination', () => {
  it('verifies queryKeys factory does not expose chat keys anymore', () => {
    expect((queryKeys as Record<string, unknown>).chat).toBeUndefined();
  });

  describe('Cross-Module Ad-hoc Cache Elimination', () => {
    it('should provide canonical key for dossier detail', () => {
      const dossierId = 'dossier-789';
      const key = queryKeys.dossiers.detail(dossierId);
      expect(key).toEqual(['dossiers', 'detail', dossierId]);
    });

    it('should provide canonical keys for customer detail and list', () => {
      const customerId = 'cust-101';
      expect(queryKeys.customers.detail(customerId)).toEqual(['customers', 'detail', customerId]);
      expect(queryKeys.customers.all).toEqual(['customers']);
    });

    it('should provide canonical keys for supplier detail and all suppliers', () => {
      const supplierId = 'supp-202';
      expect(queryKeys.suppliers.detail(supplierId)).toEqual(['suppliers', 'detail', supplierId]);
      expect(queryKeys.suppliers.all).toEqual(['suppliers']);
    });

    it('should provide canonical key for current user auth/me', () => {
      expect(queryKeys.users.me()).toEqual(['users', 'me']);
    });
  });
});
