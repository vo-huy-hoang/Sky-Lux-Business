import { NotFoundException } from '@nestjs/common';
import { CustomerAccessPolicyService } from './customer-access-policy.service';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import type { Customer } from './entities/customer.entity';

describe('CustomerAccessPolicyService', () => {
  let policy: CustomerAccessPolicyService;

  const makeUser = (
    overrides: Partial<CurrentUserPayload> = {},
  ): CurrentUserPayload =>
    ({
      id: 'user-sales-a',
      organizationId: 'org-1',
      employeeCode: 'NV001',
      fullName: 'Sales A',
      email: 'salesa@skylux.vn',
      roles: ['SALES'],
      permissions: ['customer.manage'],
      ...overrides,
    }) as CurrentUserPayload;

  beforeEach(() => {
    policy = new CustomerAccessPolicyService();
  });

  describe('resolveVisibilityScope / hasViewAllCustomers', () => {
    it.each([
      ['CEO_ADMIN', { roles: ['CEO_ADMIN'], permissions: ['customer.manage'] }],
      ['SUPER_ADMIN', { roles: ['SUPER_ADMIN'], permissions: [] }],
      ['DIRECTOR', { roles: ['DIRECTOR'], permissions: [] }],
      ['ADMIN', { roles: ['ADMIN'], permissions: [] }],
      ['OPERATOR', { roles: ['OPERATOR'], permissions: ['customer.manage'] }],
      ['wildcard permission *', { roles: ['SALES'], permissions: ['*'] }],
      [
        'customer.manage.all permission',
        { roles: ['SALES'], permissions: ['customer.manage.all'] },
      ],
      [
        'customer.view.all permission',
        { roles: ['SALES'], permissions: ['customer.view.all'] },
      ],
    ])('resolves ALL visibility scope for %s', (_label, overrides) => {
      const user = makeUser(overrides);
      expect(policy.hasViewAllCustomers(user)).toBe(true);
      expect(policy.resolveVisibilityScope(user)).toBe('ALL');
    });

    it('resolves OWN visibility scope for SALES without global permissions', () => {
      const salesUser = makeUser({
        roles: ['SALES'],
        permissions: ['customer.manage', 'dossier.view.own'],
      });
      expect(policy.hasViewAllCustomers(salesUser)).toBe(false);
      expect(policy.resolveVisibilityScope(salesUser)).toBe('OWN');
    });
  });

  describe('applyVisibilityScope', () => {
    const makeQb = () =>
      ({
        andWhere: jest.fn().mockReturnThis(),
      }) as any;

    it('adds no extra predicate for ALL-scope users (OPERATOR / CEO_ADMIN)', () => {
      const qb = makeQb();
      policy.applyVisibilityScope(
        qb,
        'customer',
        makeUser({ roles: ['CEO_ADMIN'] }),
      );
      policy.applyVisibilityScope(
        qb,
        'customer',
        makeUser({ roles: ['OPERATOR'] }),
      );
      expect(qb.andWhere).not.toHaveBeenCalled();
    });

    it('applies OWN predicate checking assignedSalesId or active non-deleted dossiers for SALES', () => {
      const qb = makeQb();
      const salesUser = makeUser({ id: 'sales-123', organizationId: 'org-xyz' });

      policy.applyVisibilityScope(qb, 'customer', salesUser);

      expect(qb.andWhere).toHaveBeenCalledTimes(1);
      const [sql, params] = qb.andWhere.mock.calls[0];
      expect(sql).toContain('customer.assignedSalesId = :scopedSalesUserId');
      expect(sql).toContain('FROM dossiers d');
      expect(sql).toContain('d.deleted_at IS NULL');
      expect(sql).toContain(
        '(d.sales_user_id = :scopedSalesUserId OR d.created_by = :scopedSalesUserId)',
      );
      expect(params).toEqual({
        scopedSalesUserId: 'sales-123',
        scopedOrgId: 'org-xyz',
      });
    });

    it('denies all rows when caller lacks customer access role or permission', () => {
      const qb = makeQb();
      policy.applyVisibilityScope(
        qb,
        'customer',
        makeUser({ roles: ['VIEWER'], permissions: [] }),
      );
      expect(qb.andWhere).toHaveBeenCalledWith('1 = 0');
    });
  });

  describe('assertCanAccessCustomer', () => {
    let customerRepo: { findOne: jest.Mock };
    let dossierQb: {
      select: jest.Mock;
      where: jest.Mock;
      andWhere: jest.Mock;
      getOne: jest.Mock;
    };
    let dossierRepo: { createQueryBuilder: jest.Mock };
    let scopedPolicy: CustomerAccessPolicyService;

    beforeEach(() => {
      customerRepo = { findOne: jest.fn() };
      dossierQb = {
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      };
      dossierRepo = {
        createQueryBuilder: jest.fn(() => dossierQb),
      };
      scopedPolicy = new CustomerAccessPolicyService(
        customerRepo as any,
        dossierRepo as any,
      );
    });

    it('throws NotFoundException when customer is missing or belongs to another organization', async () => {
      customerRepo.findOne.mockResolvedValue(null);

      await expect(
        scopedPolicy.assertCanAccessCustomer(
          makeUser({ roles: ['CEO_ADMIN'] }),
          'cust-missing',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(customerRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'cust-missing', organizationId: 'org-1' },
      });
    });

    it('allows ALL-scope users (OPERATOR / CEO_ADMIN / customer.view.all) and forwards relations', async () => {
      const customer = {
        id: 'cust-1',
        organizationId: 'org-1',
        assignedSalesId: 'other-sales',
      } as Customer;
      customerRepo.findOne.mockResolvedValue(customer);

      const operator = makeUser({ roles: ['OPERATOR'], permissions: ['customer.manage'] });
      const result = await scopedPolicy.assertCanAccessCustomer(operator, 'cust-1', {
        relations: { contacts: true, assignedSales: true },
      });

      expect(result).toBe(customer);
      expect(customerRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'cust-1', organizationId: 'org-1' },
        relations: { contacts: true, assignedSales: true },
      });
      expect(dossierRepo.createQueryBuilder).not.toHaveBeenCalled();

      const delegated = makeUser({
        roles: ['SALES'],
        permissions: ['customer.view.all'],
      });
      await expect(
        scopedPolicy.assertCanAccessCustomer(delegated, 'cust-1'),
      ).resolves.toBe(customer);
    });

    it('allows SALES user when customer.assignedSalesId matches caller without querying dossiers', async () => {
      const customer = {
        id: 'cust-own',
        organizationId: 'org-1',
        assignedSalesId: 'user-sales-a',
      } as Customer;
      customerRepo.findOne.mockResolvedValue(customer);

      const result = await scopedPolicy.assertCanAccessCustomer(
        makeUser(),
        'cust-own',
      );

      expect(result).toBe(customer);
      expect(dossierRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('allows SALES user on shared customer when an active non-deleted dossier is owned or created by caller', async () => {
      const customer = {
        id: 'cust-shared',
        organizationId: 'org-1',
        assignedSalesId: 'user-sales-b',
      } as Customer;
      customerRepo.findOne.mockResolvedValue(customer);
      dossierQb.getOne.mockResolvedValue({ id: 'dossier-1' });

      const result = await scopedPolicy.assertCanAccessCustomer(
        makeUser(),
        'cust-shared',
      );

      expect(result).toBe(customer);
      expect(dossierRepo.createQueryBuilder).toHaveBeenCalledWith('dossier');
      expect(dossierQb.where).toHaveBeenCalledWith(
        'dossier.organizationId = :organizationId',
        { organizationId: 'org-1' },
      );
      expect(dossierQb.andWhere).toHaveBeenCalledWith(
        'dossier.customerId = :customerId',
        { customerId: 'cust-shared' },
      );
      expect(dossierQb.andWhere).toHaveBeenCalledWith('dossier.deletedAt IS NULL');
      expect(dossierQb.andWhere).toHaveBeenCalledWith(
        '(dossier.salesUserId = :userId OR dossier.createdBy = :userId)',
        { userId: 'user-sales-a' },
      );
    });

    it('throws anti-enumeration NotFoundException when SALES user does not own customer or any active dossier', async () => {
      const customer = {
        id: 'cust-b',
        organizationId: 'org-1',
        assignedSalesId: 'user-sales-b',
      } as Customer;
      customerRepo.findOne.mockResolvedValue(customer);
      dossierQb.getOne.mockResolvedValue(null);

      await expect(
        scopedPolicy.assertCanAccessCustomer(makeUser(), 'cust-b'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when caller lacks both global and own customer access', async () => {
      const customer = {
        id: 'cust-1',
        organizationId: 'org-1',
        assignedSalesId: 'viewer-1',
      } as Customer;
      customerRepo.findOne.mockResolvedValue(customer);

      await expect(
        scopedPolicy.assertCanAccessCustomer(
          makeUser({ id: 'viewer-1', roles: ['VIEWER'], permissions: [] }),
          'cust-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
