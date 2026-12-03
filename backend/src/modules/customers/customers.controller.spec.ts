import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerActivitiesService } from './customer-activities.service';
import { QueryCustomerDto } from './dto/query-customer.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CreateContactDto } from './dto/create-contact.dto';
import { UpdateContactDto } from './dto/update-contact.dto';
import { QueryDossierDto } from '../dossiers/dto/query-dossier.dto';
import { CustomerType } from '../../common/enums';
import { QueryCustomerActivityDto } from './dto/query-customer-activity.dto';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';

describe('CustomersController', () => {
  let controller: CustomersController;
  let service: CustomersService;

  const mockCustomersService = {
    findAll: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    createContact: jest.fn(),
    updateContact: jest.fn(),
    removeContact: jest.fn(),
    findCustomerDossiers: jest.fn(),
  };

  const mockCustomerActivitiesService = {
    findByCustomer: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [
        {
          provide: CustomersService,
          useValue: mockCustomersService,
        },
        {
          provide: CustomerActivitiesService,
          useValue: mockCustomerActivitiesService,
        },
      ],
    }).compile();

    controller = module.get<CustomersController>(CustomersController);
    service = module.get<CustomersService>(CustomersService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should forward authenticated user context to service.findAll and return pagination response', async () => {
      const mockResult = {
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      };
      mockCustomersService.findAll.mockResolvedValue(mockResult);

      const user = {
        id: 'sales-uuid-1',
        organizationId: 'org-uuid',
        roles: ['SALES'],
        permissions: ['customer.manage'],
      } as CurrentUserPayload;
      const queryDto: QueryCustomerDto = { page: 1, limit: 20 };
      const result = await controller.findAll(user, queryDto);

      expect(service.findAll).toHaveBeenCalledWith(
        'org-uuid',
        queryDto,
        user,
      );
      expect(result).toEqual(mockResult);
    });
  });

  const mockUser = {
    id: 'user-uuid',
    organizationId: 'org-uuid',
    roles: ['SALES'],
    permissions: ['customer.manage'],
  } as CurrentUserPayload;

  describe('findOne', () => {
    it('should forward user context and return a single customer profile by ID', async () => {
      const mockCustomer = { id: 'cust-uuid', displayName: 'Customer A' };
      mockCustomersService.findOne.mockResolvedValue(mockCustomer);

      const result = await controller.findOne(mockUser, 'cust-uuid');

      expect(service.findOne).toHaveBeenCalledWith(
        'org-uuid',
        'cust-uuid',
        mockUser,
      );
      expect(result).toEqual(mockCustomer);
    });
  });

  describe('create', () => {
    it('should call service.create and return the new customer', async () => {
      const createDto: CreateCustomerDto = {
        code: 'KH001',
        customerType: CustomerType.INDIVIDUAL,
        displayName: 'New Customer',
      };
      const mockCustomer = { id: 'cust-uuid', ...createDto };
      mockCustomersService.create.mockResolvedValue(mockCustomer);

      const result = await controller.create('org-uuid', createDto);

      expect(service.create).toHaveBeenCalledWith('org-uuid', createDto);
      expect(result).toEqual(mockCustomer);
    });
  });

  describe('update', () => {
    it('should forward user context to service.update and return the updated customer', async () => {
      const updateDto: UpdateCustomerDto = { displayName: 'Updated Name' };
      const mockCustomer = {
        id: 'cust-uuid',
        code: 'KH001',
        displayName: 'Updated Name',
      };
      mockCustomersService.update.mockResolvedValue(mockCustomer);

      const result = await controller.update(
        mockUser,
        'cust-uuid',
        updateDto,
      );

      expect(service.update).toHaveBeenCalledWith(
        'org-uuid',
        'cust-uuid',
        updateDto,
        mockUser,
      );
      expect(result).toEqual(mockCustomer);
    });
  });

  describe('remove', () => {
    it('should call service.remove', async () => {
      mockCustomersService.remove.mockResolvedValue(undefined);

      await controller.remove('org-uuid', 'cust-uuid');

      expect(service.remove).toHaveBeenCalledWith('org-uuid', 'cust-uuid');
    });
  });

  describe('createContact (API-CONTACT-002)', () => {
    it('should forward user context to service.createContact', async () => {
      const dto: CreateContactDto = { name: 'Nguyen Van B' };
      const expectedResult = { data: { id: 'contact-uuid', ...dto } };
      mockCustomersService.createContact.mockResolvedValue(expectedResult);

      const result = await controller.createContact(
        mockUser,
        'cust-uuid',
        dto,
      );

      expect(service.createContact).toHaveBeenCalledWith(
        'org-uuid',
        'cust-uuid',
        dto,
        mockUser,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('updateContact (API-CONTACT-003)', () => {
    it('should forward user context to service.updateContact', async () => {
      const dto: UpdateContactDto = { name: 'Updated Contact' };
      const expectedResult = { data: { id: 'contact-uuid', ...dto } };
      mockCustomersService.updateContact.mockResolvedValue(expectedResult);

      const result = await controller.updateContact(
        mockUser,
        'cust-uuid',
        'contact-uuid',
        dto,
      );

      expect(service.updateContact).toHaveBeenCalledWith(
        'org-uuid',
        'cust-uuid',
        'contact-uuid',
        dto,
        mockUser,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('removeContact (API-CONTACT-004)', () => {
    it('should forward user context to service.removeContact', async () => {
      const expectedResult = { message: 'Success', data: { deleted: true } };
      mockCustomersService.removeContact.mockResolvedValue(expectedResult);

      const result = await controller.removeContact(
        mockUser,
        'cust-uuid',
        'contact-uuid',
      );

      expect(service.removeContact).toHaveBeenCalledWith(
        'org-uuid',
        'cust-uuid',
        'contact-uuid',
        mockUser,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('findCustomerDossiers (API-CONTACT-005)', () => {
    it('should call service.findCustomerDossiers', async () => {
      const queryDto: QueryDossierDto = { page: 1, limit: 20 };
      const expectedResult = {
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      };
      mockCustomersService.findCustomerDossiers.mockResolvedValue(
        expectedResult,
      );

      const result = await controller.findCustomerDossiers(
        mockUser,
        'cust-uuid',
        queryDto,
      );

      expect(service.findCustomerDossiers).toHaveBeenCalledWith(
        'org-uuid',
        'cust-uuid',
        queryDto,
        mockUser,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('findCustomerActivities (API-CUSTOMER-006)', () => {
    it('should call the activity service with user, tenant, and customer scope', async () => {
      const queryDto: QueryCustomerActivityDto = { page: 1, limit: 20 };
      const expectedResult = {
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      };
      mockCustomerActivitiesService.findByCustomer.mockResolvedValue(
        expectedResult,
      );

      const result = await controller.findCustomerActivities(
        mockUser,
        'cust-uuid',
        queryDto,
      );

      expect(mockCustomerActivitiesService.findByCustomer).toHaveBeenCalledWith(
        'org-uuid',
        'cust-uuid',
        queryDto,
        mockUser,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('read permission checks across customer endpoints', () => {
    const readOnlyUser: CurrentUserPayload = {
      id: 'viewer-1',
      organizationId: 'org-uuid',
      employeeCode: 'ACC-01',
      fullName: 'Read Only Accountant',
      email: 'accountant@skylux.vn',
      roles: ['ACCOUNTANT'],
      permissions: ['customer.view.all'],
    };

    const unauthorizedUser: CurrentUserPayload = {
      id: 'unauth-1',
      organizationId: 'org-uuid',
      employeeCode: 'VIEW-01',
      fullName: 'Unauthorized Viewer',
      email: 'viewer@skylux.vn',
      roles: ['VIEWER'],
      permissions: [],
    };

    it('allows users with customer.view.all (without customer.manage) on all GET endpoints', async () => {
      mockCustomersService.findAll.mockResolvedValue({ data: [], meta: { total: 0 } });
      mockCustomersService.findOne.mockResolvedValue({ id: 'cust-uuid' });
      mockCustomersService.findCustomerDossiers.mockResolvedValue({ data: [], meta: { total: 0 } });
      mockCustomerActivitiesService.findByCustomer.mockResolvedValue({ data: [], meta: { total: 0 } });

      await controller.findAll(readOnlyUser, { page: 1, limit: 20 });
      await controller.findOne(readOnlyUser, 'cust-uuid');
      await controller.findCustomerDossiers(readOnlyUser, 'cust-uuid', { page: 1, limit: 20 });
      await controller.findCustomerActivities(readOnlyUser, 'cust-uuid', { page: 1, limit: 20 });

      expect(service.findAll).toHaveBeenCalledWith('org-uuid', { page: 1, limit: 20 }, readOnlyUser);
      expect(service.findOne).toHaveBeenCalledWith('org-uuid', 'cust-uuid', readOnlyUser);
      expect(service.findCustomerDossiers).toHaveBeenCalledWith(
        'org-uuid',
        'cust-uuid',
        { page: 1, limit: 20 },
        readOnlyUser,
      );
      expect(mockCustomerActivitiesService.findByCustomer).toHaveBeenCalledWith(
        'org-uuid',
        'cust-uuid',
        { page: 1, limit: 20 },
        readOnlyUser,
      );
    });

    it('rejects users without customer read permissions with ForbiddenException', async () => {
      await expect(
        controller.findAll(unauthorizedUser, { page: 1, limit: 20 }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        controller.findOne(unauthorizedUser, 'cust-uuid'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        controller.findCustomerDossiers(unauthorizedUser, 'cust-uuid', { page: 1, limit: 20 }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        controller.findCustomerActivities(unauthorizedUser, 'cust-uuid', { page: 1, limit: 20 }),
      ).rejects.toThrow(ForbiddenException);

      expect(service.findAll).not.toHaveBeenCalled();
      expect(service.findOne).not.toHaveBeenCalled();
      expect(service.findCustomerDossiers).not.toHaveBeenCalled();
      expect(mockCustomerActivitiesService.findByCustomer).not.toHaveBeenCalled();
    });
  });
});
