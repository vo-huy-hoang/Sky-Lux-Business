import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  DataSource,
  OptimisticLockVersionMismatchError,
  Repository,
  getMetadataArgsStorage,
} from 'typeorm';
import { EstimatesService } from './estimates.service';
import { FinancialReadModelService } from '../financials/financial-read-model.service';
import { Estimate } from './entities/estimate.entity';
import { EstimateRevenueLine } from './entities/estimate-revenue-line.entity';
import { EstimateCostLine } from './entities/estimate-cost-line.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { DossiersService } from '../dossiers/dossiers.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { QueryEstimateDto } from './dto/query-estimate.dto';
import { CreateEstimateDto } from './dto/create-estimate.dto';
import { UpdateEstimateDto } from './dto/update-estimate.dto';
import { EstimateStatus, DossierStatus } from '../../common/enums';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DossierWorkflowService } from '../approvals/dossier-workflow.service';
import { KpisService } from '../kpis/kpis.service';

describe('EstimatesService', () => {
  let service: EstimatesService;
  let mockWorkflowService: any;
  let mockKpisService: { syncLiveKpisForSalesUser: jest.Mock };
  let estimateRepository: jest.Mocked<Repository<Estimate>>;
  let revenueLineRepository: jest.Mocked<Repository<EstimateRevenueLine>>;
  let costLineRepository: jest.Mocked<Repository<EstimateCostLine>>;
  let supplierRepository: jest.Mocked<Repository<Supplier>>;
  let dossiersService: jest.Mocked<DossiersService>;
  let dataSource: jest.Mocked<DataSource>;
  let mockTransactionalEntityManager: any;

  const mockUserPayload = {
    id: 'user-uuid',
    organizationId: 'org-uuid',
    permissions: [
      'dossier.view.all',
      'estimate.view',
      'estimate.create',
      'estimate.update',
    ],
    roles: [],
  } as unknown as CurrentUserPayload;

  const mockEstimate = {
    id: 'est-uuid',
    dossierId: 'dossier-uuid',
    organizationId: 'org-uuid',
    versionNo: 1,
    status: EstimateStatus.DRAFT,
    revenueLines: [],
    costLines: [],
  } as unknown as Estimate;

  const mockQueryBuilder = {
    setLock: jest.fn().mockReturnThis(),
    withDeleted: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
    getRawOne: jest.fn(),
    getManyAndCount: jest.fn(),
  };

  const mockDossierRepository = {
    createQueryBuilder: jest.fn(() => ({
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue({
        id: 'dossier-uuid',
        organizationId: 'org-uuid',
        salesUserId: 'user-uuid',
        createdBy: 'user-uuid',
        status: DossierStatus.DRAFT,
      }),
    })),
    findOne: jest.fn().mockResolvedValue({
      id: 'dossier-uuid',
      organizationId: 'org-uuid',
      salesUserId: 'user-uuid',
      createdBy: 'user-uuid',
    }),
  };

  const mockDossiersService = {
    findOne: jest.fn(),
  };

  const mockSupplierRepository = {
    count: jest.fn().mockResolvedValue(1),
  };

  beforeEach(async () => {
    mockSupplierRepository.count.mockResolvedValue(1);
    mockQueryBuilder.getOne.mockReset();
    mockQueryBuilder.getOne.mockResolvedValue({ ...mockEstimate });
    mockQueryBuilder.getRawOne.mockReset();
    mockQueryBuilder.getRawOne.mockResolvedValue({ maxVersionNo: '0' });
    mockTransactionalEntityManager = {
      getRepository: jest.fn((entity: any) => {
        if (entity === Dossier) return mockDossierRepository;
        if (entity === EstimateRevenueLine) return revenueLineRepository;
        if (entity === EstimateCostLine) return costLineRepository;
        return estimateRepository;
      }),
      delete: jest.fn(),
      save: jest.fn((entity: any) => estimateRepository.save(entity)),
    };

    mockKpisService = {
      syncLiveKpisForSalesUser: jest.fn().mockResolvedValue(undefined),
    };

    const mockDataSource = {
      transaction: jest.fn(async (cb: any) =>
        cb(mockTransactionalEntityManager),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EstimatesService,
        FinancialReadModelService,
        {
          provide: getRepositoryToken(Estimate),
          useValue: {
            createQueryBuilder: jest.fn(() => mockQueryBuilder),
            findOne: jest.fn(),
            count: jest.fn(),
            create: jest.fn((dto) => dto),
            save: jest.fn(),
            softRemove: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(EstimateRevenueLine),
          useValue: {
            createQueryBuilder: jest.fn(() => ({
              select: jest.fn().mockReturnThis(),
              addSelect: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              andWhere: jest.fn().mockReturnThis(),
              groupBy: jest.fn().mockReturnThis(),
              getRawMany: jest.fn().mockResolvedValue([]),
            })),
            create: jest.fn((dto) => dto),
            delete: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(EstimateCostLine),
          useValue: {
            createQueryBuilder: jest.fn(() => ({
              select: jest.fn().mockReturnThis(),
              addSelect: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              andWhere: jest.fn().mockReturnThis(),
              groupBy: jest.fn().mockReturnThis(),
              getRawMany: jest.fn().mockResolvedValue([]),
            })),
            create: jest.fn((dto) => dto),
            delete: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(Supplier),
          useValue: mockSupplierRepository,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
        {
          provide: DossiersService,
          useValue: mockDossiersService,
        },
        DossierAccessPolicyService,
        {
          provide: getRepositoryToken(Dossier),
          useValue: mockDossierRepository,
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: DossierWorkflowService,
          useValue: {
            reviseApprovedEstimateInTx: jest.fn().mockImplementation(
              async (_manager, { dossier, targetEstimateStatus }) => ({
                targetDossierStatus:
                  targetEstimateStatus === EstimateStatus.SUBMITTED
                    ? DossierStatus.RESUBMITTED
                    : DossierStatus.EDITING,
                updatedDossier: {
                  ...dossier,
                  status:
                    targetEstimateStatus === EstimateStatus.SUBMITTED
                      ? DossierStatus.RESUBMITTED
                      : DossierStatus.EDITING,
                },
                historyRecords: [],
              }),
            ),
          },
        },
        {
          provide: KpisService,
          useValue: mockKpisService,
        },
      ],
    }).compile();

    service = module.get<EstimatesService>(EstimatesService);
    mockWorkflowService = module.get(DossierWorkflowService);
    estimateRepository = module.get(getRepositoryToken(Estimate));
    revenueLineRepository = module.get(getRepositoryToken(EstimateRevenueLine));
    costLineRepository = module.get(getRepositoryToken(EstimateCostLine));
    supplierRepository = module.get(getRepositoryToken(Supplier));
    dossiersService = module.get(DossiersService);
    dataSource = module.get(DataSource);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return paginated estimates filtered by tenant', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[mockEstimate], 1]);

      const result = await service.findAll(
        mockUserPayload,
        new QueryEstimateDto(),
      );

      expect(estimateRepository.createQueryBuilder).toHaveBeenCalledWith(
        'estimate',
      );
      expect(mockQueryBuilder.where).toHaveBeenCalledWith(
        'estimate.organizationId = :organizationId',
        { organizationId: 'org-uuid' },
      );
      expect(result).toEqual({
        data: [mockEstimate],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      });
    });

    it('should apply dossier visibility filter when user only has dossier.view.own (Ticket 02)', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
      const salesOwnUser = {
        ...mockUserPayload,
        id: 'sales-1',
        permissions: ['estimate.view', 'dossier.view.own'],
      } as unknown as CurrentUserPayload;

      await service.findAll(salesOwnUser, new QueryEstimateDto());

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('dossier.salesUserId'),
        expect.objectContaining({ userId: 'sales-1' }),
      );
    });
  });

  describe('findOne', () => {
    it('should return estimate details if found and authorized', async () => {
      estimateRepository.findOne.mockResolvedValue(mockEstimate);

      const result = await service.findOne(mockUserPayload, 'est-uuid');

      expect(estimateRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'est-uuid', organizationId: 'org-uuid' },
        relations: {
          dossier: { customer: true },
          revenueLines: { unit: true, passengerType: true },
          costLines: { unit: true, serviceCategory: true, supplier: true },
        },
        order: {
          revenueLines: { sortOrder: 'ASC' },
          costLines: { sortOrder: 'ASC' },
        },
      });
      expect(result).toEqual(mockEstimate);
    });

    it('should throw NotFoundException if not found', async () => {
      estimateRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(mockUserPayload, 'invalid-uuid'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should attach canonical valued totals for mixed 8% VAT and 0% VAT lines', async () => {
      const mixedEstimate = {
        ...mockEstimate,
        revenueLines: [
          {
            quantity: 2,
            multiplier: 1,
            unitPrice: 5400000,
            vatRate: 8,
            netAmount: 10800000,
            grossAmount: 11664000,
          },
        ],
        costLines: [
          {
            quantity: 1,
            multiplier: 1,
            unitPrice: 5400000,
            vatRate: 8,
            netAmount: 5400000,
            grossAmount: 5832000,
          },
          {
            quantity: 1,
            multiplier: 1,
            unitPrice: 2000000,
            vatRate: 0,
            netAmount: 2000000,
            grossAmount: 2000000,
          },
        ],
      } as unknown as Estimate;

      estimateRepository.findOne.mockResolvedValue(mixedEstimate);

      const result = (await service.findOne(mockUserPayload, 'est-uuid')) as any;

      // Revenue valued net: 10,800,000 / 1.08 = 10,000,000
      // Cost valued net: 5,400,000 / 1.08 + 2,000,000 = 7,000,000
      // Profit: 3,000,000 (30% margin)
      expect(result.revenueGross).toBe(10800000);
      expect(result.totalRevenue).toBe(10000000);
      expect(result.costGross).toBe(7400000);
      expect(result.totalCost).toBe(7000000);
      expect(result.totalProfit).toBe(3000000);
      expect(result.profitMargin).toBe(30);
    });
  });

  describe('create', () => {
    it('should verify dossier ownership and calculate financial lines gross/net amounts', async () => {
      dossiersService.findOne.mockResolvedValue({ id: 'dossier-uuid' } as any);
      mockQueryBuilder.getRawOne.mockResolvedValueOnce({ maxVersionNo: '2' });
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const createDto: CreateEstimateDto = {
        dossierId: 'dossier-uuid',
        currency: 'VND',
        revenueLines: [
          {
            description: 'Item 1',
            quantity: 2,
            multiplier: 3,
            unitPrice: 100,
            vatRate: 10,
            sortOrder: 1,
          },
        ],
        costLines: [
          {
            description: 'Cost 1',
            quantity: 1,
            multiplier: 1,
            unitPrice: 500,
            vatRate: 0,
            sortOrder: 1,
          },
        ],
      };

      const result = await service.create(mockUserPayload, createDto);

      expect(dossiersService.findOne).toHaveBeenCalledWith(
        mockUserPayload,
        'dossier-uuid',
        false,
      );
      expect(result.versionNo).toEqual(3);

      expect(result.revenueLines[0].netAmount).toEqual(600); // 2 * 3 * 100
      expect(result.revenueLines[0].grossAmount).toEqual(660); // 600 * 1.1

      expect(result.costLines[0].netAmount).toEqual(500); // 1 * 1 * 500
      expect(result.costLines[0].grossAmount).toEqual(500); // 500 * 1.0
    });

    it('should throw BadRequestException if costLines contains supplierId from another organization', async () => {
      dossiersService.findOne.mockResolvedValue({ id: 'dossier-uuid' } as any);
      mockSupplierRepository.count.mockResolvedValue(0);

      await expect(
        service.create(mockUserPayload, {
          dossierId: 'dossier-uuid',
          costLines: [
            {
              description: 'Cost with invalid supplier',
              supplierId: 'cross-org-supplier-id',
              unitPrice: 100,
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should calculate from quantity, multiplier, and price even when an imported source amount exists', async () => {
      dossiersService.findOne.mockResolvedValue({ id: 'dossier-uuid' } as any);
      estimateRepository.count.mockResolvedValue(0);
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const result = await service.create(mockUserPayload, {
        dossierId: 'dossier-uuid',
        costLines: [
          {
            description: 'Chi phí import',
            quantity: 2,
            multiplier: 3,
            unitPrice: 100,
            vatRate: 10,
            sourceAmount: 999,
          },
          {
            description: 'Dòng không phát sinh',
            quantity: 0,
            multiplier: 1,
            unitPrice: 500,
            vatRate: 10,
          },
        ],
      });

      expect(result.costLines[0]).toEqual(
        expect.objectContaining({
          sourceAmount: 999,
          netAmount: 600,
          grossAmount: 660,
        }),
      );
      expect(result.costLines[1]).toEqual(
        expect.objectContaining({ netAmount: 0, grossAmount: 0 }),
      );
    });

    it('rejects create when caller fails DossierAccessPolicy.assertCanMutate under lock', async () => {
      const readOnlyColleague = {
        ...mockUserPayload,
        id: 'colleague-uuid',
        permissions: ['dossier.view.all', 'estimate.create'],
        roles: [],
      } as unknown as CurrentUserPayload;
      dossiersService.findOne.mockResolvedValue({
        id: 'dossier-uuid',
        organizationId: 'org-uuid',
        salesUserId: 'other-sales-uuid',
        createdBy: 'other-sales-uuid',
        status: DossierStatus.DRAFT,
      } as any);
      mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'other-sales-uuid',
          createdBy: 'other-sales-uuid',
          status: DossierStatus.DRAFT,
        }),
      });

      await expect(
        service.create(readOnlyColleague, { dossierId: 'dossier-uuid' }),
      ).rejects.toThrow(ForbiddenException);
      expect(estimateRepository.save).not.toHaveBeenCalled();
    });

    it.each([DossierStatus.COMPLETED, DossierStatus.LOCKED, DossierStatus.CANCELLED])(
      'rejects creating an estimate when parent dossier is %s',
      async (blockedStatus) => {
        dossiersService.findOne.mockResolvedValue({
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: blockedStatus,
        } as any);
        mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({
            id: 'dossier-uuid',
            organizationId: 'org-uuid',
            salesUserId: 'user-uuid',
            status: blockedStatus,
          }),
        });

        await expect(
          service.create(mockUserPayload, { dossierId: 'dossier-uuid' }),
        ).rejects.toThrow(BadRequestException);
        expect(estimateRepository.save).not.toHaveBeenCalled();
      },
    );

    it('strips client-supplied child line IDs on create', async () => {
      dossiersService.findOne.mockResolvedValue({
        id: 'dossier-uuid',
        salesUserId: 'user-uuid',
        status: DossierStatus.DRAFT,
      } as any);
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      await service.create(mockUserPayload, {
        dossierId: 'dossier-uuid',
        revenueLines: [
          {
            id: 'foreign-rev-id',
            description: 'Ticket line',
            quantity: 1,
            unitPrice: 100,
          },
        ],
        costLines: [
          {
            id: 'foreign-cost-id',
            description: 'Cost line',
            quantity: 1,
            unitPrice: 50,
          },
        ],
      });

      expect(revenueLineRepository.create).toHaveBeenCalledWith(
        expect.not.objectContaining({ id: 'foreign-rev-id' }),
      );
      expect(costLineRepository.create).toHaveBeenCalledWith(
        expect.not.objectContaining({ id: 'foreign-cost-id' }),
      );
    });
  });

  describe('update', () => {
    it('saves a supplier on a returned estimate without changing its workflow status', async () => {
      const dossier = {
        id: 'dossier-uuid',
        organizationId: 'org-uuid',
        salesUserId: 'user-uuid',
        status: DossierStatus.NEED_CHANGES,
      };
      const returnedEstimate = {
        ...mockEstimate,
        status: EstimateStatus.NEED_CHANGES,
        dossier,
        costLines: [{ id: 'cost-1', description: 'Khách sạn', quantity: 1, unitPrice: 100 }],
      } as unknown as Estimate;
      estimateRepository.findOne.mockResolvedValue(returnedEstimate);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...returnedEstimate });
      mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(dossier),
      });
      estimateRepository.save.mockImplementation((entity) => Promise.resolve(entity as any));

      const result = await service.update(mockUserPayload, 'est-uuid', {
        costLines: [{ id: 'cost-1', description: 'Khách sạn', supplierId: 'supplier-1', quantity: 1, unitPrice: 100 }],
      });

      expect(mockSupplierRepository.count).toHaveBeenCalled();
      expect(result.status).toBe(EstimateStatus.NEED_CHANGES);
      expect(result.costLines[0]).toEqual(expect.objectContaining({ id: 'cost-1', supplierId: 'supplier-1' }));
      expect(estimateRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ costLines: [expect.objectContaining({ supplierId: 'supplier-1' })] }),
      );
    });

    it('should throw BadRequestException if estimate is already APPROVED', async () => {
      const approvedEstimate = {
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
      };
      estimateRepository.findOne.mockResolvedValue(approvedEstimate);

      const updateDto: UpdateEstimateDto = { note: 'Try modify' };

      await expect(
        service.update(mockUserPayload, 'est-uuid', updateDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if dossier is LOCKED', async () => {
      const lockedEstimate = {
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.LOCKED,
        },
      };
      estimateRepository.findOne.mockResolvedValue(lockedEstimate as any);

      const updateDto: UpdateEstimateDto = { note: 'Try modify locked' };

      await expect(
        service.update(mockUserPayload, 'est-uuid', updateDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('moves APPROVED estimate on COMPLETED dossier to EDITING (requiring re-approval) rather than leaving financial edits active as APPROVED', async () => {
      const completedEstimate = {
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.COMPLETED,
        },
        revenueLines: [],
        costLines: [],
      } as unknown as Estimate;

      estimateRepository.findOne.mockResolvedValue(completedEstimate);
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...completedEstimate,
      });
      mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.COMPLETED,
        }),
      });
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const updateDto: UpdateEstimateDto = { note: 'Updated note on completed dossier' };

      const result = await service.update(
        mockUserPayload,
        'est-uuid',
        updateDto,
      );

      expect(result.note).toEqual('Updated note on completed dossier');
      expect(result.status).toEqual(EstimateStatus.EDITING);
      expect(mockWorkflowService.reviseApprovedEstimateInTx).toHaveBeenCalledWith(
        mockTransactionalEntityManager,
        expect.objectContaining({
          wasApproved: true,
          targetEstimateStatus: EstimateStatus.EDITING,
        }),
      );
    });

    it.each([
      EstimateStatus.IN_REVIEW,
      EstimateStatus.APPROVED,
      EstimateStatus.REJECTED,
      EstimateStatus.NEED_CHANGES,
      EstimateStatus.SUPERSEDED,
    ])(
      'forbids generic PATCH update from transitioning an estimate into workflow state %s',
      async (forbiddenStatus) => {
        const submittedEstimate = {
          ...mockEstimate,
          status: EstimateStatus.SUBMITTED,
          dossier: {
            id: 'dossier-uuid',
            organizationId: 'org-uuid',
            salesUserId: 'user-uuid',
            status: DossierStatus.SUBMITTED,
          },
        } as unknown as Estimate;
        estimateRepository.findOne.mockResolvedValue(submittedEstimate);

        await expect(
          service.update(mockUserPayload, 'est-uuid', {
            status: forbiddenStatus,
          }),
        ).rejects.toThrow(BadRequestException);
        expect(estimateRepository.save).not.toHaveBeenCalled();
      },
    );

    it('rejects unknown or cross-estimate child line IDs in revenueLines and costLines instead of cascading foreign overwrites', async () => {
      const draftEstimate = {
        ...mockEstimate,
        status: EstimateStatus.DRAFT,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.DRAFT,
        },
        revenueLines: [{ id: 'own-rev-1', quantity: 1 } as any],
        costLines: [{ id: 'own-cost-1', quantity: 1 } as any],
      } as unknown as Estimate;

      estimateRepository.findOne.mockResolvedValue(draftEstimate);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...draftEstimate });

      await expect(
        service.update(mockUserPayload, 'est-uuid', {
          revenueLines: [
            { id: 'foreign-rev-999', description: 'Hijack', quantity: 1, unitPrice: 10 },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(revenueLineRepository.delete).not.toHaveBeenCalled();

      estimateRepository.findOne.mockResolvedValue(draftEstimate);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...draftEstimate });

      await expect(
        service.update(mockUserPayload, 'est-uuid', {
          costLines: [
            { id: 'foreign-cost-999', description: 'Hijack', quantity: 1, unitPrice: 10 },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(costLineRepository.delete).not.toHaveBeenCalled();
    });

    it('rejects generic PATCH on IN_REVIEW estimate and non-APPROVED estimate on COMPLETED dossier', async () => {
      const inReviewEstimate = {
        ...mockEstimate,
        status: EstimateStatus.IN_REVIEW,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.IN_REVIEW,
        },
      } as unknown as Estimate;
      estimateRepository.findOne.mockResolvedValueOnce(inReviewEstimate);
      await expect(
        service.update(mockUserPayload, 'est-uuid', { note: 'Silent tweak' }),
      ).rejects.toThrow(BadRequestException);

      const staleDraftOnCompleted = {
        ...mockEstimate,
        status: EstimateStatus.DRAFT,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.COMPLETED,
        },
      } as unknown as Estimate;
      estimateRepository.findOne.mockResolvedValueOnce(staleDraftOnCompleted);
      await expect(
        service.update(mockUserPayload, 'est-uuid', { note: 'Tweak on completed' }),
      ).rejects.toThrow(BadRequestException);
      expect(estimateRepository.save).not.toHaveBeenCalled();
    });

    it('strips empty client line IDs when adding lines during update', async () => {
      const draftEstimate = {
        ...mockEstimate,
        status: EstimateStatus.DRAFT,
        revenueLines: [],
        costLines: [],
      } as unknown as Estimate;
      estimateRepository.findOne.mockResolvedValueOnce(draftEstimate);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...draftEstimate });
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      await service.update(mockUserPayload, 'est-uuid', {
        revenueLines: [
          { id: '', description: 'New line', quantity: 2, unitPrice: 50 } as any,
        ],
      });

      const createdArg = revenueLineRepository.create.mock.calls.at(-1)?.[0];
      expect(createdArg).toBeDefined();
      expect(createdArg).not.toHaveProperty('id');
    });

    it('should validate status machine transitions and sync nested lines', async () => {
      const activeEstimate = {
        ...mockEstimate,
        status: EstimateStatus.DRAFT,
        revenueLines: [{ id: 'rev-line-1', quantity: 1 } as any],
        costLines: [],
      } as unknown as Estimate;

      estimateRepository.findOne.mockResolvedValue(activeEstimate);
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const updateDto: UpdateEstimateDto = {
        status: EstimateStatus.SUBMITTED,
        revenueLines: [
          {
            description: 'Revenue line 2 (New)',
            quantity: 5,
            unitPrice: 10,
          },
        ], // Omits rev-line-1, so it should be deleted
      };

      const result = await service.update(
        mockUserPayload,
        'est-uuid',
        updateDto,
      );

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(revenueLineRepository.delete).toHaveBeenCalledWith(['rev-line-1']);
      expect(estimateRepository.save).toHaveBeenCalled();
      expect(result.status).toEqual(EstimateStatus.SUBMITTED);
      expect(result.revenueLines[0].description).toEqual(
        'Revenue line 2 (New)',
      );
      expect(revenueLineRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ estimateId: 'est-uuid' }),
      );
    });

    it('should execute inside database transaction and propagate errors on rollback', async () => {
      const activeEstimate = {
        ...mockEstimate,
        status: EstimateStatus.DRAFT,
        revenueLines: [],
        costLines: [],
      } as unknown as Estimate;

      estimateRepository.findOne.mockResolvedValue(activeEstimate);
      estimateRepository.save.mockRejectedValue(
        new Error('Database disk write error'),
      );

      await expect(
        service.update(mockUserPayload, 'est-uuid', { note: 'Crash test' }),
      ).rejects.toThrow('Database disk write error');

      expect(dataSource.transaction).toHaveBeenCalled();
    });

    it('should attach newly added cost lines to the estimate before saving', async () => {
      const activeEstimate = {
        ...mockEstimate,
        costLines: [],
      } as unknown as Estimate;
      estimateRepository.findOne.mockResolvedValue(activeEstimate);
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      await service.update(mockUserPayload, 'est-uuid', {
        costLines: [
          {
            description: 'Chi phí mới',
            quantity: 1,
            multiplier: 1,
            unitPrice: 100,
            vatRate: 10,
          },
        ],
      });

      expect(costLineRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-uuid',
          estimateId: 'est-uuid',
          description: 'Chi phí mới',
        }),
      );
    });

    it('should recalculate an imported cost line and clear its source marker after numeric edits', async () => {
      const activeEstimate = {
        ...mockEstimate,
        costLines: [
          {
            id: 'cost-imported',
            quantity: 1,
            multiplier: 1,
            unitPrice: 900,
            vatRate: 10,
            sourceAmount: 900,
            note: 'Số tiền nguồn: 900',
          },
        ],
      } as unknown as Estimate;
      estimateRepository.findOne.mockResolvedValue(activeEstimate);
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const result = await service.update(mockUserPayload, 'est-uuid', {
        costLines: [
          {
            id: 'cost-imported',
            description: 'Chi phí import',
            quantity: 3,
            multiplier: 2,
            unitPrice: 100,
            vatRate: 10,
            sourceAmount: null,
            note: 'Số tiền nguồn: 900',
          },
        ],
      });

      expect(result.costLines[0]).toEqual(
        expect.objectContaining({
          sourceAmount: null,
          netAmount: 600,
          grossAmount: 660,
          note: undefined,
        }),
      );
    });

    it('should throw BadRequestException if updated costLines contains supplierId from another organization', async () => {
      estimateRepository.findOne.mockResolvedValue({
        ...mockEstimate,
        status: EstimateStatus.DRAFT,
      });
      mockSupplierRepository.count.mockResolvedValue(0);

      await expect(
        service.update(mockUserPayload, 'est-uuid', {
          costLines: [
            {
              description: 'Updated cost with invalid supplier',
              supplierId: 'cross-org-supplier-id',
              unitPrice: 200,
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('remove', () => {
    it('should acquire locks, enforce assertCanMutate, and softRemove DRAFT estimate', async () => {
      const draftEstimate = {
        ...mockEstimate,
        status: EstimateStatus.DRAFT,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.DRAFT,
        },
      } as unknown as Estimate;
      estimateRepository.findOne.mockResolvedValue(draftEstimate);
      mockQueryBuilder.getOne.mockResolvedValueOnce({ ...draftEstimate });
      estimateRepository.softRemove.mockResolvedValue(draftEstimate);

      await service.remove(mockUserPayload, 'est-uuid');

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(estimateRepository.softRemove).toHaveBeenCalled();
    });

    it.each([EstimateStatus.APPROVED, EstimateStatus.SUPERSEDED])(
      'rejects deleting an estimate with protected status %s',
      async (protectedEstStatus) => {
        const protectedEst = {
          ...mockEstimate,
          status: protectedEstStatus,
          dossier: {
            id: 'dossier-uuid',
            organizationId: 'org-uuid',
            salesUserId: 'user-uuid',
            status: DossierStatus.APPROVED,
          },
        } as unknown as Estimate;
        estimateRepository.findOne.mockResolvedValue(protectedEst);
        mockQueryBuilder.getOne.mockResolvedValueOnce({ ...protectedEst });
        mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({
            id: 'dossier-uuid',
            organizationId: 'org-uuid',
            salesUserId: 'user-uuid',
            status: DossierStatus.APPROVED,
          }),
        });

        await expect(
          service.remove(mockUserPayload, 'est-uuid'),
        ).rejects.toThrow(BadRequestException);
        expect(estimateRepository.softRemove).not.toHaveBeenCalled();
      },
    );

    it.each([DossierStatus.COMPLETED, DossierStatus.LOCKED])(
      'rejects deleting any estimate when parent dossier is %s',
      async (blockedDossierStatus) => {
        const draftOnLockedDossier = {
          ...mockEstimate,
          status: EstimateStatus.DRAFT,
          dossier: {
            id: 'dossier-uuid',
            organizationId: 'org-uuid',
            salesUserId: 'user-uuid',
            status: blockedDossierStatus,
          },
        } as unknown as Estimate;
        estimateRepository.findOne.mockResolvedValue(draftOnLockedDossier);
        mockQueryBuilder.getOne.mockResolvedValueOnce({ ...draftOnLockedDossier });
        mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({
            id: 'dossier-uuid',
            organizationId: 'org-uuid',
            salesUserId: 'user-uuid',
            status: blockedDossierStatus,
          }),
        });

        await expect(
          service.remove(mockUserPayload, 'est-uuid'),
        ).rejects.toThrow(BadRequestException);
        expect(estimateRepository.softRemove).not.toHaveBeenCalled();
      },
    );
  });

  describe('Concurrency & Optimistic Locking (Ticket 06)', () => {
    it('defines @VersionColumn on Estimate entity for optimistic locking', () => {
      const versionColumns = getMetadataArgsStorage().columns.filter(
        (col) => col.target === Estimate && col.mode === 'version',
      );
      expect(versionColumns.length).toBeGreaterThanOrEqual(1);
      expect(versionColumns[0].propertyName).toBe('version');
    });

    it('serializes parallel create calls via pessimistic_write on Dossier and computes sequential MAX(versionNo) + 1', async () => {
      dossiersService.findOne.mockResolvedValue({
        id: 'dossier-uuid',
        organizationId: 'org-uuid',
        salesUserId: 'user-uuid',
        status: DossierStatus.DRAFT,
      } as any);

      const persistedEstimates: Array<{ versionNo: number; id: string }> = [];
      let mutexChain: Promise<void> = Promise.resolve();
      const acquireLock = async () => {
        let release!: () => void;
        const previous = mutexChain;
        mutexChain = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;
        return release;
      };

      (dataSource.transaction as jest.Mock).mockImplementation(async (cb: any) => {
        let release: (() => void) | undefined;
        const pending: Array<{ versionNo: number; id: string }> = [];

        const txDossierRepo = {
          createQueryBuilder: jest.fn(() => ({
            setLock: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            getOne: jest.fn(async () => {
              release = await acquireLock();
              return {
                id: 'dossier-uuid',
                organizationId: 'org-uuid',
                salesUserId: 'user-uuid',
                status: DossierStatus.DRAFT,
              };
            }),
          })),
        };

        const txEstimateRepo = {
          createQueryBuilder: jest.fn(() => ({
            withDeleted: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            getRawOne: jest.fn(async () => {
              await new Promise((r) => setTimeout(r, 15));
              const maxVersion = persistedEstimates.reduce(
                (max, item) => Math.max(max, item.versionNo),
                0,
              );
              return { maxVersionNo: String(maxVersion) };
            }),
          })),
          create: jest.fn((data: any) => ({ ...data })),
          save: jest.fn(async (data: any) => {
            const saved = {
              ...data,
              id: `est-${persistedEstimates.length + pending.length + 1}`,
            };
            pending.push(saved);
            return saved;
          }),
        };

        const manager = {
          getRepository: jest.fn((entity: any) => {
            if (entity === Dossier) return txDossierRepo;
            if (entity === EstimateRevenueLine) return revenueLineRepository;
            if (entity === EstimateCostLine) return costLineRepository;
            return txEstimateRepo;
          }),
        };

        try {
          const res = await cb(manager);
          persistedEstimates.push(...pending);
          return res;
        } finally {
          release?.();
        }
      });

      const created = await Promise.all([
        service.create(mockUserPayload, { dossierId: 'dossier-uuid' }),
        service.create(mockUserPayload, { dossierId: 'dossier-uuid' }),
        service.create(mockUserPayload, { dossierId: 'dossier-uuid' }),
      ]);

      expect(created.map((e) => e.versionNo).sort((a, b) => a - b)).toEqual([
        1, 2, 3,
      ]);
      expect(dataSource.transaction).toHaveBeenCalledTimes(3);
    });

    it('rejects update with 409 Conflict when submitted version is stale', async () => {
      estimateRepository.findOne.mockResolvedValue({
        ...mockEstimate,
        version: 3,
      } as Estimate);

      await expect(
        service.update(mockUserPayload, 'est-uuid', {
          note: 'Stale write',
          version: 2,
        } as UpdateEstimateDto),
      ).rejects.toThrow(ConflictException);
      expect(estimateRepository.save).not.toHaveBeenCalled();
    });

    it('maps OptimisticLockVersionMismatchError during save to 409 ConflictException', async () => {
      estimateRepository.findOne.mockResolvedValue({
        ...mockEstimate,
        version: 2,
      } as Estimate);
      estimateRepository.save.mockRejectedValue(
        new OptimisticLockVersionMismatchError('Estimate', 2, 3),
      );

      await expect(
        service.update(mockUserPayload, 'est-uuid', {
          note: 'Raced save',
          version: 2,
        } as UpdateEstimateDto),
      ).rejects.toThrow(ConflictException);
    });

    it('re-evaluates dossier status after acquiring pessimistic_write lock to prevent stale TOCTOU status transitions', async () => {
      estimateRepository.findOne.mockResolvedValue({
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        version: 1,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.APPROVED,
        },
        revenueLines: [],
        costLines: [],
      } as unknown as Estimate);
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        version: 1,
      });
      mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.COMPLETED,
          version: 4,
        }),
      });
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve(entity as any),
      );

      const result = await service.update(mockUserPayload, 'est-uuid', {
        note: 'Post-complete edit',
        version: 1,
      } as UpdateEstimateDto);

      expect(result.status).toBe(EstimateStatus.EDITING);
    });

    it('executes atomic reviseApprovedEstimateInTx inside transaction when updating approved estimate (Ticket 05)', async () => {
      estimateRepository.findOne.mockResolvedValue({
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        version: 1,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.APPROVED,
        },
        revenueLines: [],
        costLines: [],
      } as unknown as Estimate);

      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        version: 1,
      });

      mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.APPROVED,
          version: 1,
        }),
      });

      estimateRepository.save.mockImplementation((entity: any) =>
        Promise.resolve({ ...entity, status: EstimateStatus.SUBMITTED } as any),
      );

      const result = await service.update(mockUserPayload, 'est-uuid', {
        status: EstimateStatus.SUBMITTED,
        version: 1,
      } as UpdateEstimateDto);

      expect(mockWorkflowService.reviseApprovedEstimateInTx).toHaveBeenCalledWith(
        mockTransactionalEntityManager,
        expect.objectContaining({
          user: mockUserPayload,
          wasApproved: true,
          targetEstimateStatus: EstimateStatus.SUBMITTED,
        }),
      );
      expect(result.status).toBe(EstimateStatus.SUBMITTED);
    });

    it('rolls back atomic unit of work when reviseApprovedEstimateInTx throws during revision (Ticket 05)', async () => {
      estimateRepository.findOne.mockResolvedValue({
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        version: 1,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.APPROVED,
        },
        revenueLines: [],
        costLines: [],
      } as unknown as Estimate);

      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        version: 1,
      });

      mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.APPROVED,
          version: 1,
        }),
      });

      mockWorkflowService.reviseApprovedEstimateInTx.mockRejectedValueOnce(
        new Error('Transaction rolled back: workflow history failure'),
      );

      estimateRepository.save.mockImplementation((entity: any) =>
        Promise.resolve({ ...entity, status: EstimateStatus.SUBMITTED } as any),
      );

      await expect(
        service.update(mockUserPayload, 'est-uuid', {
          status: EstimateStatus.SUBMITTED,
          version: 1,
        } as UpdateEstimateDto),
      ).rejects.toThrow('Transaction rolled back: workflow history failure');
    });

    it('syncs live KPIs for both update date and prior dossier.createdAt when updating an approved estimate (Bug Spec #3)', async () => {
      const priorCreatedAt = new Date('2026-11-20T09:00:00Z');
      estimateRepository.findOne.mockResolvedValue({
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        version: 1,
        dossier: {
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          status: DossierStatus.APPROVED,
          salesUserId: 'sales-uuid',
          createdBy: 'user-uuid',
          createdAt: priorCreatedAt,
        },
        revenueLines: [],
        costLines: [],
      } as unknown as Estimate);

      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...mockEstimate,
        status: EstimateStatus.APPROVED,
        version: 1,
      });

      mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'sales-uuid',
          createdBy: 'user-uuid',
          createdAt: priorCreatedAt,
          status: DossierStatus.APPROVED,
          version: 1,
        }),
      });

      estimateRepository.save.mockImplementation((entity: any) =>
        Promise.resolve({ ...entity, status: EstimateStatus.SUBMITTED } as any),
      );

      await service.update(mockUserPayload, 'est-uuid', {
        status: EstimateStatus.SUBMITTED,
        version: 1,
      } as UpdateEstimateDto);

      expect(mockKpisService.syncLiveKpisForSalesUser).toHaveBeenCalledWith(
        'org-uuid',
        'sales-uuid',
        [expect.any(Date), priorCreatedAt],
      );
    });

    it('captures point-in-time customerPhoneSnapshot, customerEmailSnapshot, and contactSnapshotAt on estimate create', async () => {
      mockDossiersService.findOne.mockResolvedValueOnce({
        id: 'dossier-uuid',
        organizationId: 'org-uuid',
        salesUserId: 'user-uuid',
        status: DossierStatus.DRAFT,
        customerId: 'cust-1',
        customer: {
          id: 'cust-1',
          phone: '+84 909 888 777',
          email: '  CLIENT@SKYLUX.VN ',
        },
      });
      mockDossierRepository.createQueryBuilder.mockReturnValueOnce({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 'dossier-uuid',
          organizationId: 'org-uuid',
          salesUserId: 'user-uuid',
          status: DossierStatus.DRAFT,
          customerId: 'cust-1',
        }),
      });
      estimateRepository.create.mockImplementation((dto) => dto as any);
      estimateRepository.save.mockImplementation((entity) =>
        Promise.resolve({ id: 'est-snap-1', ...entity } as any),
      );

      const created = await service.create(mockUserPayload, {
        dossierId: 'dossier-uuid',
      });

      expect(created.customerPhoneSnapshot).toBe('0909888777');
      expect(created.customerEmailSnapshot).toBe('client@skylux.vn');
      expect(created.contactSnapshotAt).toBeInstanceOf(Date);
    });
  });
});
