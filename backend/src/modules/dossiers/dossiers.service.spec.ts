import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  DataSource,
  OptimisticLockVersionMismatchError,
  Repository,
} from 'typeorm';
import { DossiersService } from './dossiers.service';
import { Dossier } from './entities/dossier.entity';
import { Comment } from './entities/comment.entity';
import { Payment } from './entities/payment.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { Customer } from '../customers/entities/customer.entity';
import { User } from '../users/entities/user.entity';
import { BusinessLine } from '../master-data/entities/business-line.entity';
import { MarketType } from '../master-data/entities/market-type.entity';
import { CustomerAccessPolicyService } from '../customers/customer-access-policy.service';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { QueryDossierDto } from './dto/query-dossier.dto';
import { CreateDossierDto } from './dto/create-dossier.dto';
import { UpdateDossierDto } from './dto/update-dossier.dto';
import { CreateCommentDto } from './dto/create-comment.dto';
import { QueryCommentDto } from './dto/query-comment.dto';
import { DossierStatus, PaymentStatus } from '../../common/enums';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditAction } from '../audit-logs/audit-event.constants';
import { AuditLog } from '../audit-logs/entities/audit-log.entity';
import { DossierAccessPolicyService } from './dossier-access-policy.service';
import { QueryArchivedDossierDto } from './dto/query-archived-dossier.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { createMockSelectQueryBuilder } from '../../common/testing/typeorm-test-adapters';

