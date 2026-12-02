import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerActivitiesService } from './customer-activities.service';
import { Customer } from './entities/customer.entity';
import { CustomerContact } from './entities/customer-contact.entity';
import { CustomerActivity } from './entities/customer-activity.entity';
import { CustomerType } from '../../common/enums';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { User } from '../users/entities/user.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CustomerAccessPolicyService } from './customer-access-policy.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';

describe('Customers Module (Integration)', () => {
  let controller: CustomersController;
  let customerRepository: jest.Mocked<Repository<Customer>>;
  let contactRepository: jest.Mocked<Repository<CustomerContact>>;

  const orgA = 'org-a-uuid';
  const orgB = 'org-b-uuid';

  const mockCustomerOfOrgA = {
    id: 'cust-A-uuid',
    code: 'KH001',
    displayName: 'Customer A',
    organizationId: orgA,
    contacts: [],
  } as unknown as Customer;

  const mockCustomerOfOrgB = {
    id: 'customer-B-uuid',
    code: 'KH001',
    displayName: 'Customer B',
    organizationId: orgB,
    contacts: [],
  } as unknown as Customer;

  const mockCustomerRepository = {
    createQueryBuilder: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((dto) => dto),
    save: jest.fn(),
    softRemove: jest.fn(),
  };

  const mockContactRepository = {
    create: jest.fn((dto) => dto),
    remove: jest.fn(),
    update: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    softRemove: jest.fn(),
  };

  const mockActivityRepository = {
    createQueryBuilder: jest.fn(),
  };

  const mockDossierRepository = {
    createQueryBuilder: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [
        CustomersService,
        CustomerActivitiesService,
        CustomerAccessPolicyService,
        DossierAccessPolicyService,
        FinancialReadModelService,
        { provide: getRepositoryToken(Estimate), useValue: { createQueryBuilder: jest.fn() } },
        { provide: getRepositoryToken(EstimateRevenueLine), useValue: { createQueryBuilder: jest.fn() } },
        { provide: getRepositoryToken(EstimateCostLine), useValue: { createQueryBuilder: jest.fn() } },
        {
          provide: getRepositoryToken(CustomerActivity),
          useValue: mockActivityRepository,
        },
        {
          provide: getRepositoryToken(Customer),
          useValue: mockCustomerRepository,
        },
        {
          provide: getRepositoryToken(CustomerContact),
          useValue: mockContactRepository,
        },
        {
          provide: getRepositoryToken(Dossier),
          useValue: mockDossierRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: {
            findOne: jest.fn().mockResolvedValue({ id: 'sales-uuid' }),
          },
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    controller = module.get<CustomersController>(CustomersController);
    customerRepository = module.get<Repository<Customer>>(
      getRepositoryToken(Customer),
    ) as jest.Mocked<Repository<Customer>>;
    contactRepository = module.get<Repository<CustomerContact>>(
      getRepositoryToken(CustomerContact),
    ) as jest.Mocked<Repository<CustomerContact>>;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Cô lập dữ liệu đa doanh nghiệp (Multi-tenancy isolation)', () => {
    const orgAAdmin = {
      id: 'ceo-org-a',
      organizationId: orgA,
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    } as CurrentUserPayload;

    it('Doanh nghiệp A KHÔNG THỂ truy cập chi tiết khách hàng của Doanh nghiệp B (Trả về 404)', async () => {
      customerRepository.findOne.mockImplementation(({ where }: any) => {
        if (where.id === 'customer-B-uuid' && where.organizationId === orgA) {
          return Promise.resolve(null);
        }
        return Promise.resolve(mockCustomerOfOrgB);
      });

      await expect(
        controller.findOne(orgAAdmin, 'customer-B-uuid'),
      ).rejects.toThrow(NotFoundException);
    });

    it('Doanh nghiệp A KHÔNG THỂ chỉnh sửa khách hàng của Doanh nghiệp B (Trả về 404)', async () => {
      customerRepository.findOne.mockImplementation(({ where }: any) => {
        if (where.id === 'customer-B-uuid' && where.organizationId === orgA) {
          return Promise.resolve(null);
        }
        return Promise.resolve(mockCustomerOfOrgB);
      });

      const updateDto: UpdateCustomerDto = { displayName: 'Hacked Name' };

      await expect(
        controller.update(orgAAdmin, 'customer-B-uuid', updateDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('Doanh nghiệp A KHÔNG THỂ xóa khách hàng của Doanh nghiệp B (Trả về 404)', async () => {
      customerRepository.findOne.mockImplementation(({ where }: any) => {
        if (where.id === 'customer-B-uuid' && where.organizationId === orgA) {
          return Promise.resolve(null);
        }
        return Promise.resolve(mockCustomerOfOrgB);
      });

      await expect(controller.remove(orgA, 'customer-B-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('2. Ràng buộc độc nhất mã khách hàng trong tổ chức (Scoped Code Uniqueness)', () => {
    it('Doanh nghiệp A KHÔNG THỂ tạo khách hàng trùng mã code đã tồn tại trong doanh nghiệp mình (Trả về 409)', async () => {
      const existingCustomer = {
        id: 'cust-1',
        code: 'KH001',
        organizationId: orgA,
      } as Customer;

      customerRepository.findOne.mockResolvedValue(existingCustomer);

      const createDto: CreateCustomerDto = {
        code: 'KH001',
        customerType: CustomerType.INDIVIDUAL,
        displayName: 'Customer 1 duplicate',
      };

      await expect(controller.create(orgA, createDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('Doanh nghiệp A ĐƯỢC PHÉP tạo khách hàng trùng mã code với một doanh nghiệp khác', async () => {
      // customerRepository.findOne returns null for organization A
      customerRepository.findOne.mockResolvedValue(null);
      customerRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const createDto: CreateCustomerDto = {
        code: 'KH001', // KH001 already exists in org B, but not org A
        customerType: CustomerType.INDIVIDUAL,
        displayName: 'Customer 1 in Org A',
      };

      const result = await controller.create(orgA, createDto);

      expect(customerRepository.save).toHaveBeenCalled();
      expect(result.code).toEqual('KH001');
      expect(result.organizationId).toEqual(orgA);
    });
  });

  describe('3. Xử lý xóa mềm cascade đồng bộ (Cascade Soft Delete)', () => {
    it('Xóa khách hàng đồng thời gọi softRemove để xóa mềm toàn bộ liên hệ liên quan', async () => {
      const existingContact = {
        id: 'contact-uuid-1',
        name: 'Contact A',
      } as CustomerContact;

      const customerWithContacts = {
        id: 'cust-uuid',
        code: 'KH001',
        organizationId: orgA,
        contacts: [existingContact],
      } as unknown as Customer;

      customerRepository.findOne.mockResolvedValue(customerWithContacts);
      customerRepository.softRemove.mockResolvedValue(customerWithContacts);

      await controller.remove(orgA, 'cust-uuid');

      expect(customerRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'cust-uuid', organizationId: orgA },
        relations: { contacts: true, assignedSales: true },
      });
      expect(customerRepository.softRemove).toHaveBeenCalledWith(
        customerWithContacts,
      );
    });
  });

  describe('4. Phân quyền danh sách khách hàng theo Sales vs Operator/CEO', () => {
    it('SALES A chỉ thấy khách hàng thuộc quyền của mình và đếm đúng dossier thuộc quyền trên khách hàng dùng chung', async () => {
      const salesA = {
        id: 'sales-a',
        organizationId: orgA,
        roles: ['SALES'],
        permissions: ['customer.manage', 'dossier.view.own'],
      } as CurrentUserPayload;

      const customerData = [
        {
          id: 'cust-a-only',
          code: 'IMP-A1',
          displayName: 'Khách của Sales A',
          organizationId: orgA,
          assignedSalesId: 'sales-a',
        },
        {
          id: 'cust-b-only',
          code: 'IMP-B1',
          displayName: 'Khách của Sales B',
          organizationId: orgA,
          assignedSalesId: 'sales-b',
        },
        {
          id: 'cust-shared',
          code: 'IMP-SHARED',
          displayName: 'Đại lý dùng chung',
          organizationId: orgA,
          assignedSalesId: 'sales-b',
        },
      ];
      const dossierData = [
        { id: 'd-1', organizationId: orgA, customerId: 'cust-a-only', salesUserId: 'sales-a', createdBy: 'sales-a', deletedAt: null },
        { id: 'd-2', organizationId: orgA, customerId: 'cust-b-only', salesUserId: 'sales-b', createdBy: 'sales-b', deletedAt: null },
        { id: 'd-3', organizationId: orgA, customerId: 'cust-shared', salesUserId: 'sales-a', createdBy: 'sales-a', deletedAt: null },
        { id: 'd-4', organizationId: orgA, customerId: 'cust-shared', salesUserId: 'sales-b', createdBy: 'sales-b', deletedAt: null },
      ];

      let capturedCustomerWhere: Array<{ sql: string; params: Record<string, any> }> = [];
      const customerQb: any = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn((sql: string, params: Record<string, any> = {}) => {
          capturedCustomerWhere.push({ sql, params });
          return customerQb;
        }),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn(async () => {
          const scopedClause = capturedCustomerWhere.find((c) =>
            c.sql.includes('scopedSalesUserId'),
          );
          const filtered = customerData.filter((cust) => {
            if (!scopedClause) return true;
            const uid = scopedClause.params.scopedSalesUserId;
            return (
              cust.assignedSalesId === uid ||
              dossierData.some(
                (d) =>
                  d.customerId === cust.id &&
                  d.deletedAt === null &&
                  (d.salesUserId === uid || d.createdBy === uid),
              )
            );
          });
          return [filtered, filtered.length];
        }),
      };

      let capturedDossierWhere: Array<{ sql: string; params: Record<string, any> }> = [];
      const dossierQb: any = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        leftJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn((sql: string, params: Record<string, any> = {}) => {
          capturedDossierWhere.push({ sql, params });
          return dossierQb;
        }),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn(async () => {
          const idClause = capturedDossierWhere.find((c) =>
            Array.isArray(c.params?.customerIds),
          );
          const ownClause = capturedDossierWhere.find(
            (c) => c.params?.userId !== undefined,
          );
          const allowedIds: string[] = idClause?.params.customerIds || [];
          const counts = new Map<string, number>();
          dossierData.forEach((d) => {
            if (!allowedIds.includes(d.customerId) || d.deletedAt !== null) return;
            if (ownClause) {
              const uid = ownClause.params.userId;
              if (d.salesUserId !== uid && d.createdBy !== uid) return;
            }
            counts.set(d.customerId, (counts.get(d.customerId) || 0) + 1);
          });
          return Array.from(counts.entries()).map(([customerId, count]) => ({
            customerId,
            count: String(count),
          }));
        }),
      };

      customerRepository.createQueryBuilder.mockImplementation(() => {
        capturedCustomerWhere = [];
        return customerQb;
      });
      mockDossierRepository.createQueryBuilder.mockImplementation(() => {
        capturedDossierWhere = [];
        return dossierQb;
      });

      const salesResult = await controller.findAll(salesA, {
        page: 1,
        limit: 20,
      });

      expect(salesResult.meta.total).toBe(2);
      expect(salesResult.data.map((c) => c.id)).toEqual([
        'cust-a-only',
        'cust-shared',
      ]);
      // On shared customer, SALES A sees dossierCount=1 (hers only), not 2
      expect(
        salesResult.data.find((c) => c.id === 'cust-shared')?.dossierCount,
      ).toBe(1);

      const ceoUser = {
        id: 'ceo-1',
        organizationId: orgA,
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      } as CurrentUserPayload;

      const ceoResult = await controller.findAll(ceoUser, {
        page: 1,
        limit: 20,
      });
      expect(ceoResult.meta.total).toBe(3);
      expect(
        ceoResult.data.find((c) => c.id === 'cust-shared')?.dossierCount,
      ).toBe(2);
    });
  });

  describe('5. Anti-IDOR trên chi tiết, cập nhật, liên hệ, hồ sơ và lịch sử hoạt động (Ticket 03)', () => {
    const salesA = {
      id: 'sales-a',
      organizationId: orgA,
      roles: ['SALES'],
      permissions: ['customer.manage', 'dossier.view.own'],
    } as CurrentUserPayload;

    const salesB = {
      id: 'sales-b',
      organizationId: orgA,
      roles: ['SALES'],
      permissions: ['customer.manage', 'dossier.view.own'],
    } as CurrentUserPayload;

    const operatorUser = {
      id: 'op-1',
      organizationId: orgA,
      roles: ['OPERATOR'],
      permissions: ['customer.manage', 'dossier.view.all'],
    } as CurrentUserPayload;

    const ceoUser = {
      id: 'ceo-1',
      organizationId: orgA,
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    } as CurrentUserPayload;

    const custBOnly = {
      id: 'cust-b-only',
      code: 'IMP-B1',
      displayName: 'Khách riêng Sales B',
      phone: '0902222222',
      email: 'salesb-client@example.com',
      organizationId: orgA,
      assignedSalesId: 'sales-b',
      contacts: [],
    } as unknown as Customer;

    const custShared = {
      id: 'cust-shared',
      code: 'IMP-SHARED',
      displayName: 'Khách dùng chung',
      organizationId: orgA,
      assignedSalesId: 'sales-b',
      contacts: [],
    } as unknown as Customer;

    const setupIdorStore = () => {
      const customersById = new Map<string, Customer>([
        [custBOnly.id, { ...custBOnly }],
        [custShared.id, { ...custShared }],
      ]);
      const dossiers = [
        {
          id: 'dos-b-only',
          code: 'DOS-B',
          name: 'Tour Sales B',
          organizationId: orgA,
          customerId: custBOnly.id,
          salesUserId: 'sales-b',
          createdBy: 'sales-b',
          deletedAt: null,
        },
        {
          id: 'dos-shared-a',
          code: 'DOS-A-SHARED',
          name: 'Tour Sales A on Shared',
          organizationId: orgA,
          customerId: custShared.id,
          salesUserId: 'sales-a',
          createdBy: 'sales-a',
          deletedAt: null,
        },
      ];

      customerRepository.findOne.mockImplementation(async ({ where }: any) => {
        const found = customersById.get(where.id);
        if (!found || found.organizationId !== where.organizationId) return null;
        return { ...found };
      });
      mockCustomerRepository.find.mockImplementation(async () => [custShared]);
      customerRepository.save.mockImplementation(async (entity) => entity as Customer);

      contactRepository.findOne.mockResolvedValue({
        id: 'contact-b-1',
        customerId: custBOnly.id,
        organizationId: orgA,
        name: 'Contact B',
        isPrimary: false,
      } as CustomerContact);
      contactRepository.save.mockImplementation(async (c) => c as CustomerContact);
      contactRepository.softRemove.mockImplementation(async (c) => c as CustomerContact);

      mockDossierRepository.createQueryBuilder.mockImplementation(() => {
        const captured: Array<{ sql: string; params: Record<string, any> }> = [];
        const qb: any = {
          select: jest.fn().mockReturnThis(),
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          leftJoin: jest.fn().mockReturnThis(),
          where: jest.fn((sql: string, params: Record<string, any> = {}) => {
            captured.push({ sql, params });
            return qb;
          }),
          andWhere: jest.fn((sql: string, params: Record<string, any> = {}) => {
            captured.push({ sql, params });
            return qb;
          }),
          orderBy: jest.fn().mockReturnThis(),
          skip: jest.fn().mockReturnThis(),
          take: jest.fn().mockReturnThis(),
          getOne: jest.fn(async () => {
            const custId = captured.find((c) => c.params.customerId)?.params.customerId;
            const userId = captured.find((c) => c.params.userId)?.params.userId;
            return (
              dossiers.find(
                (d) =>
                  d.customerId === custId &&
                  d.deletedAt === null &&
                  (d.salesUserId === userId || d.createdBy === userId),
              ) || null
            );
          }),
          getManyAndCount: jest.fn(async () => {
            const singleCustomerId = captured.find((c) => c.params.customerId)
              ?.params.customerId;
            const customerIds =
              captured.find((c) => Array.isArray(c.params.customerIds))?.params
                .customerIds || (singleCustomerId ? [singleCustomerId] : []);
            const ownUserId = captured.find((c) => c.params.userId)?.params.userId;
            const items = dossiers.filter((d) => {
              if (!customerIds.includes(d.customerId) || d.deletedAt !== null) {
                return false;
              }
              if (ownUserId) {
                return d.salesUserId === ownUserId || d.createdBy === ownUserId;
              }
              return true;
            });
            return [items, items.length];
          }),
        };
        return qb;
      });

      mockActivityRepository.createQueryBuilder.mockImplementation(() => ({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      }));
    };

    it('SALES_A nhận 404 trên tất cả endpoint khách hàng riêng của SALES_B', async () => {
      setupIdorStore();

      await expect(controller.findOne(salesA, custBOnly.id)).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        controller.update(salesA, custBOnly.id, { displayName: 'Tampered' }),
      ).rejects.toThrow(NotFoundException);
      await expect(
        controller.createContact(salesA, custBOnly.id, { name: 'Injected' }),
      ).rejects.toThrow(NotFoundException);
      await expect(
        controller.updateContact(salesA, custBOnly.id, 'contact-b-1', {
          name: 'Tampered',
        }),
      ).rejects.toThrow(NotFoundException);
      await expect(
        controller.removeContact(salesA, custBOnly.id, 'contact-b-1'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        controller.findCustomerDossiers(salesA, custBOnly.id, {
          page: 1,
          limit: 20,
        }),
      ).rejects.toThrow(NotFoundException);
      await expect(
        controller.findCustomerActivities(salesA, custBOnly.id, {
          page: 1,
          limit: 20,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('Chủ sở hữu (SALES_B), SALES_A trên khách hàng dùng chung qua dossier, OPERATOR và CEO_ADMIN truy cập thành công', async () => {
      setupIdorStore();

      // SALES_B owns custBOnly
      await expect(controller.findOne(salesB, custBOnly.id)).resolves.toMatchObject({
        id: custBOnly.id,
      });

      // SALES_A can access custShared via her active dossier, and only sees her dossier
      const sharedDetail = await controller.findOne(salesA, custShared.id);
      expect(sharedDetail.id).toBe(custShared.id);
      const sharedDossiers = await controller.findCustomerDossiers(
        salesA,
        custShared.id,
        { page: 1, limit: 20 },
      );
      expect(sharedDossiers.data.map((d: any) => d.id)).toEqual(['dos-shared-a']);

      // OPERATOR & CEO_ADMIN succeed across all endpoints on custBOnly
      for (const privileged of [operatorUser, ceoUser]) {
        await expect(
          controller.findOne(privileged, custBOnly.id),
        ).resolves.toMatchObject({ id: custBOnly.id });
        await expect(
          controller.update(privileged, custBOnly.id, { displayName: 'Updated' }),
        ).resolves.toMatchObject({ displayName: 'Updated' });
        await expect(
          controller.createContact(privileged, custBOnly.id, { name: 'New Contact' }),
        ).resolves.toHaveProperty('data');
        await expect(
          controller.updateContact(privileged, custBOnly.id, 'contact-b-1', {
            name: 'Edited Contact',
          }),
        ).resolves.toHaveProperty('data');
        await expect(
          controller.removeContact(privileged, custBOnly.id, 'contact-b-1'),
        ).resolves.toMatchObject({ data: { deleted: true } });
        await expect(
          controller.findCustomerDossiers(privileged, custBOnly.id, {
            page: 1,
            limit: 20,
          }),
        ).resolves.toMatchObject({ meta: { total: 1 } });
        await expect(
          controller.findCustomerActivities(privileged, custBOnly.id, {
            page: 1,
            limit: 20,
          }),
        ).resolves.toMatchObject({ meta: { total: 0 } });
      }
    });
  });
});
