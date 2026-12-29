import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { SuppliersService } from './suppliers.service';
import { Supplier } from './entities/supplier.entity';
import { SupplierType } from './entities/supplier-type.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { User } from '../users/entities/user.entity';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { QuerySupplierDto } from './dto/query-supplier.dto';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { DossierStatus } from '../../common/enums';

describe('SuppliersService', () => {
  let service: SuppliersService;
  let supplierRepository: jest.Mocked<Repository<Supplier>>;
  let supplierTypeRepository: jest.Mocked<Repository<SupplierType>>;
  let estimateCostLineRepository: jest.Mocked<Repository<EstimateCostLine>>;

  const mockUserPayload = {
    id: 'user-uuid',
    organizationId: 'org-uuid',
    permissions: ['supplier.manage', 'dossier.view.all'],
    roles: ['OPERATOR'],
  } as unknown as CurrentUserPayload;

  const mockSupplier = {
    id: 'sup-uuid',
    code: 'SUP001',
    name: 'ABC Supplier',
    organizationId: 'org-uuid',
    status: 'ACTIVE',
    supplierTypeId: 'st-uuid',
  } as unknown as Supplier;

  const mockSupplierType = {
    id: 'st-uuid',
    code: 'HOTEL',
    name: 'Khách sạn',
  } as unknown as SupplierType;

  const mockQueryBuilder = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn(),
  };

  const resolveRepo = (target: any) => {
    if (target === Supplier) return mockSupplierRepository;
    if (target === SupplierType) return mockSupplierTypeRepository;
    return mockSupplierRepository;
  };

  const mockTransactionalManager = {
    getRepository: jest.fn((target: any) => resolveRepo(target)),
  };

  const mockSupplierRepository = {
    createQueryBuilder: jest.fn(() => mockQueryBuilder),
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((dto) => dto),
    save: jest.fn(),
    softRemove: jest.fn(),
    manager: {
      transaction: jest.fn((cb) => cb(mockTransactionalManager)),
      getRepository: jest.fn((target: any) => resolveRepo(target)),
    },
  };

  const mockSupplierTypeRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((dto) => dto),
    save: jest.fn(),
  };

  const mockCostLineQB = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    setParameters: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    addGroupBy: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    offset: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([]),
    getRawOne: jest.fn().mockResolvedValue({ totalAmount: 0, count: '0' }),
  };

  const mockEstimateCostLineRepository = {
    count: jest.fn(),
    createQueryBuilder: jest.fn().mockReturnValue(mockCostLineQB),
  };

  const mockUserRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SuppliersService,
        FinancialReadModelService,
        DossierAccessPolicyService,
        {
          provide: getRepositoryToken(Estimate),
          useValue: { createQueryBuilder: jest.fn() },
        },
        {
          provide: getRepositoryToken(EstimateRevenueLine),
          useValue: { createQueryBuilder: jest.fn() },
        },
        {
          provide: getRepositoryToken(Dossier),
          useValue: { createQueryBuilder: jest.fn() },
        },
        {
          provide: getRepositoryToken(Supplier),
          useValue: mockSupplierRepository,
        },
        {
          provide: getRepositoryToken(SupplierType),
          useValue: mockSupplierTypeRepository,
        },
        {
          provide: getRepositoryToken(EstimateCostLine),
          useValue: mockEstimateCostLineRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepository,
        },
      ],
    }).compile();

    service = module.get<SuppliersService>(SuppliersService);
    supplierRepository = module.get(getRepositoryToken(Supplier));
    supplierTypeRepository = module.get(getRepositoryToken(SupplierType));
    estimateCostLineRepository = module.get(
      getRepositoryToken(EstimateCostLine),
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return a paginated list of suppliers filtered by tenant', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[mockSupplier], 1]);

      const result = await service.findAll(
        mockUserPayload,
        new QuerySupplierDto(),
      );

      expect(supplierRepository.createQueryBuilder).toHaveBeenCalledWith(
        'supplier',
      );
      expect(mockQueryBuilder.where).toHaveBeenCalledWith(
        'supplier.organizationId = :organizationId',
        { organizationId: 'org-uuid' },
      );
      expect(result).toEqual({
        data: [mockSupplier],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });
    });

    it('should filter by search, status, and supplierTypeId', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[mockSupplier], 1]);

      const queryDto: QuerySupplierDto = {
        page: 2,
        limit: 10,
        pageSize: 10,
        search: 'ABC',
        status: 'ACTIVE',
        supplierTypeId: 'st-uuid',
      };

      const result = await service.findAll(mockUserPayload, queryDto);

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'supplier.status = :status',
        { status: 'ACTIVE' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'supplier.supplierTypeId = :supplierTypeId',
        { supplierTypeId: 'st-uuid' },
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        '(supplier.code ILIKE :keyword OR supplier.name ILIKE :keyword OR supplier.phone ILIKE :keyword OR supplier.email ILIKE :keyword OR supplier.taxCode ILIKE :keyword OR supplier.contactName ILIKE :keyword)',
        { keyword: '%ABC%' },
      );
      expect(result.meta.page).toEqual(2);
      expect(result.meta.pageSize).toEqual(10);
    });

    it('should aggregate totalAmount from completed/locked dossiers for suppliers in current page', async () => {
      mockCostLineQB.getRawMany.mockResolvedValueOnce([
        { supplierId: 'sup-uuid', totalAmount: '15000000.00' },
      ]);

      mockQueryBuilder.getManyAndCount.mockResolvedValue([
        [{ ...mockSupplier }],
        1,
      ]);

      const result = await service.findAll(
        mockUserPayload,
        new QuerySupplierDto(),
      );

      expect(
        mockEstimateCostLineRepository.createQueryBuilder,
      ).toHaveBeenCalledWith('line');
      expect(mockCostLineQB.setParameters).toHaveBeenCalledWith(
        expect.objectContaining({
          countableStatuses: [DossierStatus.COMPLETED, DossierStatus.LOCKED],
        }),
      );
      expect(result.data[0].totalAmount).toBe(15000000);
    });
  });

  describe('findOne', () => {
    it('should return supplier if found and belongs to same organizationId', async () => {
      supplierRepository.findOne.mockResolvedValue(mockSupplier);

      const result = await service.findOne(mockUserPayload, 'sup-uuid');

      expect(supplierRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'sup-uuid', organizationId: 'org-uuid' },
        relations: { supplierType: true, assignedSales: true },
      });
      expect(result).toEqual(mockSupplier);
    });

    it('should throw NotFoundException if not found', async () => {
      supplierRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(mockUserPayload, 'invalid-uuid'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should throw ConflictException if supplier code already exists in organization', async () => {
      supplierRepository.findOne.mockResolvedValue(mockSupplier);

      const createDto: CreateSupplierDto = {
        code: 'SUP001',
        name: 'ABC Supplier',
      };

      await expect(service.create(mockUserPayload, createDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw NotFoundException if supplierTypeId does not exist', async () => {
      supplierRepository.findOne.mockResolvedValue(null);
      supplierTypeRepository.findOne.mockResolvedValue(null);

      const createDto: CreateSupplierDto = {
        code: 'SUP002',
        name: 'XYZ Supplier',
        supplierTypeId: 'invalid-st-uuid',
      };

      await expect(service.create(mockUserPayload, createDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should create and save supplier successfully', async () => {
      supplierRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(mockSupplier);
      supplierTypeRepository.findOne.mockResolvedValue(mockSupplierType);
      supplierRepository.save.mockResolvedValue({
        ...mockSupplier,
        id: 'new-sup-uuid',
      });

      const createDto: CreateSupplierDto = {
        code: 'SUP002',
        name: 'XYZ Supplier',
        supplierTypeId: 'st-uuid',
      };

      const result = await service.create(mockUserPayload, createDto);

      expect(supplierRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'SUP002',
          name: 'XYZ Supplier',
          organizationId: mockUserPayload.organizationId,
        }),
      );
      expect(supplierRepository.save).toHaveBeenCalled();
      expect(result).toEqual(mockSupplier);
    });
  });

  describe('batchCreate', () => {
    it('should return empty result when suppliers list is empty', async () => {
      const result = await service.batchCreate(mockUserPayload, {
        suppliers: [],
      });
      expect(result).toEqual({ total: 0, imported: 0, items: [] });
    });

    it('should throw ConflictException if duplicate supplier codes exist in payload', async () => {
      const batchDto = {
        suppliers: [
          { code: 'DUPLICATE_CODE', name: 'Supplier A' },
          { code: 'DUPLICATE_CODE', name: 'Supplier B' },
        ],
      };

      await expect(
        service.batchCreate(mockUserPayload, batchDto),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException if supplier code already exists in DB for this organization', async () => {
      supplierRepository.find.mockResolvedValueOnce([
        { id: 'existing-id', code: 'EXISTING_01' } as any,
      ]);

      const batchDto = {
        suppliers: [
          { code: 'EXISTING_01', name: 'Supplier A' },
          { code: 'NEW_02', name: 'Supplier B' },
        ],
      };

      await expect(
        service.batchCreate(mockUserPayload, batchDto),
      ).rejects.toThrow(ConflictException);
    });

    it('should batch create suppliers in a transaction and auto-create supplier types', async () => {
      supplierRepository.find.mockResolvedValueOnce([]); // No DB duplicate
      supplierTypeRepository.findOne
        .mockResolvedValueOnce(null) // No existing tenant type
        .mockResolvedValueOnce(null) // No existing system type
        .mockResolvedValueOnce(null); // Code uniqueness check passes
      supplierTypeRepository.save.mockResolvedValueOnce({
        id: 'new-type-uuid',
        code: 'NHA-HANG',
        name: 'Nhà hàng',
      } as any);

      const savedEntities = [
        {
          id: 'sup-1',
          code: 'SUP_BATCH_1',
          name: 'Nhà hàng Hoa Sen',
          supplierTypeId: 'new-type-uuid',
        },
      ];
      supplierRepository.save.mockResolvedValueOnce(savedEntities as any);

      const batchDto = {
        suppliers: [
          {
            code: 'SUP_BATCH_1',
            name: 'Nhà hàng Hoa Sen',
            supplierTypeName: 'Nhà hàng',
          },
        ],
      };

      const result = await service.batchCreate(mockUserPayload, batchDto);

      expect(result.total).toBe(1);
      expect(result.imported).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(supplierRepository.save).toHaveBeenCalledWith(expect.any(Array), {
        chunk: 100,
      });
    });
  });

  describe('update', () => {
    it('should throw ConflictException if update code conflicts with another supplier in organization', async () => {
      supplierRepository.findOne.mockImplementation(
        ({ where }: { where: { id?: string; code?: string } }) => {
          if (where.id === 'sup-uuid') return Promise.resolve(mockSupplier);
          if (where.code === 'SUP_CONFLICT')
            return Promise.resolve({ id: 'other-uuid' } as Supplier);
          return Promise.resolve(null);
        },
      );

      const updateDto: UpdateSupplierDto = { code: 'SUP_CONFLICT' };

      await expect(
        service.update(mockUserPayload, 'sup-uuid', updateDto),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw NotFoundException if new supplierTypeId does not exist', async () => {
      supplierRepository.findOne.mockResolvedValue(mockSupplier);
      supplierTypeRepository.findOne.mockResolvedValue(null);

      const updateDto: UpdateSupplierDto = {
        supplierTypeId: 'nonexistent-type',
      };

      await expect(
        service.update(mockUserPayload, 'sup-uuid', updateDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should update properties successfully', async () => {
      supplierRepository.findOne.mockResolvedValue(mockSupplier);
      supplierRepository.save.mockResolvedValue({
        ...mockSupplier,
        name: 'XYZ Updated',
      });

      const updateDto: UpdateSupplierDto = { name: 'XYZ Updated' };

      const result = await service.update(
        mockUserPayload,
        'sup-uuid',
        updateDto,
      );

      expect(supplierRepository.save).toHaveBeenCalled();
      expect(result).toEqual(mockSupplier);
    });
  });

  describe('remove', () => {
    it('should throw ConflictException if supplier is referenced in estimate cost lines', async () => {
      supplierRepository.findOne.mockResolvedValue(mockSupplier);
      estimateCostLineRepository.count.mockResolvedValue(3);

      await expect(service.remove(mockUserPayload, 'sup-uuid')).rejects.toThrow(
        ConflictException,
      );
    });

    it('should find supplier and call softRemove when no references exist', async () => {
      supplierRepository.findOne.mockResolvedValue(mockSupplier);
      estimateCostLineRepository.count.mockResolvedValue(0);
      supplierRepository.softRemove.mockResolvedValue(mockSupplier);

      await service.remove(mockUserPayload, 'sup-uuid');

      expect(supplierRepository.findOne).toHaveBeenCalled();
      expect(supplierRepository.softRemove).toHaveBeenCalledWith(mockSupplier);
    });
  });
  describe('getSupplierDossierHistory', () => {
    it('should throw NotFoundException if supplier does not exist in organization', async () => {
      supplierRepository.findOne.mockResolvedValue(null);

      await expect(
        service.getSupplierDossierHistory(
          mockUserPayload,
          'non-existent-id',
          {},
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should query and return paginated dossier history with total cost and line count', async () => {
      supplierRepository.findOne.mockResolvedValue(mockSupplier);

      mockCostLineQB.getRawOne.mockResolvedValueOnce({ count: '2' });
      mockCostLineQB.getRawMany.mockResolvedValueOnce([
        {
          dossierId: 'dos-1',
          dossierCode: 'DOS-2026-001',
          dossierTitle: 'Hà Nội - Hạ Long',
          departureDate: '2026-11-05',
          status: DossierStatus.COMPLETED,
          operatorOrSalesName: 'Trần Điều Hành',
          lineCount: '4',
          totalCost: '25000000.4',
        },
        {
          dossierId: 'dos-2',
          dossierCode: 'DOS-2026-002',
          dossierTitle: 'Đà Nẵng - Hội An',
          departureDate: '2026-11-12',
          status: DossierStatus.LOCKED,
          operatorOrSalesName: 'Lê Sales',
          lineCount: '2',
          totalCost: '12000000',
        },
      ]);

      const result = await service.getSupplierDossierHistory(
        mockUserPayload,
        'sup-uuid',
        { page: 1, limit: 10, search: 'Hạ Long' },
      );

      expect(supplierRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'sup-uuid', organizationId: 'org-uuid' },
      });
      expect(mockCostLineQB.andWhere).toHaveBeenCalledWith(
        'estimate.organizationId = :organizationId',
        { organizationId: 'org-uuid' },
      );
      const historyAndWheres = mockCostLineQB.andWhere.mock.calls
        .map((c) => c[0])
        .join('\n');
      expect(historyAndWheres).toContain('latest.version_no DESC');
      expect(mockCostLineQB.addSelect).toHaveBeenCalledWith(
        expect.stringContaining("'costVatPercent'"),
        'totalCost',
      );
      expect(result.data).toHaveLength(2);
      expect(result.data[0]).toEqual({
        dossierId: 'dos-1',
        dossierCode: 'DOS-2026-001',
        dossierTitle: 'Hà Nội - Hạ Long',
        departureDate: '2026-11-05',
        status: DossierStatus.COMPLETED,
        operatorOrSalesName: 'Trần Điều Hành',
        lineCount: 4,
        totalCost: 25000000,
      });
      expect(result.meta).toEqual({
        page: 1,
        pageSize: 10,
        total: 2,
        totalPages: 1,
      });
    });

    it('should respect completedOnly = false to include active dossiers', async () => {
      supplierRepository.findOne.mockResolvedValue(mockSupplier);
      mockCostLineQB.getRawOne.mockResolvedValueOnce({ count: '0' });
      mockCostLineQB.getRawMany.mockResolvedValueOnce([]);

      const result = await service.getSupplierDossierHistory(
        mockUserPayload,
        'sup-uuid',
        { completedOnly: false },
      );

      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(0);
    });
  });

  describe('Per-Sales Supplier Attribution (Way 2)', () => {
    const salesUser = {
      id: 'sales-user-1',
      organizationId: 'org-uuid',
      permissions: ['supplier.manage'],
      roles: ['SALES'],
    } as unknown as CurrentUserPayload;

    const ceoUser = {
      id: 'ceo-user-1',
      organizationId: 'org-uuid',
      permissions: ['*'],
      roles: ['CEO_ADMIN'],
    } as unknown as CurrentUserPayload;

    it('defaults assignedSalesId to creator when SALES creates a supplier without specifying one', async () => {
      supplierRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'sup-ta-1',
          code: 'TA-001',
          name: 'Đối tác TA ABC',
          organizationId: 'org-uuid',
          assignedSalesId: 'sales-user-1',
          assignedSales: {
            id: 'sales-user-1',
            fullName: 'Phan Thị Thu',
            passwordHash: 'secret-should-strip',
          },
        } as unknown as Supplier);
      supplierRepository.save.mockImplementationOnce((entity) =>
        Promise.resolve({ id: 'sup-ta-1', ...entity } as Supplier),
      );

      const created = await service.create(salesUser, {
        code: 'TA-001',
        name: 'Đối tác TA ABC',
      });

      expect(supplierRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          assignedSalesId: 'sales-user-1',
        }),
      );
      expect(created.assignedSalesId).toBe('sales-user-1');
      expect((created.assignedSales as any)?.passwordHash).toBeUndefined();
    });

    it('rejects assignedSalesId belonging to another organization and allows CEO clearing on update', async () => {
      mockUserRepository.findOne.mockReset();
      mockUserRepository.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create(ceoUser, {
          code: 'TA-002',
          name: 'Đối tác TA XYZ',
          assignedSalesId: 'foreign-user-uuid',
        }),
      ).rejects.toThrow(BadRequestException);

      const existing = {
        ...mockSupplier,
        id: 'sup-ta-2',
        assignedSalesId: 'sales-user-1',
      } as Supplier;
      supplierRepository.findOne
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce({
          ...existing,
          assignedSalesId: null,
        });
      supplierRepository.save.mockImplementationOnce((entity) =>
        Promise.resolve(entity as Supplier),
      );

      const updated = await service.update(ceoUser, 'sup-ta-2', {
        assignedSalesId: null,
      });
      expect(updated.assignedSalesId).toBeNull();
    });

    it('forbids SALES from stealing or reassigning another Sales user on create or update', async () => {
      await expect(
        service.create(salesUser, {
          code: 'TA-STEAL',
          name: 'Đối tác của người khác',
          assignedSalesId: 'other-sales-uuid',
        }),
      ).rejects.toThrow(ForbiddenException);

      const otherSupplier = {
        ...mockSupplier,
        id: 'sup-other',
        assignedSalesId: 'other-sales-uuid',
      } as Supplier;
      supplierRepository.findOne.mockResolvedValueOnce(otherSupplier);

      await expect(
        service.update(salesUser, 'sup-other', {
          assignedSalesId: 'sales-user-1',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('filters findAll by assignedSalesId and defaults assignedSalesId for SALES during batchCreate', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValueOnce([[], 0]);
      await service.findAll(ceoUser, {
        assignedSalesId: 'sales-user-1',
      } as QuerySupplierDto);
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'supplier.assignedSalesId = :assignedSalesId',
        { assignedSalesId: 'sales-user-1' },
      );

      supplierRepository.find.mockResolvedValueOnce([]);
      (supplierRepository.save as unknown as jest.Mock).mockImplementationOnce(
        (entities: Supplier[]) =>
          Promise.resolve(
            entities.map((e, idx) => ({ ...e, id: `sup-b-${idx}` })),
          ),
      );

      const batch = await service.batchCreate(salesUser, {
        suppliers: [{ code: 'TA-B1', name: 'Batch TA' }],
      });
      expect(batch.items[0].assignedSalesId).toBe('sales-user-1');
    });

    it('blocks SALES from updating or removing colleague or unassigned suppliers while allowing own assignedSalesId writes', async () => {
      const colleagueSupplier = {
        ...mockSupplier,
        id: 'sup-colleague',
        assignedSalesId: 'other-sales-uuid',
      } as Supplier;
      const unassignedSupplier = {
        ...mockSupplier,
        id: 'sup-unassigned',
        assignedSalesId: null,
      } as Supplier;
      const ownSupplier = {
        ...mockSupplier,
        id: 'sup-own',
        assignedSalesId: 'sales-user-1',
      } as Supplier;

      supplierRepository.findOne.mockResolvedValueOnce(colleagueSupplier);
      await expect(
        service.update(salesUser, 'sup-colleague', { name: 'Hijack Name' }),
      ).rejects.toThrow(ForbiddenException);

      supplierRepository.findOne.mockResolvedValueOnce(unassignedSupplier);
      await expect(
        service.update(salesUser, 'sup-unassigned', { name: 'Hijack Unassigned' }),
      ).rejects.toThrow(ForbiddenException);

      supplierRepository.findOne.mockResolvedValueOnce(colleagueSupplier);
      await expect(
        service.remove(salesUser, 'sup-colleague'),
      ).rejects.toThrow(ForbiddenException);
      supplierRepository.findOne.mockResolvedValueOnce(unassignedSupplier);
      await expect(
        service.remove(salesUser, 'sup-unassigned'),
      ).rejects.toThrow(ForbiddenException);
      expect(supplierRepository.softRemove).not.toHaveBeenCalled();

      // Own supplier succeeds
      supplierRepository.findOne
        .mockResolvedValueOnce(ownSupplier)
        .mockResolvedValueOnce({ ...ownSupplier, name: 'Updated Own TA' });
      supplierRepository.save.mockResolvedValueOnce({
        ...ownSupplier,
        name: 'Updated Own TA',
      });
      const updated = await service.update(salesUser, 'sup-own', {
        name: 'Updated Own TA',
      });
      expect(updated.name).toBe('Updated Own TA');
    });

    it('applies dossier visibility scoping on getSupplierDossierHistory for SALES callers', async () => {
      supplierRepository.findOne.mockResolvedValueOnce(mockSupplier);
      mockCostLineQB.getRawOne.mockResolvedValueOnce({ count: '0' });
      mockCostLineQB.getRawMany.mockResolvedValueOnce([]);

      const scopedSales = {
        id: 'sales-user-1',
        organizationId: 'org-uuid',
        roles: ['SALES'],
        permissions: ['supplier.manage', 'dossier.view.own'],
      } as unknown as CurrentUserPayload;

      await service.getSupplierDossierHistory(scopedSales, 'sup-uuid', {
        page: 1,
        limit: 10,
      });

      const whereCalls = mockCostLineQB.andWhere.mock.calls.map((c) => c[0]);
      expect(
        whereCalls.some((sql) =>
          String(sql).includes('dossier.salesUserId = :userId'),
        ),
      ).toBe(true);
    });
  });
});
