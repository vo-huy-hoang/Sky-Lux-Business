import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { CustomersService } from './customers.service';
import { Customer } from './entities/customer.entity';
import { CustomerContact } from './entities/customer-contact.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { User } from '../users/entities/user.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { QueryCustomerDto } from './dto/query-customer.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CreateContactDto } from './dto/create-contact.dto';
import { UpdateContactDto } from './dto/update-contact.dto';
import { QueryDossierDto } from '../dossiers/dto/query-dossier.dto';
import { CustomerType } from '../../common/enums';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { CustomerAccessPolicyService } from './customer-access-policy.service';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { createMockSelectQueryBuilder } from '../../common/testing/typeorm-test-adapters';

describe('CustomersService', () => {
  let service: CustomersService;

  const mockDossierAccessPolicy = {
    applyVisibilityScope: jest.fn(),
  };

  const mockCustomer = {
    id: 'cust-uuid',
    code: 'KH001',
    displayName: 'Customer A',
    organizationId: 'org-uuid',
    contacts: [],
  } as unknown as Customer;

  const mockQueryBuilder = createMockSelectQueryBuilder();

  const mockCustomerRepository = {
    createQueryBuilder: jest.fn(() => mockQueryBuilder),
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([mockCustomer]),
    create: jest.fn((dto) => dto),
    save: jest.fn(),
    softRemove: jest.fn(),
  };

  const mockContactRepository = {
    create: jest.fn((dto) => dto),
    save: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    softRemove: jest.fn(),
  };

  const mockDossierRepository = {
    createQueryBuilder: jest.fn(() => mockQueryBuilder),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomersService,
        FinancialReadModelService,
        {
          provide: getRepositoryToken(Estimate),
          useValue: { createQueryBuilder: jest.fn() },
        },
        {
          provide: getRepositoryToken(EstimateRevenueLine),
          useValue: { createQueryBuilder: jest.fn() },
        },
        {
          provide: getRepositoryToken(EstimateCostLine),
          useValue: { createQueryBuilder: jest.fn() },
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
        {
          provide: DossierAccessPolicyService,
          useValue: mockDossierAccessPolicy,
        },
        CustomerAccessPolicyService,
      ],
    }).compile();

    service = module.get<CustomersService>(CustomersService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return a paginated list of customers using database skip and take', async () => {
      const mockCustomers = [
        {
          ...mockCustomer,
          id: 'cust-1',
          code: 'KH001',
          displayName: 'Customer 1',
        },
      ];
      mockQueryBuilder.getManyAndCount.mockResolvedValue([mockCustomers, 35]);
      mockQueryBuilder.getRawMany.mockResolvedValue([
        { customerId: 'cust-1', count: '5' },
      ]);

      const queryDto: QueryCustomerDto = {
        page: 2,
        limit: 10,
        search: 'Customer',
        customerType: CustomerType.INDIVIDUAL,
        status: 'ACTIVE',
      };

      const result = await service.findAll('org-uuid', queryDto);

      expect(mockCustomerRepository.createQueryBuilder).toHaveBeenCalledWith(
        'customer',
      );
      expect(mockQueryBuilder.skip).toHaveBeenCalledWith(10);
      expect(mockQueryBuilder.take).toHaveBeenCalledWith(10);
      expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith(
        'customer.createdAt',
        'DESC',
      );
      expect(mockQueryBuilder.addOrderBy).toHaveBeenCalledWith(
        'customer.id',
        'DESC',
      );
      expect(result.meta).toEqual({
        page: 2,
        pageSize: 10,
        total: 35,
        totalPages: 4,
      });
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toEqual(
        expect.objectContaining({
          id: 'cust-1',
          dossierCount: 5,
        }),
      );
    });

    it('should apply filters and query dossier counts only for returned page customers', async () => {
      const pageCustomers = [
        { ...mockCustomer, id: 'cust-p1' },
        { ...mockCustomer, id: 'cust-p2' },
      ];
      mockQueryBuilder.getManyAndCount.mockResolvedValue([pageCustomers, 2]);
      mockQueryBuilder.getRawMany.mockResolvedValue([
        { customerId: 'cust-p1', count: '3' },
      ]);

      const result = await service.findAll('org-uuid', {
        page: 1,
        limit: 20,
        search: 'VIP',
        customerType: CustomerType.COMPANY,
        status: 'ACTIVE',
      });

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'customer.customerType = :customerType',
        { customerType: CustomerType.COMPANY },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'customer.status = :status',
        { status: 'ACTIVE' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('customer.code ILIKE :search'),
        { search: '%VIP%' },
      );
      expect(result.meta.total).toBe(2);
      expect(result.data[0].dossierCount).toBe(3);
      expect(result.data[1].dossierCount).toBe(0);
    });

    it('applies SALES visibility scope and scoped non-deleted dossier counts when SALES user is passed', async () => {
      const salesUser = {
        id: 'sales-a',
        organizationId: 'org-uuid',
        roles: ['SALES'],
        permissions: ['customer.manage', 'dossier.view.own'],
      } as CurrentUserPayload;

      mockQueryBuilder.getManyAndCount.mockResolvedValue([
        [{ ...mockCustomer, id: 'cust-shared' }],
        1,
      ]);
      mockQueryBuilder.getRawMany.mockResolvedValue([
        { customerId: 'cust-shared', count: '1' },
      ]);

      const result = await service.findAll(
        'org-uuid',
        { page: 1, limit: 20 },
        salesUser,
      );

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining(
          'customer.assignedSalesId = :scopedSalesUserId',
        ),
        { scopedSalesUserId: 'sales-a', scopedOrgId: 'org-uuid' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.deletedAt IS NULL',
      );
      expect(mockDossierAccessPolicy.applyVisibilityScope).toHaveBeenCalledWith(
        mockQueryBuilder,
        'dossier',
        salesUser,
      );
      expect(result.data[0].dossierCount).toBe(1);
    });

    it('keeps organization-wide customer visibility without SALES restriction for OPERATOR / CEO_ADMIN', async () => {
      const operatorUser = {
        id: 'op-1',
        organizationId: 'org-uuid',
        roles: ['OPERATOR'],
        permissions: ['customer.manage', 'dossier.view.all'],
      } as CurrentUserPayload;

      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findAll('org-uuid', { page: 1, limit: 20 }, operatorUser);

      expect(mockQueryBuilder.andWhere).not.toHaveBeenCalledWith(
        expect.stringContaining('scopedSalesUserId'),
        expect.any(Object),
      );
    });
  });

  describe('findOne', () => {
    it('should return customer profile if found', async () => {
      mockCustomerRepository.findOne.mockResolvedValue(mockCustomer);

      const result = await service.findOne('org-uuid', 'cust-uuid');

      expect(mockCustomerRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'cust-uuid', organizationId: 'org-uuid' },
        relations: { contacts: true, assignedSales: true },
      });
      expect(result).toEqual(mockCustomer);
    });

    it('should throw NotFoundException if customer not found', async () => {
      mockCustomerRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne('org-uuid', 'non-existent-uuid'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create and save a new customer successfully', async () => {
      const createDto: CreateCustomerDto = {
        code: 'KH001',
        customerType: CustomerType.INDIVIDUAL,
        displayName: 'New Customer',
        contacts: [{ name: 'Contact 1', isPrimary: true }],
      };

      mockCustomerRepository.findOne.mockResolvedValue(null);
      mockCustomerRepository.save.mockResolvedValue({
        id: 'new-uuid',
        ...createDto,
      });

      const result = await service.create('org-uuid', createDto);

      expect(mockCustomerRepository.findOne).toHaveBeenCalledWith({
        where: { code: 'KH001', organizationId: 'org-uuid' },
      });
      expect(mockContactRepository.create).toHaveBeenCalled();
      expect(mockCustomerRepository.save).toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('should throw ConflictException if customer code already exists', async () => {
      const createDto: CreateCustomerDto = {
        code: 'KH001',
        customerType: CustomerType.INDIVIDUAL,
        displayName: 'New Customer',
      };

      mockCustomerRepository.findOne.mockResolvedValue(mockCustomer);

      await expect(service.create('org-uuid', createDto)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('update', () => {
    it('should update customer profile successfully', async () => {
      const updateDto: UpdateCustomerDto = {
        displayName: 'Updated Name',
        contacts: [],
      };

      mockCustomerRepository.findOne.mockResolvedValue({ ...mockCustomer });
      mockCustomerRepository.save.mockResolvedValue({
        ...mockCustomer,
        displayName: 'Updated Name',
      });

      const result = await service.update('org-uuid', 'cust-uuid', updateDto);

      expect(mockCustomerRepository.save).toHaveBeenCalled();
      expect(result.displayName).toEqual('Updated Name');
    });

    it('rejects unknown or cross-customer contact IDs instead of cascading overwrites', async () => {
      mockCustomerRepository.findOne.mockResolvedValue({
        ...mockCustomer,
        contacts: [{ id: 'own-contact-1', name: 'Own Contact' }],
      });

      await expect(
        service.update('org-uuid', 'cust-uuid', {
          contacts: [
            {
              id: 'foreign-contact-999',
              name: 'Hijacked Foreign Contact',
              phone: '0909999999',
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockCustomerRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should soft-remove the customer', async () => {
      mockCustomerRepository.findOne.mockResolvedValue(mockCustomer);
      mockCustomerRepository.softRemove.mockResolvedValue(mockCustomer);

      await service.remove('org-uuid', 'cust-uuid');

      expect(mockCustomerRepository.softRemove).toHaveBeenCalledWith(
        mockCustomer,
      );
    });
  });

  describe('createContact (API-CONTACT-002)', () => {
    it('should create new contact and reset other primary contacts if isPrimary is true', async () => {
      mockCustomerRepository.findOne.mockResolvedValue(mockCustomer);
      const dto: CreateContactDto = {
        name: 'Nguyen Van B',
        email: 'b@skylux.vn',
        isPrimary: true,
      };

      const savedContact = {
        id: 'contact-uuid',
        ...dto,
        organizationId: 'org-uuid',
        customerId: 'cust-uuid',
      };
      mockContactRepository.save.mockResolvedValue(savedContact);

      const result = await service.createContact('org-uuid', 'cust-uuid', dto);

      expect(mockContactRepository.update).toHaveBeenCalledWith(
        {
          customerId: 'cust-uuid',
          organizationId: 'org-uuid',
          isPrimary: true,
        },
        { isPrimary: false },
      );
      expect(mockContactRepository.create).toHaveBeenCalled();
      expect(mockContactRepository.save).toHaveBeenCalled();
      expect(result.data).toEqual(savedContact);
    });
  });

  describe('updateContact (API-CONTACT-003)', () => {
    it('should update contact successfully', async () => {
      const existingContact = {
        id: 'contact-uuid',
        name: 'Old Name',
        isPrimary: false,
      };
      mockContactRepository.findOne.mockResolvedValue(existingContact);
      mockContactRepository.save.mockImplementation((c) => Promise.resolve(c));

      const dto: UpdateContactDto = { name: 'New Name', isPrimary: true };
      const result = await service.updateContact(
        'org-uuid',
        'cust-uuid',
        'contact-uuid',
        dto,
      );

      expect(mockContactRepository.update).toHaveBeenCalledWith(
        {
          customerId: 'cust-uuid',
          organizationId: 'org-uuid',
          isPrimary: true,
        },
        { isPrimary: false },
      );
      expect(mockContactRepository.save).toHaveBeenCalled();
      expect(result.data.name).toBe('New Name');
    });

    it('should throw NotFoundException if contact does not exist', async () => {
      mockContactRepository.findOne.mockResolvedValue(null);

      await expect(
        service.updateContact('org-uuid', 'cust-uuid', 'non-existent', {
          name: 'Test',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeContact (API-CONTACT-004)', () => {
    it('should soft-remove contact', async () => {
      const existingContact = { id: 'contact-uuid', name: 'Contact' };
      mockContactRepository.findOne.mockResolvedValue(existingContact);
      mockContactRepository.softRemove.mockResolvedValue(existingContact);

      const result = await service.removeContact(
        'org-uuid',
        'cust-uuid',
        'contact-uuid',
      );

      expect(mockContactRepository.softRemove).toHaveBeenCalledWith(
        existingContact,
      );
      expect(result.data.deleted).toBe(true);
    });

    it('should throw NotFoundException if contact does not exist for deletion', async () => {
      mockContactRepository.findOne.mockResolvedValue(null);

      await expect(
        service.removeContact('org-uuid', 'cust-uuid', 'non-existent'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findCustomerDossiers (API-CONTACT-005)', () => {
    it('should return paginated list of dossiers related to customer', async () => {
      mockCustomerRepository.findOne.mockResolvedValue(mockCustomer);
      const mockDossiers = [
        { id: 'dossier-uuid', code: 'DOS001', name: 'Tour Han Quoc' },
      ];
      mockQueryBuilder.getManyAndCount.mockResolvedValue([mockDossiers, 1]);

      const queryDto: QueryDossierDto = { page: 1, limit: 20 };
      const result = await service.findCustomerDossiers(
        'org-uuid',
        'cust-uuid',
        queryDto,
      );

      expect(mockDossierRepository.createQueryBuilder).toHaveBeenCalledWith(
        'dossier',
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.customerId = :customerId',
        { customerId: 'cust-uuid' },
      );
      expect(result.data).toEqual([
        {
          id: 'dossier-uuid',
          code: 'DOS001',
          name: 'Tour Han Quoc',
          totalRevenue: 0,
        },
      ]);
      expect(result.meta).toEqual({
        page: 1,
        pageSize: 20,
        total: 1,
        totalPages: 1,
      });
    });

    it('computes canonical valued revenue (not double-taxed grossAmount) and picks latest APPROVED revision', async () => {
      mockCustomerRepository.findOne.mockResolvedValue(mockCustomer);
      const mockDossiers = [
        {
          id: 'dossier-val',
          code: 'DOS-VAL',
          name: 'Tour Valuation',
          estimates: [
            {
              id: 'est-v1',
              versionNo: 1,
              status: 'APPROVED',
              revenueLines: [
                {
                  quantity: 10,
                  multiplier: 1,
                  unitPrice: 5_400_000,
                  vatRate: 8,
                  grossAmount: 58_320_000,
                },
              ],
            },
            {
              id: 'est-v2',
              versionNo: 2,
              status: 'APPROVED',
              revenueLines: [
                {
                  quantity: 10,
                  multiplier: 1,
                  unitPrice: 10_800_000,
                  vatRate: 8,
                  grossAmount: 116_640_000,
                },
              ],
            },
          ],
        },
      ];
      mockQueryBuilder.getManyAndCount.mockResolvedValue([mockDossiers, 1]);

      const result = await service.findCustomerDossiers(
        'org-uuid',
        'cust-uuid',
        { page: 1, limit: 20 },
      );

      // 108M workbook gross / 1.08 = 100M canonical valued revenue (NOT 116.64M)
      // Latest APPROVED (est-v2) is sorted to estimates[0] so legacy UI reading estimates[0] gets v2
      expect((result.data[0] as any).totalRevenue).toBe(100_000_000);
      expect((result.data[0] as any).estimates[0].id).toBe('est-v2');
      expect((result.data[0] as any).estimates[0].totalRevenue).toBe(
        100_000_000,
      );
      expect((result.data[0] as any).estimates[0].revenueGross).toBe(
        108_000_000,
      );
    });

    it('returns totalRevenue = 0 for dossiers with only unapproved or soft-deleted estimates', async () => {
      mockCustomerRepository.findOne.mockResolvedValue(mockCustomer);
      const mockDossiers = [
        {
          id: 'dossier-draft',
          code: 'DOS-DRAFT',
          name: 'Draft Tour',
          estimates: [
            {
              id: 'est-draft',
              versionNo: 2,
              status: 'DRAFT',
              revenueLines: [
                {
                  quantity: 1,
                  multiplier: 1,
                  unitPrice: 108_000_000,
                  vatRate: 8,
                },
              ],
            },
            {
              id: 'est-deleted-approved',
              versionNo: 1,
              status: 'APPROVED',
              deletedAt: new Date('2026-11-01T00:00:00Z'),
              revenueLines: [
                {
                  quantity: 1,
                  multiplier: 1,
                  unitPrice: 54_000_000,
                  vatRate: 8,
                },
              ],
            },
          ],
        },
      ];
      mockQueryBuilder.getManyAndCount.mockResolvedValue([mockDossiers, 1]);

      const result = await service.findCustomerDossiers(
        'org-uuid',
        'cust-uuid',
        { page: 1, limit: 20 },
      );

      expect((result.data[0] as any).totalRevenue).toBe(0);
    });

    it('applies visibility scoping and sanitizes assigned users with toPublicUser', async () => {
      mockCustomerRepository.findOne.mockResolvedValue({
        ...mockCustomer,
        assignedSalesId: 'user-1',
      });
      const mockDossierWithSensitive = {
        id: 'dossier-sens',
        code: 'DOS-SENS',
        name: 'Tour Sensitive',
        salesUser: {
          id: 'u1',
          fullName: 'Sales One',
          email: 's1@skylux.vn',
          phone: '0909123456',
          authVersion: 7,
          mustChangePassword: true,
          twoFactorEnabled: false,
          notificationPreferences: { dossierUpdates: true },
          lastLoginAt: new Date('2026-01-01T00:00:00Z'),
          passwordHash: '$2b$10$supersecretpasswordhash',
        },
        operatorUser: {
          id: 'u2',
          fullName: 'Op Two',
          email: 'op2@skylux.vn',
          passwordHash: '$2b$10$supersecretpasswordhash2',
        },
      };
      mockQueryBuilder.getManyAndCount.mockResolvedValue([
        [mockDossierWithSensitive],
        1,
      ]);

      const testUser = {
        id: 'user-1',
        organizationId: 'org-uuid',
        roles: ['SALES'],
        permissions: ['dossier.view.own'],
      } as CurrentUserPayload;

      const result = await service.findCustomerDossiers(
        'org-uuid',
        'cust-uuid',
        { page: 1, limit: 20 },
        testUser,
      );

      expect(mockDossierAccessPolicy.applyVisibilityScope).toHaveBeenCalledWith(
        mockQueryBuilder,
        'dossier',
        testUser,
        {
          salesUserAlias: 'salesUser',
          operatorUserAlias: 'operatorUser',
        },
      );
      expect((result.data[0].salesUser as any).passwordHash).toBeUndefined();
      expect((result.data[0].salesUser as any).authVersion).toBeUndefined();
      expect((result.data[0].salesUser as any).mustChangePassword).toBeUndefined();
      expect((result.data[0].salesUser as any).twoFactorEnabled).toBeUndefined();
      expect((result.data[0].salesUser as any).notificationPreferences).toBeUndefined();
      expect((result.data[0].salesUser as any).lastLoginAt).toBeUndefined();
      expect((result.data[0].salesUser as any).phone).toBeUndefined();
      expect((result.data[0].operatorUser as any).passwordHash).toBeUndefined();
      expect(result.data[0].salesUser?.fullName).toBe('Sales One');
    });
  });

  describe('anti-IDOR enforcement via CustomerAccessPolicy', () => {
    const salesA = {
      id: 'sales-a',
      organizationId: 'org-uuid',
      roles: ['SALES'],
      permissions: ['customer.manage', 'dossier.view.own'],
    } as CurrentUserPayload;

    const operatorUser = {
      id: 'op-1',
      organizationId: 'org-uuid',
      roles: ['OPERATOR'],
      permissions: ['customer.manage', 'dossier.view.all'],
    } as CurrentUserPayload;

    const salesBCustomer = {
      id: 'cust-b',
      code: 'KH-B',
      displayName: 'Customer B',
      organizationId: 'org-uuid',
      assignedSalesId: 'sales-b',
      contacts: [],
    } as unknown as Customer;

    it('rejects SALES_A on findOne, update, createContact, updateContact, removeContact, and findCustomerDossiers for SALES_B customer with NotFoundException', async () => {
      mockCustomerRepository.findOne.mockResolvedValue(salesBCustomer);
      mockQueryBuilder.getOne.mockResolvedValue(null);

      await expect(
        service.findOne('org-uuid', 'cust-b', salesA),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.update(
          'org-uuid',
          'cust-b',
          { displayName: 'Hijacked' },
          salesA,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(mockCustomerRepository.save).not.toHaveBeenCalled();

      await expect(
        service.createContact('org-uuid', 'cust-b', { name: 'Spy' }, salesA),
      ).rejects.toThrow(NotFoundException);
      expect(mockContactRepository.save).not.toHaveBeenCalled();

      await expect(
        service.updateContact(
          'org-uuid',
          'cust-b',
          'contact-1',
          { name: 'Spy' },
          salesA,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(mockContactRepository.findOne).not.toHaveBeenCalled();

      await expect(
        service.removeContact('org-uuid', 'cust-b', 'contact-1', salesA),
      ).rejects.toThrow(NotFoundException);
      expect(mockContactRepository.findOne).not.toHaveBeenCalled();

      await expect(
        service.findCustomerDossiers(
          'org-uuid',
          'cust-b',
          { page: 1, limit: 20 },
          salesA,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(mockQueryBuilder.getManyAndCount).not.toHaveBeenCalled();
    });

    it('allows OPERATOR and authorized SALES owner across read and contact mutations', async () => {
      mockCustomerRepository.findOne.mockResolvedValue(salesBCustomer);
      mockContactRepository.findOne.mockResolvedValue({
        id: 'contact-1',
        customerId: 'cust-b',
        organizationId: 'org-uuid',
        name: 'Contact 1',
        isPrimary: false,
      });
      mockContactRepository.save.mockImplementation((c) => Promise.resolve(c));

      const fetched = await service.findOne('org-uuid', 'cust-b', operatorUser);
      expect(fetched.id).toBe('cust-b');

      const updatedContact = await service.updateContact(
        'org-uuid',
        'cust-b',
        'contact-1',
        { name: 'Updated by Op' },
        operatorUser,
      );
      expect(updatedContact.data.name).toBe('Updated by Op');

      // SALES_A accessing shared customer via active dossier
      mockQueryBuilder.getOne.mockResolvedValueOnce({ id: 'dos-shared' });
      const sharedFetched = await service.findOne('org-uuid', 'cust-b', salesA);
      expect(sharedFetched.id).toBe('cust-b');
    });

    it('rejects unknown/foreign contacts[].id BEFORE removing omitted contacts or saving customer', async () => {
      const customerWithContacts = {
        ...mockCustomer,
        contacts: [
          {
            id: 'own-contact-1',
            name: 'Own Contact',
            organizationId: 'org-uuid',
            customerId: 'cust-uuid',
          },
        ],
      } as unknown as Customer;
      mockCustomerRepository.findOne.mockResolvedValueOnce(
        customerWithContacts,
      );
      mockContactRepository.remove.mockClear();
      mockCustomerRepository.save.mockClear();

      await expect(
        service.update(
          'org-uuid',
          'cust-uuid',
          {
            contacts: [
              { id: 'foreign-contact-999', name: 'Injected Foreign Contact' },
            ],
          },
          {
            id: 'admin-1',
            organizationId: 'org-uuid',
            roles: ['CEO_ADMIN'],
            permissions: ['*'],
          } as CurrentUserPayload,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockContactRepository.remove).not.toHaveBeenCalled();
      expect(mockCustomerRepository.save).not.toHaveBeenCalled();
    });

    it('validates and normalizes phone and email on update, and updates displayCode with mandatory reason', async () => {
      mockCustomerRepository.findOne.mockResolvedValue({
        ...mockCustomer,
        code: 'IMP-5F656CB4',
        displayCode: 'IMP-5F656CB4',
      });
      mockCustomerRepository.save.mockImplementation((c) => Promise.resolve(c));

      await expect(
        service.update('org-uuid', 'cust-uuid', {
          phone: 'invalid-phone-abc',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.update('org-uuid', 'cust-uuid', {
          email: 'not-an-email',
        }),
      ).rejects.toThrow(BadRequestException);

      const updatedContact = await service.update('org-uuid', 'cust-uuid', {
        phone: '+84 912 345 678',
        email: '  KimChi@Example.COM ',
        address: '   ',
        taxCode: '',
        dateOfBirth: '',
      });
      expect(updatedContact.phone).toBe('0912345678');
      expect(updatedContact.email).toBe('kimchi@example.com');
      expect(updatedContact.address).toBeNull();
      expect(updatedContact.taxCode).toBeNull();
      expect(updatedContact.dateOfBirth).toBeNull();

      const updatedCode = await service.updateDisplayCode(
        'org-uuid',
        'cust-uuid',
        {
          displayCode: 'kh-kim-chi-01',
          reason: 'Chuẩn hóa mã khách hàng VIP',
        },
      );
      expect(updatedCode.code).toBe('IMP-5F656CB4');
      expect(updatedCode.displayCode).toBe('KH-KIM-CHI-01');

      mockCustomerRepository.save.mockRejectedValueOnce({
        driverError: {
          code: '23505',
          constraint: 'idx_customers_org_display_code_partial',
        },
      });
      await expect(
        service.updateDisplayCode('org-uuid', 'cust-uuid', {
          displayCode: 'KH-DUPLICATE-01',
          reason: 'Kiểm tra xung đột 23505',
        }),
      ).rejects.toThrow(ConflictException);

      await expect(
        service.update('org-uuid', 'cust-uuid', {
          code: 'KH-MUTATED-99',
        }),
      ).rejects.toThrow(BadRequestException);

      const idempotentSameCode = await service.update('org-uuid', 'cust-uuid', {
        code: ' imp-5f656cb4 ',
        displayName: 'Kim Chi VIP',
      });
      expect(idempotentSameCode.code).toBe('IMP-5F656CB4');

      mockCustomerRepository.findOne.mockResolvedValueOnce({
        ...mockCustomer,
        code: 'IMP-5F656CB4',
        displayCode: 'IMP-5F656CB4',
        version: 2,
      });
      await expect(
        service.updateDisplayCode('org-uuid', 'cust-uuid', {
          displayCode: 'KH-STALE-VERSION',
          reason: 'Kiểm tra xung đột version',
          version: 1,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });
});