describe('DossiersService', () => {
  let service: DossiersService;
  let repository: jest.Mocked<Repository<Dossier>>;
  let commentRepository: jest.Mocked<Repository<Comment>>;
  let customerRepository: jest.Mocked<Repository<Customer>>;

  const mockUserPayload = {
    id: 'user-uuid',
    organizationId: 'org-uuid',
    permissions: [
      'dossier.view.all',
      'dossier.create',
      'dossier.update',
      'customer.view',
    ],
    roles: [],
  } as unknown as CurrentUserPayload;

  const mockDossier = {
    id: 'dossier-uuid',
    code: 'HS001',
    name: 'VIP Tour',
    organizationId: 'org-uuid',
    salesUserId: 'user-uuid',
    status: DossierStatus.DRAFT,
  } as unknown as Dossier;

  const mockQueryBuilder = createMockSelectQueryBuilder();

  const mockDossierRepository = {
    createQueryBuilder: jest.fn(() => mockQueryBuilder),
    findOne: jest.fn(),
    create: jest.fn((dto) => dto),
    save: jest.fn(),
    softRemove: jest.fn(),
  };

  const mockCommentRepository = {
    createQueryBuilder: jest.fn(() => mockQueryBuilder),
    findOne: jest.fn(),
    create: jest.fn((dto) => dto),
    save: jest.fn(),
  };

  const mockCustomerRepository = {
    findOne: jest.fn(),
  };

  const mockPaymentRepository = {
    find: jest.fn(),
  };

  const mockAuditLogRepository = {
    find: jest.fn().mockResolvedValue([]),
  };

  const mockBusinessLineRepository = {
    findOne: jest.fn().mockResolvedValue({ id: 'bl-uuid', status: 'ACTIVE' }),
  };

  const mockMarketTypeRepository = {
    findOne: jest.fn().mockResolvedValue({ id: 'mt-uuid', status: 'ACTIVE' }),
  };

  const mockUserRepository = {
    find: jest.fn().mockResolvedValue([{ id: mockUserPayload.id }]),
    findOne: jest.fn(),
  };

  const mockEntityManager = {
    find: jest.fn(),
    findOne: jest.fn(),
    softRemove: jest.fn(),
    recover: jest.fn(
      async (entityOrTarget, entities) => entities || entityOrTarget,
    ),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    createQueryBuilder: jest.fn(() => mockQueryBuilder),
    getRepository: jest.fn((entity: any) => {
      if (entity === Customer) return mockCustomerRepository;
      if (entity === User) return mockUserRepository;
      if (entity === Payment) return mockPaymentRepository;
      if (entity === AuditLog) return mockAuditLogRepository;
      if (entity === BusinessLine) return mockBusinessLineRepository;
      if (entity === MarketType) return mockMarketTypeRepository;
      return mockDossierRepository;
    }),
  };

  const mockDataSource = {
    transaction: jest.fn(async (cb: any) => cb(mockEntityManager)),
    getRepository: jest.fn((entity: any) => {
      if (entity === Payment) return mockPaymentRepository;
      if (entity === AuditLog) return mockAuditLogRepository;
      if (entity === BusinessLine) return mockBusinessLineRepository;
      if (entity === MarketType) return mockMarketTypeRepository;
      return mockDossierRepository;
    }),
  };

  const mockAuditLogsService = {
    record: jest.fn().mockResolvedValue(undefined),
  };

  const mockNotificationsService = {
    notify: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    mockCustomerRepository.findOne.mockResolvedValue({
      id: 'cust-uuid',
      organizationId: 'org-uuid',
      assignedSalesId: 'user-uuid',
    });
    mockBusinessLineRepository.findOne.mockResolvedValue({
      id: 'bl-uuid',
      status: 'ACTIVE',
    });
    mockMarketTypeRepository.findOne.mockResolvedValue({
      id: 'mt-uuid',
      status: 'ACTIVE',
    });
    mockPaymentRepository.find.mockResolvedValue([]);
    mockQueryBuilder.getOne.mockReset();
    mockQueryBuilder.getOne.mockImplementation(async () =>
      mockDossierRepository.findOne(),
    );
    mockEntityManager.find.mockResolvedValue([]);
    mockEntityManager.softRemove.mockImplementation(
      async (entityOrTarget, entities) => entities || entityOrTarget,
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DossiersService,
        DossierAccessPolicyService,
        CustomerAccessPolicyService,
        {
          provide: getRepositoryToken(Dossier),
          useValue: mockDossierRepository,
        },
        {
          provide: getRepositoryToken(Comment),
          useValue: mockCommentRepository,
        },
        {
          provide: getRepositoryToken(Customer),
          useValue: mockCustomerRepository,
        },
        {
          provide: getRepositoryToken(Payment),
          useValue: mockPaymentRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepository,
        },
        {
          provide: AuditLogsService,
          useValue: mockAuditLogsService,
        },
        {
          provide: NotificationsService,
          useValue: mockNotificationsService,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
      ],
    }).compile();

    service = module.get<DossiersService>(DossiersService);
    repository = module.get(getRepositoryToken(Dossier));
    commentRepository = module.get(getRepositoryToken(Comment));
    customerRepository = module.get(getRepositoryToken(Customer));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('PDF director signature', () => {
    it('uses the signed-in CEO profile for a dossier PDF', async () => {
      mockUserRepository.findOne.mockResolvedValueOnce({
        fullName: 'Nguyễn Viết Trãi',
      });

      const director = await service['findReportDirector']('org-uuid', {
        ...mockUserPayload,
        roles: ['CEO_ADMIN'],
      });

      expect(director?.fullName).toBe('Nguyễn Viết Trãi');
      expect(mockUserRepository.findOne).toHaveBeenCalledWith({
        where: {
          id: 'user-uuid',
          organizationId: 'org-uuid',
          status: 'ACTIVE',
        },
        select: { id: true, fullName: true },
      });
    });

    it('uses the active company CEO profile for the organization', async () => {
      mockUserRepository.findOne.mockResolvedValueOnce({ fullName: 'Trần Minh Anh' });

      const director = await service['findReportDirector']('org-uuid');

      expect(director?.fullName).toBe('Trần Minh Anh');
      expect(mockUserRepository.findOne).toHaveBeenCalledTimes(1);
      expect(mockUserRepository.findOne).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'org-uuid',
          status: 'ACTIVE',
          roles: { code: 'CEO_ADMIN', organizationId: 'org-uuid' },
          id: expect.objectContaining({ type: 'raw' }),
        }),
      }));
    });

    it('falls back to an account with both roles when no separate CEO exists', async () => {
      mockUserRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ fullName: 'Lê Minh' });

      expect((await service['findReportDirector']('org-uuid'))?.fullName).toBe('Lê Minh');
      expect(mockUserRepository.findOne).toHaveBeenCalledTimes(2);
    });
  });

  describe('findAll', () => {
    it('should return a paginated list of dossiers', async () => {
      const mockDossiers = [mockDossier];
      mockQueryBuilder.getManyAndCount.mockResolvedValue([mockDossiers, 1]);

      const queryDto: QueryDossierDto = {
        page: 1,
        limit: 20,
        search: 'VIP',
        status: DossierStatus.DRAFT,
      };

      const result = await service.findAll(mockUserPayload, queryDto);

      expect(repository.createQueryBuilder).toHaveBeenCalledWith('dossier');
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        '(dossier.code ILIKE :search OR dossier.displayCode ILIKE :search OR dossier.name ILIKE :search OR dossier.route ILIKE :search OR customer.code ILIKE :search OR customer.displayCode ILIKE :search OR customer.displayName ILIKE :search OR customer.phone ILIKE :search OR customer.email ILIKE :search)',
        { search: '%VIP%' },
      );
      expect(result).toEqual({
        data: mockDossiers,
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });
    });

    it('should combine own and team visibility filters for a team-scoped user', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
      const teamUser = {
        ...mockUserPayload,
        id: 'team-user-uuid',
        departmentId: 'department-uuid',
        permissions: ['dossier.view.team'],
      } as unknown as CurrentUserPayload;

      await service.findAll(teamUser, { page: 1, limit: 20 });

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('salesUser.departmentId'),
        { departmentId: 'department-uuid' },
      );
    });

    it('should hydrate hasPayments accurately using non-cancelled positive payments', async () => {
      const paidDossier = { ...mockDossier, id: 'dos-paid' };
      const cancelledOnlyDossier = { ...mockDossier, id: 'dos-cancelled' };
      mockQueryBuilder.getManyAndCount.mockResolvedValue([
        [paidDossier, cancelledOnlyDossier],
        2,
      ]);
      mockPaymentRepository.find.mockResolvedValueOnce([
        { dossierId: 'dos-paid', amount: 1500000, status: PaymentStatus.PAID },
        {
          dossierId: 'dos-cancelled',
          amount: 2000000,
          status: PaymentStatus.CANCELLED,
        },
      ]);

      const result = await service.findAll(mockUserPayload, {
        page: 1,
        limit: 20,
      });

      expect((result.data[0] as any).hasPayments).toBe(true);
      expect((result.data[1] as any).hasPayments).toBe(false);
    });

    it('should filter by multiple statuses, schedule window overlap, and unscheduledOnly while keeping org & visibility scope', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findAll(mockUserPayload, {
        page: 1,
        limit: 100,
        statuses: [DossierStatus.COMPLETED, DossierStatus.LOCKED],
        scheduleFrom: '2026-12-01',
        scheduleTo: '2026-12-31',
      });

      expect(mockQueryBuilder.where).toHaveBeenCalledWith(
        'dossier.organizationId = :organizationId',
        { organizationId: 'org-uuid' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.status IN (:...statuses)',
        { statuses: [DossierStatus.COMPLETED, DossierStatus.LOCKED] },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.startDate IS NOT NULL AND dossier.startDate <= :scheduleTo AND COALESCE(dossier.endDate, dossier.startDate) >= :scheduleFrom',
        { scheduleFrom: '2026-12-01', scheduleTo: '2026-12-31' },
      );

      jest.clearAllMocks();
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findAll(mockUserPayload, {
        page: 1,
        limit: 50,
        statuses: [DossierStatus.COMPLETED, DossierStatus.LOCKED],
        unscheduledOnly: true,
        scheduleFrom: '2026-12-01',
        scheduleTo: '2026-12-31',
      });

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.startDate IS NULL',
      );
      expect(mockQueryBuilder.andWhere).not.toHaveBeenCalledWith(
        expect.stringContaining('dossier.startDate <= :scheduleTo'),
        expect.anything(),
      );
    });

    it('starts the summary while the page query is still running', async () => {
      let resolvePage!: (value: [Dossier[], number]) => void;
      const listQb = createMockSelectQueryBuilder({
        getManyAndCount: jest.fn(
          () =>
            new Promise<[Dossier[], number]>((resolve) => {
              resolvePage = resolve;
            }),
        ),
      });
      const summaryQb = createMockSelectQueryBuilder({
        getRawOne: jest.fn().mockResolvedValue({ total: '0' }),
      });
      (repository.createQueryBuilder as jest.Mock)
        .mockReturnValueOnce(listQb)
        .mockReturnValueOnce(summaryQb);

      const result = service.findAll(mockUserPayload, { page: 1, limit: 10 });
      expect(summaryQb.getRawOne).toHaveBeenCalled();
      resolvePage([[], 0]);
      await expect(result).resolves.toMatchObject({
        data: [],
        meta: { total: 0 },
      });
    });

    it('should return scoped meta.summary respecting visibility scope, filters, and non-deleted dossiers', async () => {
      const summaryQb = createMockSelectQueryBuilder({
        getRawOne: jest.fn().mockResolvedValue({
          total: '18',
          waiting: '9',
          approved: '6',
          needsChanges: '3',
        }),
      });
      const listQb = createMockSelectQueryBuilder({
        getManyAndCount: jest.fn().mockResolvedValue([[mockDossier], 18]),
      });

      (repository.createQueryBuilder as jest.Mock)
        .mockReturnValueOnce(listQb)
        .mockReturnValueOnce(summaryQb);

      const salesUser = {
        ...mockUserPayload,
        id: 'sales-scoped-1',
        permissions: ['dossier.view.own'],
        roles: ['SALES'],
      };

      const result = await service.findAll(salesUser, {
        page: 1,
        limit: 10,
        search: 'VIP',
        status: DossierStatus.APPROVED,
      });

      expect(summaryQb.where).toHaveBeenCalledWith(
        'dossier.organizationId = :organizationId',
        { organizationId: 'org-uuid' },
      );
      expect(summaryQb.andWhere).toHaveBeenCalledWith(
        'dossier.deletedAt IS NULL',
      );
      expect(summaryQb.andWhere).not.toHaveBeenCalledWith(
        'dossier.status = :status',
        expect.anything(),
      );
      expect(summaryQb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('dossier.salesUserId = :userId'),
        { userId: 'sales-scoped-1' },
      );
      expect(summaryQb.andWhere).toHaveBeenCalledWith(
        '(dossier.code ILIKE :search OR dossier.displayCode ILIKE :search OR dossier.name ILIKE :search OR dossier.route ILIKE :search OR customer.code ILIKE :search OR customer.displayCode ILIKE :search OR customer.displayName ILIKE :search OR customer.phone ILIKE :search OR customer.email ILIKE :search)',
        { search: '%VIP%' },
      );
      expect((result.meta as any).summary).toEqual({
        total: 18,
        waiting: 9,
        approved: 6,
        needsChanges: 3,
      });
    });

    it('should parse comma-separated statuses and boolean strings in QueryDossierDto cleanly', async () => {
      const dto = plainToInstance(QueryDossierDto, {
        statuses: 'completed, locked',
        scheduleFrom: '2026-12-01',
        scheduleTo: '2027-01-03',
        unscheduledOnly: 'true',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
      expect(dto.statuses).toEqual([
        DossierStatus.COMPLETED,
        DossierStatus.LOCKED,
      ]);
      expect(dto.unscheduledOnly).toBe(true);

      const invalidDto = plainToInstance(QueryDossierDto, {
        statuses: 'COMPLETED,INVALID_STATUS',
        scheduleFrom: '02/12/2026',
      });
      const invalidErrors = await validate(invalidDto);
      expect(invalidErrors.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('findOne', () => {
    it('should return dossier detail when found and authorized', async () => {
      repository.findOne.mockResolvedValue(mockDossier);

      const result = await service.findOne(mockUserPayload, 'dossier-uuid');

      expect(repository.findOne).toHaveBeenCalledWith({
        where: { id: 'dossier-uuid', organizationId: 'org-uuid' },
        relations: {
          customer: true,
          businessLine: true,
          marketType: true,
          salesUser: true,
          operatorUser: true,
          estimates: true,
        },
      });
      expect(result).toEqual(mockDossier);
    });

    it('should remove passwordHash from assigned users in the response', async () => {
      const dossierWithUsers = {
        ...mockDossier,
        salesUser: {
          id: 'sales-id',
          organizationId: 'org-uuid',
          fullName: 'Sales',
          passwordHash: 'secret',
        },
        operatorUser: {
          id: 'operator-id',
          organizationId: 'org-uuid',
          fullName: 'Operator',
          passwordHash: 'secret',
        },
      } as unknown as Dossier;
      repository.findOne.mockResolvedValue(dossierWithUsers);

      const result = await service.findOne(mockUserPayload, 'dossier-uuid');

      expect((result.salesUser as any).passwordHash).toBeUndefined();
      expect((result.operatorUser as any).passwordHash).toBeUndefined();
    });

    it('should reject a user who has update permission but no dossier view scope', async () => {
      repository.findOne.mockResolvedValue(mockDossier);
      const updateOnlyUser = {
        ...mockUserPayload,
        permissions: ['dossier.update'],
      };

      await expect(
        service.findOne(updateOnlyUser, 'dossier-uuid'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException if dossier is not found', async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(mockUserPayload, 'non-existent-uuid'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create and save a new dossier with status DRAFT', async () => {
      const createDto: CreateDossierDto = {
        code: 'HS001',
        name: 'VIP Tour',
        customerId: 'cust-uuid',
        businessLineName: 'VÉ LẺ',
        marketTypeName: 'INBOUND',
      };

      repository.findOne.mockResolvedValue(null);
      repository.save.mockResolvedValue({
        id: 'new-uuid',
        ...createDto,
        status: DossierStatus.DRAFT,
      } as any);

      const result = await service.create(mockUserPayload, createDto);

      expect(repository.findOne).toHaveBeenCalledWith({
        where: { code: 'HS001', organizationId: 'org-uuid' },
      });
      expect(repository.create).toHaveBeenCalled();
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          businessLineName: 'VÉ LẺ',
          marketTypeName: 'INBOUND',
        }),
      );
      expect(repository.create).not.toHaveBeenCalledWith(
        expect.objectContaining({ customerName: expect.anything() }),
      );
      expect(repository.save).toHaveBeenCalled();
      expect(result.status).toEqual(DossierStatus.DRAFT);
    });

    it('should throw ConflictException if dossier code already exists', async () => {
      const createDto: CreateDossierDto = {
        code: 'HS001',
        name: 'VIP Tour',
        customerId: 'cust-uuid',
      };

      repository.findOne.mockResolvedValue(mockDossier);

      await expect(service.create(mockUserPayload, createDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw BadRequestException if customerId does not belong to organization on create', async () => {
      const createDto: CreateDossierDto = {
        code: 'HS002',
        name: 'Another Tour',
        customerId: 'cross-org-customer-id',
      };

      repository.findOne.mockResolvedValue(null);
      mockCustomerRepository.findOne.mockResolvedValue(null); // not found in org

      await expect(service.create(mockUserPayload, createDto)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockCustomerRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'cross-org-customer-id', organizationId: 'org-uuid' },
      });
    });

    it('rejects create when Sales assigns another rep private customer outside CustomerAccessPolicy scope', async () => {
      const salesUser = {
        ...mockUserPayload,
        id: 'sales-a',
        roles: ['SALES'],
        permissions: ['dossier.create', 'customer.view'],
      };
      repository.findOne.mockResolvedValue(null);
      mockCustomerRepository.findOne.mockResolvedValueOnce({
        id: 'private-cust-b',
        organizationId: 'org-uuid',
        assignedSalesId: 'sales-b',
      });

      await expect(
        service.create(salesUser, {
          code: 'HS-PRIV',
          name: 'Private Cust Dossier',
          customerId: 'private-cust-b',
        }),
      ).rejects.toThrow();
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('rejects create when businessLineId or marketTypeId is invalid or inactive', async () => {
      repository.findOne.mockResolvedValue(null);
      mockBusinessLineRepository.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create(mockUserPayload, {
          code: 'HS-BAD-BL',
          name: 'Invalid BL',
          customerId: 'cust-uuid',
          businessLineId: 'non-existent-bl',
        }),
      ).rejects.toThrow(BadRequestException);

      mockMarketTypeRepository.findOne.mockResolvedValueOnce(null);
      await expect(
        service.create(mockUserPayload, {
          code: 'HS-BAD-MT',
          name: 'Invalid MT',
          customerId: 'cust-uuid',
          marketTypeId: 'non-existent-mt',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('should throw BadRequestException if attempting to mutate immutable system code', async () => {
      repository.findOne.mockResolvedValueOnce(mockDossier);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...mockDossier });

      const updateDto: UpdateDossierDto = { code: 'HS_DUPLICATE' };

      await expect(
        service.update(mockUserPayload, 'dossier-uuid', updateDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow idempotent update when code equals current system code and sync catalog names on ID change', async () => {
      const existingDossier = {
        ...mockDossier,
        businessLineId: 'bl-old',
        businessLineName: 'Old Line',
        marketTypeId: 'mt-old',
        marketTypeName: 'Old Market',
      } as unknown as Dossier;
      repository.findOne.mockResolvedValue(existingDossier);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...existingDossier });
      mockBusinessLineRepository.findOne.mockResolvedValueOnce({
        id: 'bl-new',
        name: 'MICE Doanh Nghiệp',
        status: 'ACTIVE',
      });
      mockMarketTypeRepository.findOne.mockResolvedValueOnce({
        id: 'mt-new',
        name: 'Outbound Châu Âu',
        status: 'ACTIVE',
      });
      repository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const updated = await service.update(mockUserPayload, 'dossier-uuid', {
        code: ' hs001 ',
        businessLineId: 'bl-new',
        marketTypeId: 'mt-new',
      });

      expect(updated.code).toBe('HS001');
      expect(updated.businessLineName).toBe('MICE Doanh Nghiệp');
      expect(updated.marketTypeName).toBe('Outbound Châu Âu');

      const clearedInput = {
        ...existingDossier,
        businessLineId: 'bl-new',
        businessLineName: 'MICE Doanh Nghiệp',
        marketTypeId: 'mt-new',
        marketTypeName: 'Outbound Châu Âu',
      } as unknown as Dossier;
      repository.findOne.mockResolvedValueOnce(clearedInput);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...clearedInput });

      const cleared = await service.update(mockUserPayload, 'dossier-uuid', {
        businessLineId: null as unknown as string,
        marketTypeId: null as unknown as string,
      });
      expect(cleared.businessLineName).toBeNull();
      expect(cleared.marketTypeName).toBeNull();
    });

    it('should throw BadRequestException if updated customerId does not belong to organization', async () => {
      repository.findOne.mockResolvedValue(mockDossier);
      mockCustomerRepository.findOne.mockResolvedValue(null);

      const updateDto: UpdateDossierDto = {
        customerId: 'cross-org-customer-id',
      };

      await expect(
        service.update(mockUserPayload, 'dossier-uuid', updateDto),
      ).rejects.toThrow(BadRequestException);
      expect(mockCustomerRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'cross-org-customer-id', organizationId: 'org-uuid' },
      });
    });

    it('should throw BadRequestException if attempting to mutate status via generic update (Ticket 05)', async () => {
      repository.findOne.mockResolvedValue(mockDossier); // starts in DRAFT

      const updateDto: UpdateDossierDto = { status: DossierStatus.APPROVED };

      await expect(
        service.update(mockUserPayload, 'dossier-uuid', updateDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should update properties successfully when status is not mutated', async () => {
      const activeDossier = {
        ...mockDossier,
        status: DossierStatus.DRAFT,
      };

      repository.findOne.mockResolvedValue(activeDossier);
      repository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const updateDto: UpdateDossierDto = {
        name: 'VIP Tour Updated',
        businessLineName: 'SỰ KIỆN',
        marketTypeName: 'INBOUND',
      };

      const result = await service.update(
        mockUserPayload,
        'dossier-uuid',
        updateDto,
      );

      expect(repository.save).toHaveBeenCalled();
      expect(result.name).toEqual('VIP Tour Updated');
      expect(result.businessLineName).toEqual('SỰ KIỆN');
      expect(result.marketTypeName).toEqual('INBOUND');
      expect(result.status).toEqual(DossierStatus.DRAFT);
    });

    it('notifies newly assigned Sales/Operator and deduplicates when same user receives both roles', async () => {
      const ceoUser = {
        ...mockUserPayload,
        id: 'ceo-uuid',
        fullName: 'CEO Admin',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      };
      const existingDossier = {
        ...mockDossier,
        salesUserId: 'old-sales',
        operatorUserId: 'old-operator',
      } as unknown as Dossier;

      repository.findOne.mockResolvedValueOnce(existingDossier);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...existingDossier });
      mockUserRepository.find.mockResolvedValueOnce([{ id: 'dual-assignee' }]);
      repository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      await service.update(ceoUser, 'dossier-uuid', {
        salesUserId: 'dual-assignee',
        operatorUserId: 'dual-assignee',
      });

      expect(mockNotificationsService.notify).toHaveBeenCalledTimes(1);
      expect(mockNotificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-uuid',
          userId: 'dual-assignee',
          type: 'DOSSIER',
          linkUrl: '/dossiers/dossier-uuid',
          content: expect.stringContaining('Sales & Điều hành'),
          metadata: expect.objectContaining({
            action: 'ASSIGNED',
            assignedRoles: ['SALES', 'OPERATOR'],
          }),
        }),
      );
    });

    it('throws 409 ConflictException when update submits a stale version', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        version: 4,
      });

      await expect(
        service.update(mockUserPayload, 'dossier-uuid', {
          name: 'Stale Name',
          version: 3,
        }),
      ).rejects.toThrow(ConflictException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('maps OptimisticLockVersionMismatchError on save to 409 ConflictException', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        version: 2,
      });
      repository.save.mockRejectedValue(
        new OptimisticLockVersionMismatchError('Dossier', 2, 3),
      );

      await expect(
        service.update(mockUserPayload, 'dossier-uuid', {
          name: 'Concurrent Name',
          version: 2,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('allows CEO override to set revenueRecognitionDate automatically on an unscheduled COMPLETED dossier', async () => {
      const ceoUser = {
        ...mockUserPayload,
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      };
      const completedNoDates = {
        ...mockDossier,
        status: DossierStatus.COMPLETED,
        startDate: null,
        endDate: null,
        revenueRecognitionDate: null,
      } as unknown as Dossier;

      repository.findOne.mockResolvedValue(completedNoDates);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...completedNoDates });
      repository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const result = await service.update(ceoUser, 'dossier-uuid', {
        startDate: '2026-12-02',
        endDate: '2026-12-15',
      });

      expect(result.startDate).toBe('2026-12-02');
      expect(result.endDate).toBe('2026-12-15');
      expect(result.revenueRecognitionDate).toBe('2026-12-15');
    });

    it('allows CEO override to sync revenueRecognitionDate when schedule changes unless custom override was set', async () => {
      const ceoUser = {
        ...mockUserPayload,
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      };
      const dossierWithDefaultRecog = {
        ...mockDossier,
        status: DossierStatus.COMPLETED,
        startDate: '2026-12-01',
        endDate: '2026-12-05',
        revenueRecognitionDate: '2026-12-05',
      } as unknown as Dossier;

      repository.findOne.mockResolvedValue(dossierWithDefaultRecog);
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...dossierWithDefaultRecog,
      });
      repository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const synced = await service.update(ceoUser, 'dossier-uuid', {
        startDate: '2026-12-10',
        endDate: '2026-12-20',
      });
      expect(synced.revenueRecognitionDate).toBe('2026-12-20');

      const dossierWithCustomRecog = {
        ...mockDossier,
        status: DossierStatus.COMPLETED,
        startDate: '2026-12-01',
        endDate: '2026-12-05',
        revenueRecognitionDate: '2026-12-31',
      } as unknown as Dossier;

      repository.findOne.mockResolvedValue(dossierWithCustomRecog);
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...dossierWithCustomRecog,
      });

      const preserved = await service.update(ceoUser, 'dossier-uuid', {
        startDate: '2026-12-10',
        endDate: '2026-12-20',
      });
      expect(preserved.revenueRecognitionDate).toBe('2026-12-31');
    });

    it.each(['APPROVED', 'COMPLETED'])(
      'forbids non-CEO from mutating sensitive fields on post-review %s dossier',
      async (postReviewStatus) => {
        const postReviewDossier = {
          ...mockDossier,
          status: postReviewStatus as DossierStatus,
          customerId: 'cust-uuid',
          salesUserId: 'user-uuid',
          operatorUserId: 'op-uuid',
          startDate: '2026-12-01',
          endDate: '2026-12-05',
          revenueRecognitionDate: '2026-12-05',
        } as unknown as Dossier;

        repository.findOne.mockResolvedValue(postReviewDossier);
        mockQueryBuilder.getOne.mockResolvedValue({ ...postReviewDossier });

        await expect(
          service.update(mockUserPayload, 'dossier-uuid', {
            revenueRecognitionDate: '2026-11-01',
          }),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          service.update(mockUserPayload, 'dossier-uuid', {
            startDate: '2026-12-03',
          }),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          service.update(mockUserPayload, 'dossier-uuid', {
            customerId: 'cust-2',
          }),
        ).rejects.toThrow(ForbiddenException);

        // Non-CEO with DIRECTOR / ADMIN / dossier.manage.all must NOT bypass CEO post-review lock
        await expect(
          service.update(
            {
              ...mockUserPayload,
              id: 'director-user',
              roles: ['DIRECTOR'],
              permissions: ['dossier.manage.all'],
            },
            'dossier-uuid',
            { revenueRecognitionDate: '2026-11-01' },
          ),
        ).rejects.toThrow(ForbiddenException);
      },
    );

    it('normalizes Date instances cleanly in hasDateFieldChanged on post-review dossiers', async () => {
      const postReviewWithDateInstances = {
        ...mockDossier,
        status: DossierStatus.APPROVED,
        customerId: 'cust-uuid',
        salesUserId: 'user-uuid',
        operatorUserId: 'op-uuid',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-05T00:00:00.000Z'),
        revenueRecognitionDate: new Date('2026-12-05T00:00:00.000Z'),
      } as unknown as Dossier;

      repository.findOne.mockResolvedValue(postReviewWithDateInstances);
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...postReviewWithDateInstances,
      });
      repository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      // Re-sending identical ISO date strings while editing non-sensitive name must succeed
      const unchangedResult = await service.update(
        mockUserPayload,
        'dossier-uuid',
        {
          name: 'Updated note only',
          startDate: '2026-12-01',
          endDate: '2026-12-05',
          revenueRecognitionDate: '2026-12-05',
        },
      );
      expect(unchangedResult.name).toBe('Updated note only');

      // Changing date compared against Date instance must reject for non-CEO
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...postReviewWithDateInstances,
      });
      await expect(
        service.update(mockUserPayload, 'dossier-uuid', {
          startDate: '2026-12-02',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects schedule update when endDate is earlier than startDate or dossier is LOCKED', async () => {
      const ceoUser = {
        ...mockUserPayload,
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      };
      const activeDossier = {
        ...mockDossier,
        status: DossierStatus.COMPLETED,
      };
      repository.findOne.mockResolvedValue(activeDossier);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...activeDossier });

      await expect(
        service.update(ceoUser, 'dossier-uuid', {
          startDate: '2026-12-15',
          endDate: '2026-12-02',
        }),
      ).rejects.toThrow(BadRequestException);

      const lockedDossier = {
        ...mockDossier,
        status: DossierStatus.LOCKED,
      };
      repository.findOne.mockResolvedValue(lockedDossier);

      await expect(
        service.update(mockUserPayload, 'dossier-uuid', {
          startDate: '2026-12-02',
          endDate: '2026-12-15',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('remove', () => {
    it('should allow owner to delete draft dossier and record audit log', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.DRAFT,
        salesUserId: mockUserPayload.id,
      });

      await service.remove(mockUserPayload, 'dossier-uuid', 'Xóa nháp');

      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Dossier,
        expect.objectContaining({ id: 'dossier-uuid' }),
      );
      expect(mockAuditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.DOSSIER_DELETED,
          entityId: 'dossier-uuid',
          beforeData: expect.objectContaining({
            deletionReason: 'Xóa nháp',
          }),
        }),
      );
    });

    it('should allow owner or operator to delete NEED_CHANGES dossier', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.NEED_CHANGES,
        salesUserId: mockUserPayload.id,
      });

      await service.remove(
        mockUserPayload,
        'dossier-uuid',
        'Xóa hồ sơ cần chỉnh sửa',
      );

      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Dossier,
        expect.objectContaining({ id: 'dossier-uuid' }),
      );
    });

    it('should allow owner to delete CANCELLED dossier', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.CANCELLED,
        salesUserId: mockUserPayload.id,
      });

      await service.remove(mockUserPayload, 'dossier-uuid', 'Xóa hồ sơ đã hủy');

      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Dossier,
        expect.objectContaining({ id: 'dossier-uuid' }),
      );
    });

    it('should allow operator to delete draft dossier', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.DRAFT,
        salesUserId: 'another-sales-id',
      });
      const operatorPayload = {
        ...mockUserPayload,
        id: 'operator-user-id',
        roles: ['OPERATOR'],
      };

      await service.remove(
        operatorPayload,
        'dossier-uuid',
        'Điều hành dọn dẹp nháp',
      );

      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Dossier,
        expect.objectContaining({ id: 'dossier-uuid' }),
      );
    });

    it('should block deletion and throw ConflictException if dossier has actual collected payments', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.DRAFT,
        salesUserId: mockUserPayload.id,
      });
      mockEntityManager.find.mockResolvedValueOnce([
        {
          id: 'pay-1',
          dossierId: 'dossier-uuid',
          amount: 5000000,
          status: PaymentStatus.PAID,
        },
      ]);

      await expect(
        service.remove(mockUserPayload, 'dossier-uuid'),
      ).rejects.toThrow(ConflictException);
      expect(mockEntityManager.softRemove).not.toHaveBeenCalled();
    });

    it('should allow deletion if existing payments are CANCELLED', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.DRAFT,
        salesUserId: mockUserPayload.id,
      });
      mockEntityManager.find.mockImplementation(async (entity) => {
        if (entity === Payment) {
          return [
            {
              id: 'pay-cancelled',
              dossierId: 'dossier-uuid',
              amount: 5000000,
              status: PaymentStatus.CANCELLED,
            },
          ];
        }
        return [];
      });

      await service.remove(mockUserPayload, 'dossier-uuid');

      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Dossier,
        expect.objectContaining({ id: 'dossier-uuid' }),
      );
    });

    it('should throw BadRequestException if non-admin tries to delete APPROVED dossier', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.APPROVED,
        salesUserId: mockUserPayload.id,
      });

      await expect(
        service.remove(
          { ...mockUserPayload, roles: ['SALES'] },
          'dossier-uuid',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if non-admin tries to delete COMPLETED dossier', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.COMPLETED,
        salesUserId: mockUserPayload.id,
      });

      await expect(
        service.remove(
          { ...mockUserPayload, roles: ['OPERATOR'] },
          'dossier-uuid',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow CEO_ADMIN to delete APPROVED or COMPLETED dossier when no payments exist', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.COMPLETED,
        salesUserId: 'another-user',
      });
      const ceoPayload = {
        ...mockUserPayload,
        id: 'ceo-user',
        roles: ['CEO_ADMIN'],
      };

      await service.remove(ceoPayload, 'dossier-uuid', 'Dọn dẹp hồ sơ test');

      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Dossier,
        expect.objectContaining({ id: 'dossier-uuid' }),
      );
    });

    it('should throw BadRequestException if non-executive user tries to delete LOCKED dossier', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.LOCKED,
        salesUserId: mockUserPayload.id,
      });

      await expect(
        service.remove(
          { ...mockUserPayload, roles: ['SALES'] },
          'dossier-uuid',
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.remove(
          { ...mockUserPayload, roles: ['OPERATOR'] },
          'dossier-uuid',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow CEO_ADMIN to delete LOCKED dossier when no payments exist', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.LOCKED,
        salesUserId: 'another-user',
      });
      const ceoPayload = {
        ...mockUserPayload,
        id: 'ceo-user',
        roles: ['CEO_ADMIN'],
      };

      await service.remove(
        ceoPayload,
        'dossier-uuid',
        'Dọn dẹp hồ sơ khóa chưa phát sinh thu',
      );

      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Dossier,
        expect.objectContaining({ id: 'dossier-uuid' }),
      );
    });

    it('should block CEO_ADMIN from deleting LOCKED dossier and throw ConflictException if real payments exist', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.LOCKED,
        salesUserId: 'another-user',
      });
      mockEntityManager.find.mockResolvedValueOnce([
        {
          id: 'pay-locked-1',
          dossierId: 'dossier-uuid',
          amount: 2500000,
          status: PaymentStatus.PAID,
        },
      ]);

      await expect(
        service.remove(
          { ...mockUserPayload, id: 'ceo-user', roles: ['CEO_ADMIN'] },
          'dossier-uuid',
          'Thử xóa hồ sơ khóa đã thu tiền',
        ),
      ).rejects.toThrow(ConflictException);
      expect(mockEntityManager.softRemove).not.toHaveBeenCalled();
    });

    it('should allow SUPER_ADMIN to delete LOCKED dossier when no payments exist', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.LOCKED,
        salesUserId: 'another-user',
      });
      const superAdminPayload = {
        ...mockUserPayload,
        id: 'super-admin',
        roles: ['SUPER_ADMIN'],
      };

      await service.remove(superAdminPayload, 'dossier-uuid');

      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Dossier,
        expect.objectContaining({ id: 'dossier-uuid' }),
      );
    });

    it('should throw ForbiddenException if regular sales user tries to delete another sales user draft dossier', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.DRAFT,
        salesUserId: 'other-sales-user',
        createdBy: 'other-sales-user',
      });

      await expect(
        service.remove(
          { ...mockUserPayload, id: 'different-sales-user', roles: ['SALES'] },
          'dossier-uuid',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should cascade softRemove to associated child estimates within the database transaction', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.DRAFT,
        salesUserId: mockUserPayload.id,
      });
      const mockEstimates = [
        { id: 'est-1', dossierId: 'dossier-uuid', versionNo: 1 },
        { id: 'est-2', dossierId: 'dossier-uuid', versionNo: 2 },
      ];
      mockEntityManager.find.mockImplementation(async (entity) => {
        if (entity === Estimate) {
          return mockEstimates;
        }
        if (entity === Payment) {
          return [];
        }
        return [];
      });

      await service.remove(mockUserPayload, 'dossier-uuid');

      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Estimate,
        mockEstimates,
      );
      expect(mockEntityManager.softRemove).toHaveBeenCalledWith(
        Dossier,
        expect.objectContaining({ id: 'dossier-uuid' }),
      );
    });
  });

  describe('findComments (API-COMMENT-001)', () => {
    it('should return comments with sanitized user details', async () => {
      repository.findOne.mockResolvedValue(mockDossier);
      const mockComments = [
        {
          id: 'comment-1',
          content: 'Hello, this is a note.',
          user: { id: 'u1', fullName: 'Nguyen A', passwordHash: 'secret' },
        },
      ];
      mockQueryBuilder.getMany.mockResolvedValue(mockComments);

      const result = await service.findComments(
        mockUserPayload,
        'dossier-uuid',
      );

      expect(commentRepository.createQueryBuilder).toHaveBeenCalledWith(
        'comment',
      );
      expect(result.data).toHaveLength(1);
      expect((result.data[0].user as any).passwordHash).toBeUndefined();
    });

    it('should apply pagination and search when queryDto is provided', async () => {
      repository.findOne.mockResolvedValue(mockDossier);
      const mockComments = [
        {
          id: 'comment-1',
          content: 'Hello search',
          user: { id: 'u1', fullName: 'Nguyen A' },
        },
      ];
      mockQueryBuilder.getManyAndCount.mockResolvedValue([mockComments, 1]);

      const queryDto: QueryCommentDto = {
        page: 1,
        pageSize: 10,
        search: 'Hello',
      };

      const result = await service.findComments(
        mockUserPayload,
        'dossier-uuid',
        queryDto,
      );

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'comment.content ILIKE :search',
        { search: '%Hello%' },
      );
      expect(result.data).toHaveLength(1);
      expect(result.meta).toEqual({
        page: 1,
        pageSize: 10,
        total: 1,
        totalPages: 1,
      });
    });
  });

  describe('createComment (API-COMMENT-002)', () => {
    it('should create and return comment with sanitized user details', async () => {
      repository.findOne.mockResolvedValue(mockDossier);
      const savedComment = {
        id: 'new-comm-uuid',
        content: 'Bình luận thử nghiệm',
        dossierId: 'dossier-uuid',
        organizationId: 'org-uuid',
      };
      commentRepository.save.mockResolvedValue(savedComment as any);
      commentRepository.findOne.mockResolvedValue({
        ...savedComment,
        user: {
          id: 'user-uuid',
          fullName: 'Test User',
          passwordHash: 'secret123',
          refreshTokenHash: 'refreshSecret',
        },
      } as any);

      const createDto: CreateCommentDto = {
        content: 'Bình luận thử nghiệm',
      };

      const result = await service.createComment(
        mockUserPayload,
        'dossier-uuid',
        createDto,
      );

      expect(commentRepository.create).toHaveBeenCalled();
      expect(commentRepository.save).toHaveBeenCalled();
      expect(result.data.id).toEqual('new-comm-uuid');
      expect((result.data.user as any).passwordHash).toBeUndefined();
      expect((result.data.user as any).refreshTokenHash).toBeUndefined();
    });

    it('should create reply comment when valid parentId is provided', async () => {
      repository.findOne.mockResolvedValue(mockDossier);
      const parentComment = {
        id: 'parent-comm-uuid',
        content: 'Parent comment',
        dossierId: 'dossier-uuid',
        organizationId: 'org-uuid',
      };
      commentRepository.findOne
        .mockResolvedValueOnce(parentComment as any) // check parentId
        .mockResolvedValueOnce({
          id: 'child-comm-uuid',
          content: 'Child comment',
          parentId: 'parent-comm-uuid',
        } as any); // fetch with user

      commentRepository.save.mockResolvedValue({
        id: 'child-comm-uuid',
        parentId: 'parent-comm-uuid',
      } as any);

      const createDto: CreateCommentDto = {
        content: 'Child comment',
        parentId: 'parent-comm-uuid',
      };

      const result = await service.createComment(
        mockUserPayload,
        'dossier-uuid',
        createDto,
      );

      expect(commentRepository.findOne).toHaveBeenCalledWith({
        where: {
          id: 'parent-comm-uuid',
          dossierId: 'dossier-uuid',
          organizationId: 'org-uuid',
        },
      });
      expect(result.data.id).toEqual('child-comm-uuid');
    });

    it('should throw BadRequestException if dossier is LOCKED', async () => {
      repository.findOne.mockResolvedValue({
        ...mockDossier,
        status: DossierStatus.LOCKED,
      });

      const createDto: CreateCommentDto = {
        content: 'Test on locked dossier',
      };

      await expect(
        service.createComment(mockUserPayload, 'dossier-uuid', createDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if parent comment is not found', async () => {
      repository.findOne.mockResolvedValue(mockDossier);
      commentRepository.findOne.mockResolvedValue(null);

      const createDto: CreateCommentDto = {
        content: 'Test reply',
        parentId: 'non-existent-parent',
      };

      await expect(
        service.createComment(mockUserPayload, 'dossier-uuid', createDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should reject a comment containing only whitespace', async () => {
      repository.findOne.mockResolvedValue(mockDossier);

      await expect(
        service.createComment(mockUserPayload, 'dossier-uuid', {
          content: '   ',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(commentRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('findArchived', () => {
    it('should return paginated archived dossiers enriched with deletedByUser and deletionReason', async () => {
      const archivedDossier = {
        ...mockDossier,
        id: 'archived-id-1',
        deletedAt: new Date(),
      };
      mockQueryBuilder.getManyAndCount.mockResolvedValue([
        [archivedDossier],
        1,
      ]);
      mockAuditLogRepository.find.mockResolvedValue([
        {
          entityId: 'archived-id-1',
          actor: {
            id: 'admin-id',
            fullName: 'Admin User',
            employeeCode: 'EMP001',
          },
          beforeData: { deletionReason: 'Hủy kế hoạch đoàn' },
        },
      ]);

      const result = await service.findArchived(
        mockUserPayload,
        new QueryArchivedDossierDto(),
      );

      expect(mockQueryBuilder.withDeleted).toHaveBeenCalled();
      expect(mockQueryBuilder.where).toHaveBeenCalledWith(
        'dossier.organizationId = :organizationId',
        { organizationId: 'org-uuid' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.deletedAt IS NOT NULL',
      );
      expect(result.data).toHaveLength(1);
      expect((result.data[0] as any).deletionReason).toBe('Hủy kế hoạch đoàn');
      expect((result.data[0] as any).deletedByUser.fullName).toBe('Admin User');
    });

    it('should strictly limit Sales user to only their own deleted dossiers', async () => {
      const salesUser = {
        id: 'sales-1',
        organizationId: 'org-uuid',
        roles: ['SALES'],
        permissions: ['dossier.view.own'],
      } as unknown as CurrentUserPayload;
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findArchived(salesUser, new QueryArchivedDossierDto());

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        '((dossier.salesUserId = :userId OR dossier.operatorUserId = :userId OR dossier.createdBy = :userId))',
        { userId: 'sales-1' },
      );
    });

    it('should apply status, salesUserId and search filters when provided', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
      const queryDto: QueryArchivedDossierDto = {
        page: 1,
        limit: 10,
        status: DossierStatus.DRAFT,
        salesUserId: 'sales-uuid',
        departureDateFrom: '2026-12-01',
        departureDateTo: '2026-12-31',
        search: 'Hà Nội',
      };

      await service.findArchived(mockUserPayload, queryDto);

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.status = :status',
        { status: DossierStatus.DRAFT },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.salesUserId = :salesUserId',
        { salesUserId: 'sales-uuid' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.startDate >= :departureDateFrom',
        { departureDateFrom: '2026-12-01' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'dossier.startDate <= :departureDateTo',
        { departureDateTo: '2026-12-31' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('dossier.code ILIKE :search'),
        { search: '%Hà Nội%' },
      );
    });
  });

  describe('restore', () => {
    it('should throw NotFoundException if deleted dossier is not found', async () => {
      mockQueryBuilder.getOne.mockResolvedValue(null);

      await expect(
        service.restore(mockUserPayload, 'non-existent-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException (anti-enumeration) if Sales tries to restore another sales user dossier', async () => {
      const salesUser = {
        id: 'sales-user-1',
        organizationId: 'org-uuid',
        roles: ['SALES'],
        permissions: ['dossier.update', 'dossier.view.own'],
      } as unknown as CurrentUserPayload;
      mockQueryBuilder.getOne.mockResolvedValue({
        ...mockDossier,
        id: 'dossier-other-sales',
        salesUserId: 'sales-user-2',
        createdBy: 'sales-user-2',
        deletedAt: new Date(),
        status: DossierStatus.DRAFT,
      });

      await expect(
        service.restore(salesUser, 'dossier-other-sales'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException if Sales tries to restore non-DRAFT dossier', async () => {
      const salesUser = {
        id: 'sales-user-1',
        organizationId: 'org-uuid',
        roles: ['SALES'],
        permissions: ['dossier.update', 'dossier.view.own'],
      } as unknown as CurrentUserPayload;
      mockQueryBuilder.getOne.mockResolvedValue({
        ...mockDossier,
        id: 'dossier-approved',
        salesUserId: 'sales-user-1',
        createdBy: 'sales-user-1',
        deletedAt: new Date(),
        status: DossierStatus.APPROVED,
      });

      await expect(
        service.restore(salesUser, 'dossier-approved'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow Sales to restore own draft dossier and cascade recover child estimates', async () => {
      const salesUser = {
        id: 'sales-user-1',
        organizationId: 'org-uuid',
        roles: ['SALES'],
        permissions: ['dossier.update', 'dossier.view.own'],
      } as unknown as CurrentUserPayload;
      const softDeletedDossier = {
        ...mockDossier,
        id: 'dossier-to-restore',
        code: 'TOUR-SG-01',
        salesUserId: 'sales-user-1',
        createdBy: 'sales-user-1',
        deletedAt: new Date(),
        status: DossierStatus.DRAFT,
      };
      mockQueryBuilder.getOne.mockResolvedValue(softDeletedDossier);
      mockEntityManager.findOne.mockResolvedValue(null); // No collision
      mockQueryBuilder.getMany.mockResolvedValue([
        { id: 'est-1', deletedAt: new Date() },
      ]);
      repository.findOne.mockResolvedValue(softDeletedDossier);

      const result = await service.restore(salesUser, 'dossier-to-restore');

      expect(mockEntityManager.recover).toHaveBeenCalledWith(
        Estimate,
        expect.arrayContaining([expect.objectContaining({ id: 'est-1' })]),
      );
      expect(mockEntityManager.recover).toHaveBeenCalledWith(
        Dossier,
        softDeletedDossier,
      );
      expect(mockAuditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.DOSSIER_RESTORED,
          entityId: 'dossier-to-restore',
        }),
      );
      expect(result).toBeDefined();
    });

    it('should resolve code collision by appending -RESTORED suffix if code is occupied by an active dossier', async () => {
      const adminUser = {
        id: 'ceo-user-1',
        organizationId: 'org-uuid',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      } as unknown as CurrentUserPayload;
      const softDeletedDossier = {
        ...mockDossier,
        id: 'dossier-colliding',
        code: 'TOUR-HA-NOI',
        deletedAt: new Date(),
        status: DossierStatus.APPROVED,
      };
      mockQueryBuilder.getOne.mockResolvedValue(softDeletedDossier);
      mockEntityManager.findOne
        .mockResolvedValueOnce({ id: 'active-other-id', code: 'TOUR-HA-NOI' })
        .mockResolvedValueOnce(null);

      mockQueryBuilder.getMany.mockResolvedValue([]);
      repository.findOne.mockResolvedValue(softDeletedDossier);

      await service.restore(adminUser, 'dossier-colliding');

      expect(mockEntityManager.update).toHaveBeenCalledWith(
        Dossier,
        { id: 'dossier-colliding' },
        { code: 'TOUR-HA-NOI-RESTORED' },
      );
    });
  });

  describe('purge', () => {
    it('should throw NotFoundException if dossier not found in trash', async () => {
      mockQueryBuilder.getOne.mockResolvedValue(null);

      await expect(
        service.purge(mockUserPayload, 'non-existent-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException if non-admin user attempts to purge', async () => {
      const operatorUser = {
        id: 'op-1',
        organizationId: 'org-uuid',
        roles: ['OPERATOR'],
        permissions: ['dossier.delete'],
      } as unknown as CurrentUserPayload;
      mockQueryBuilder.getOne.mockResolvedValue({
        ...mockDossier,
        id: 'dossier-trash-1',
        deletedAt: new Date(),
      });

      await expect(
        service.purge(operatorUser, 'dossier-trash-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw ConflictException if dossier has real non-cancelled payments', async () => {
      const adminUser = {
        id: 'admin-1',
        organizationId: 'org-uuid',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      } as unknown as CurrentUserPayload;
      mockQueryBuilder.getOne.mockResolvedValue({
        ...mockDossier,
        id: 'dossier-with-payment',
        deletedAt: new Date(),
      });
      mockPaymentRepository.find.mockResolvedValue([
        { id: 'pay-1', status: PaymentStatus.PAID, amount: 5000000 },
      ]);

      await expect(
        service.purge(adminUser, 'dossier-with-payment'),
      ).rejects.toThrow(ConflictException);
    });

    it('should permanently hard-delete dossier and child records when user is CEO_ADMIN', async () => {
      const adminUser = {
        id: 'admin-1',
        organizationId: 'org-uuid',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      } as unknown as CurrentUserPayload;
      const dossierToPurge = {
        ...mockDossier,
        id: 'dossier-clean-purge',
        deletedAt: new Date(),
      };
      mockQueryBuilder.getOne.mockResolvedValue(dossierToPurge);
      mockPaymentRepository.find.mockResolvedValue([]);

      await service.purge(adminUser, 'dossier-clean-purge');

      expect(mockEntityManager.delete).toHaveBeenCalledWith(Dossier, {
        id: 'dossier-clean-purge',
        organizationId: 'org-uuid',
      });
      expect(mockEntityManager.delete).toHaveBeenCalledWith(Estimate, {
        dossierId: 'dossier-clean-purge',
        organizationId: 'org-uuid',
      });
      expect(mockAuditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.DOSSIER_PURGED,
          entityId: 'dossier-clean-purge',
        }),
      );
    });
  });

  describe('updateDisplayCode', () => {
    it('allows authorized owner to update displayCode even when dossier is APPROVED, keeping system code immutable', async () => {
      const approvedDossier = {
        ...mockDossier,
        code: 'IMP-203696',
        displayCode: 'IMP-203696',
        status: DossierStatus.APPROVED,
        version: 2,
      } as unknown as Dossier;

      repository.findOne
        .mockResolvedValueOnce(approvedDossier)
        .mockResolvedValueOnce({
          ...approvedDossier,
          displayCode: '203696-MINH-HUY',
        });
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...approvedDossier });
      repository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const updated = await service.updateDisplayCode(
        mockUserPayload,
        'dossier-uuid',
        {
          displayCode: ' 203696-minh-huy ',
          reason: 'Chốt mã hợp đồng theo yêu cầu kế toán',
          version: 2,
        },
      );

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'IMP-203696',
          displayCode: '203696-MINH-HUY',
        }),
      );
      expect(updated.code).toBe('IMP-203696');
      expect(updated.displayCode).toBe('203696-MINH-HUY');
    });

    it('rejects displayCode change when dossier is LOCKED or reason is missing', async () => {
      const lockedDossier = {
        ...mockDossier,
        status: DossierStatus.LOCKED,
      };
      repository.findOne.mockResolvedValueOnce(lockedDossier);

      await expect(
        service.updateDisplayCode(mockUserPayload, 'dossier-uuid', {
          displayCode: '203696-MINH-HUY',
          reason: 'Test reason',
        }),
      ).rejects.toThrow(BadRequestException);

      repository.findOne.mockResolvedValueOnce({ ...mockDossier });
      await expect(
        service.updateDisplayCode(mockUserPayload, 'dossier-uuid', {
          displayCode: '203696-MINH-HUY',
          reason: '  ',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException when version shifts before lock or PostgreSQL raises 23505 on display_code', async () => {
      repository.findOne.mockResolvedValueOnce({
        ...mockDossier,
        version: 1,
      });
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...mockDossier,
        version: 2,
      });

      await expect(
        service.updateDisplayCode(mockUserPayload, 'dossier-uuid', {
          displayCode: '203696-MINH-HUY',
          reason: 'Kiểm tra race version khi bỏ qua dto.version',
        }),
      ).rejects.toThrow(ConflictException);

      repository.findOne.mockResolvedValueOnce({
        ...mockDossier,
        version: 3,
      });
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...mockDossier,
        version: 3,
      });
      repository.save.mockRejectedValueOnce({
        driverError: {
          code: '23505',
          constraint: 'idx_dossiers_org_display_code_partial',
        },
      });

      await expect(
        service.updateDisplayCode(mockUserPayload, 'dossier-uuid', {
          displayCode: '203696-CONFLICT',
          reason: 'Kiểm tra trùng unique index 23505',
          version: 3,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('restore displayCode collision', () => {
    it('deduplicates dossier.displayCode when restoring a soft-deleted dossier whose displayCode collides with an active dossier', async () => {
      const deletedDossier = {
        ...mockDossier,
        id: 'dossier-restored-1',
        code: 'IMP-ORIG',
        displayCode: '203696-MINH-HUY',
        deletedAt: new Date(),
      } as unknown as Dossier;
      const adminUser = {
        id: 'admin-1',
        organizationId: 'org-uuid',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      } as unknown as CurrentUserPayload;

      mockQueryBuilder.getOne
        .mockResolvedValueOnce(deletedDossier)
        .mockResolvedValueOnce({
          ...deletedDossier,
          deletedAt: null,
        });
      mockEntityManager.findOne
        .mockResolvedValueOnce(null) // active code collision
        .mockResolvedValueOnce({ id: 'other-active-dossier' }) // active displayCode collision
        .mockResolvedValueOnce(null); // suffixed displayCode is free
      mockEntityManager.find.mockResolvedValueOnce([]);

      await service.restore(adminUser, 'dossier-restored-1');

      expect(mockEntityManager.update).toHaveBeenCalledWith(
        Dossier,
        { id: 'dossier-restored-1' },
        {
          displayCode: expect.stringMatching(/^203696-MINH-HUY-\d{4}$/),
        },
      );
      expect(mockEntityManager.recover).toHaveBeenCalled();
    });
  });

  describe('dossier operational note (Mức B)', () => {
    it('trims and persists dossier.note on APPROVED dossiers for operators, records audit snapshot, and normalizes blank notes to null', async () => {
      const operatorUser = {
        id: 'operator-1',
        organizationId: 'org-uuid',
        roles: ['OPERATOR'],
        permissions: ['dossier.view.all', 'dossier.update'],
      } as unknown as CurrentUserPayload;

      const approvedDossier = {
        ...mockDossier,
        status: DossierStatus.APPROVED,
        operatorUserId: 'operator-1',
        version: 2,
        note: null,
      } as unknown as Dossier;

      repository.findOne.mockResolvedValueOnce(approvedDossier);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...approvedDossier });
      repository.save.mockImplementationOnce(async (entity: any) => ({
        ...entity,
        version: 3,
      }));

      const saved = await service.update(operatorUser, 'dossier-uuid', {
        note: '  Khách ăn chay, đã chốt cọc xe 7 chỗ.  ',
        version: 2,
      } as UpdateDossierDto);

      expect(saved.note).toBe('Khách ăn chay, đã chốt cọc xe 7 chỗ.');
      expect(mockAuditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.DOSSIER_UPDATED,
          beforeData: expect.objectContaining({ note: null }),
          afterData: expect.objectContaining({
            note: 'Khách ăn chay, đã chốt cọc xe 7 chỗ.',
          }),
        }),
      );

      // Clearing note via whitespace string stores null
      repository.findOne.mockResolvedValueOnce({
        ...approvedDossier,
        note: 'Ghi chú cũ',
        version: 3,
      });
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...approvedDossier,
        note: 'Ghi chú cũ',
        version: 3,
      });
      repository.save.mockImplementationOnce(async (entity: any) => ({
        ...entity,
        version: 4,
      }));

      const cleared = await service.update(operatorUser, 'dossier-uuid', {
        note: '   ',
        version: 3,
      } as UpdateDossierDto);

      expect(cleared.note).toBeNull();
    });

    it('normalizes note on create and validates UpdateDossierDto.note (string, null, empty, maxLength)', async () => {
      repository.findOne.mockResolvedValueOnce(null);
      mockCustomerRepository.findOne.mockResolvedValueOnce({
        id: 'cust-1',
        organizationId: 'org-uuid',
      });
      repository.save.mockImplementationOnce(async (entity: any) => ({
        id: 'dos-new',
        ...entity,
      }));

      const created = await service.create(mockUserPayload, {
        code: 'HS-NOTE-01',
        name: 'Tour Note Test',
        customerId: 'cust-1',
        note: '  Ưu tiên phòng tầng cao  ',
      } as CreateDossierDto);

      expect(created.note).toBe('Ưu tiên phòng tầng cao');

      const validDto = plainToInstance(UpdateDossierDto, {
        note: 'Đã xác nhận xe đón sân bay',
      });
      expect(await validate(validDto)).toHaveLength(0);

      const emptyDto = plainToInstance(UpdateDossierDto, {
        note: '',
      });
      expect(await validate(emptyDto)).toHaveLength(0);

      const nullDto = plainToInstance(UpdateDossierDto, {
        note: null,
      });
      expect(await validate(nullDto)).toHaveLength(0);

      const tooLongDto = plainToInstance(UpdateDossierDto, {
        note: 'a'.repeat(2001),
      });
      const errors = await validate(tooLongDto);
      expect(errors.some((e) => e.property === 'note')).toBe(true);
    });

    it('validates QueryDossierDto.salesUserId as UUID and normalizes empty strings to undefined', async () => {
      const validQuery = plainToInstance(QueryDossierDto, {
        salesUserId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
      });
      expect(await validate(validQuery)).toHaveLength(0);

      const blankQuery = plainToInstance(QueryDossierDto, {
        salesUserId: '   ',
      });
      expect(blankQuery.salesUserId).toBeUndefined();
      expect(await validate(blankQuery)).toHaveLength(0);

      const invalidQuery = plainToInstance(QueryDossierDto, {
        salesUserId: 'not-a-uuid',
      });
      const errors = await validate(invalidQuery);
      expect(errors.some((e) => e.property === 'salesUserId')).toBe(true);
    });
  });
});
