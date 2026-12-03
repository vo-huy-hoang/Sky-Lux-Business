import { NotFoundException } from '@nestjs/common';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ImportSession } from './entities/import-session.entity';
import { ImportAccessPolicyService } from './import-access-policy.service';

describe('ImportAccessPolicyService', () => {
  let policy: ImportAccessPolicyService;

  const orgA = 'org-a-uuid';
  const orgB = 'org-b-uuid';

  const makeUser = (
    overrides: Partial<CurrentUserPayload>,
  ): CurrentUserPayload => ({
    id: 'user-default',
    organizationId: orgA,
    employeeCode: 'EMP-01',
    fullName: 'Test User',
    email: 'user@skylux.vn',
    roles: [],
    permissions: [],
    ...overrides,
  });

  const makeSession = (overrides: Partial<ImportSession> = {}): ImportSession =>
    ({
      id: 'session-1',
      organizationId: orgA,
      uploadedBy: 'sales-a-uuid',
      fileName: 'budget.xlsx',
      fileUrl: 'imports/org-a-uuid/budget.xlsx',
      fileSize: 1024,
      totalRows: 1,
      processedRows: 1,
      validRows: 1,
      errorRows: 0,
      ...overrides,
    }) as ImportSession;

  beforeEach(() => {
    policy = new ImportAccessPolicyService();
  });

  describe('resolveVisibilityScope', () => {
    it.each(['SUPER_ADMIN', 'CEO_ADMIN', 'DIRECTOR', 'ADMIN', 'OPERATOR'])(
      'grants ALL scope within organization for role %s',
      (role) => {
        const user = makeUser({ roles: [role] });
        expect(policy.resolveVisibilityScope(user)).toBe('ALL');
        expect(policy.hasViewAllSessions(user)).toBe(true);
      },
    );

    it.each([
      '*',
      'import.view.all',
      'import.manage.all',
      'dossier.view.all',
      'dossier.manage.all',
    ])('grants ALL scope within organization for permission %s', (perm) => {
      const user = makeUser({ roles: ['SALES'], permissions: [perm] });
      expect(policy.resolveVisibilityScope(user)).toBe('ALL');
      expect(policy.hasViewAllSessions(user)).toBe(true);
    });

    it('restricts SALES without global permissions to OWN scope', () => {
      const salesUser = makeUser({
        id: 'sales-a-uuid',
        roles: ['SALES'],
        permissions: ['import.manage', 'dossier.view.own'],
      });
      expect(policy.resolveVisibilityScope(salesUser)).toBe('OWN');
      expect(policy.hasViewAllSessions(salesUser)).toBe(false);
    });
  });

  describe('assertCanAccessSession', () => {
    it('throws NotFoundException when session does not exist', () => {
      const ceo = makeUser({ id: 'ceo-1', roles: ['CEO_ADMIN'] });
      expect(() =>
        policy.assertCanAccessSession(ceo, null, 'missing-id'),
      ).toThrow(NotFoundException);
    });

    it('throws NotFoundException when session belongs to another organization even for ALL roles', () => {
      const ceoOrgA = makeUser({
        id: 'ceo-1',
        organizationId: orgA,
        roles: ['CEO_ADMIN'],
      });
      const foreignSession = makeSession({
        organizationId: orgB,
        uploadedBy: 'ceo-1',
      });

      expect(() =>
        policy.assertCanAccessSession(ceoOrgA, foreignSession),
      ).toThrow(NotFoundException);
    });

    it('allows SALES_A to access their own uploaded session', () => {
      const salesA = makeUser({
        id: 'sales-a-uuid',
        roles: ['SALES'],
        permissions: ['import.manage'],
      });
      const session = makeSession({ uploadedBy: 'sales-a-uuid' });

      expect(policy.assertCanAccessSession(salesA, session)).toBe(session);
    });

    it('throws NotFoundException (anti-IDOR) when SALES_B accesses SALES_A session', () => {
      const salesB = makeUser({
        id: 'sales-b-uuid',
        roles: ['SALES'],
        permissions: ['import.manage'],
      });
      const sessionOfSalesA = makeSession({ uploadedBy: 'sales-a-uuid' });

      expect(() =>
        policy.assertCanAccessSession(salesB, sessionOfSalesA),
      ).toThrow(NotFoundException);
    });

    it('throws NotFoundException when SALES accesses a session with missing uploadedBy', () => {
      const salesA = makeUser({
        id: 'sales-a-uuid',
        roles: ['SALES'],
        permissions: ['import.manage'],
      });
      const orphanSession = makeSession({ uploadedBy: undefined });

      expect(() =>
        policy.assertCanAccessSession(salesA, orphanSession),
      ).toThrow(NotFoundException);
    });

    it('allows OPERATOR and CEO_ADMIN to access SALES_A session within the same organization', () => {
      const operator = makeUser({ id: 'op-1', roles: ['OPERATOR'] });
      const ceo = makeUser({ id: 'ceo-1', roles: ['CEO_ADMIN'] });
      const sessionOfSalesA = makeSession({ uploadedBy: 'sales-a-uuid' });

      expect(policy.assertCanAccessSession(operator, sessionOfSalesA)).toBe(
        sessionOfSalesA,
      );
      expect(policy.assertCanAccessSession(ceo, sessionOfSalesA)).toBe(
        sessionOfSalesA,
      );
    });
  });
});
