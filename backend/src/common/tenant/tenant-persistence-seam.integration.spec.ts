import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { types } from 'pg';
import { setupNumericParser } from '../../database/setup-numeric-parser';
import { TenantContext, TenantContextData } from './tenant-context';
import { TenantMiddleware } from './tenant.middleware';
import {
  TenantScopedRepository,
  createTenantScopedRepository,
} from './tenant-scoped.repository';
import { CustomersService } from '../../modules/customers/customers.service';
import { Customer } from '../../modules/customers/entities/customer.entity';
import { CustomerContact } from '../../modules/customers/entities/customer-contact.entity';
import { Dossier } from '../../modules/dossiers/entities/dossier.entity';
import { User } from '../../modules/users/entities/user.entity';
import { SuppliersService } from '../../modules/suppliers/suppliers.service';
import { Supplier } from '../../modules/suppliers/entities/supplier.entity';
import { SupplierType } from '../../modules/suppliers/entities/supplier-type.entity';
import { EstimateCostLine } from '../../modules/estimates/entities/estimate-cost-line.entity';
import { DossiersService } from '../../modules/dossiers/dossiers.service';
import { Comment } from '../../modules/dossiers/entities/comment.entity';
import { TasksService } from '../../modules/tasks/tasks.service';
import { Task } from '../../modules/tasks/entities/task.entity';
import { TaskChecklistItem } from '../../modules/tasks/entities/task-checklist-item.entity';
import { FinancialReadModelService } from '../../modules/financials/financial-read-model.service';
import { Estimate } from '../../modules/estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../../modules/estimates/entities/estimate-revenue-line.entity';
import { DossierWorkflowService } from '../../modules/approvals/dossier-workflow.service';
import { DataSource } from 'typeorm';
import { AuditLogsService } from '../../modules/audit-logs/audit-logs.service';
import { DossierAccessPolicyService } from '../../modules/dossiers/dossier-access-policy.service';
import { RedisService } from '../redis/redis.service';

/**
 * In-memory mock repository simulating TypeORM Repository<T> behavior.
 */
class MockTypeOrmRepository<T extends { id?: string; organizationId?: string }> {
  public items: T[] = [];

  constructor(initialItems: T[] = []) {
    this.items = [...initialItems];
  }

  async find(options?: any): Promise<T[]> {
    return this.items.filter((item) => {
      if (!options?.where) return true;
      const whereClauses = Array.isArray(options.where) ? options.where : [options.where];
      return whereClauses.some((clause: any) =>
        Object.entries(clause).every(([k, v]) => (item as any)[k] === v),
      );
    });
  }

  async findOne(options?: any): Promise<T | null> {
    const results = await this.find(options);
    return results[0] || null;
  }

  async findOneBy(where: any): Promise<T | null> {
    return this.findOne({ where });
  }

  async findAndCount(options?: any): Promise<[T[], number]> {
    const list = await this.find(options);
    return [list, list.length];
  }

  async count(options?: any): Promise<number> {
    const list = await this.find(options);
    return list.length;
  }

  create(data: any): any {
    if (Array.isArray(data)) {
      return data.map((d) => this.create(d));
    }
    return { ...data, id: data?.id || `id-${Math.random().toString(36).substr(2, 6)}` };
  }

  async save(entityOrEntities: any): Promise<any> {
    if (Array.isArray(entityOrEntities)) {
      const saved = entityOrEntities.map((e) => this.create(e));
      this.items.push(...saved);
      return saved;
    }
    const saved = this.create(entityOrEntities);
    const existingIdx = this.items.findIndex((item) => item.id === saved.id);
    if (existingIdx >= 0) {
      this.items[existingIdx] = saved;
    } else {
      this.items.push(saved);
    }
    return saved;
  }

  async insert(entity: any): Promise<any> {
    await this.save(entity);
    return { identifiers: [{ id: 'new-id' }] };
  }

  async update(criteria: any, partialEntity: any): Promise<any> {
    const targets = await this.find({ where: criteria });
    for (const target of targets) {
      Object.assign(target, partialEntity);
    }
    return { affected: targets.length };
  }

  async delete(criteria: any): Promise<any> {
    const targets = await this.find({ where: criteria });
    this.items = this.items.filter((item) => !targets.some((t) => t.id === item.id));
    return { affected: targets.length };
  }

  async softDelete(criteria: any): Promise<any> {
    return this.delete(criteria);
  }

  async softRemove(entity: any): Promise<any> {
    const id = entity.id;
    this.items = this.items.filter((item) => item.id !== id);
    return entity;
  }

  async remove(entity: any): Promise<any> {
    return this.softRemove(entity);
  }

  createQueryBuilder(alias: string = 'entity') {
    const state: {
      wheres: Array<{ condition: any; params: any }>;
      params: Record<string, any>;
    } = {
      wheres: [],
      params: {},
    };

    const qb: any = {
      alias,
      where: (condition: any, params?: any) => {
        state.wheres = [{ condition, params }];
        if (params) Object.assign(state.params, params);
        return qb;
      },
      andWhere: (condition: any, params?: any) => {
        state.wheres.push({ condition, params });
        if (params) Object.assign(state.params, params);
        return qb;
      },
      orWhere: (condition: any, params?: any) => {
        state.wheres.push({ condition, params });
        if (params) Object.assign(state.params, params);
        return qb;
      },
      setParameters: (params: any) => {
        Object.assign(state.params, params);
        return qb;
      },
      getSql: () => {
        return state.wheres.map((w) => (typeof w.condition === 'string' ? w.condition : '[Brackets]')).join(' AND ');
      },
      getParameters: () => ({ ...state.params }),
      leftJoinAndSelect: () => qb,
      orderBy: () => qb,
      skip: () => qb,
      take: () => qb,
      getManyAndCount: async () => {
        return [this.items, this.items.length];
      },
      getMany: async () => {
        return this.items;
      },
      getOne: async () => {
        return this.items[0] || null;
      },
    };
    return qb;
  }
}

describe('Ticket 02: Unified NUMERIC Parser & Tenant-Scoped Persistence Seam', () => {
  beforeAll(() => {
    setupNumericParser();
  });

  afterEach(() => {
    TenantContext.clear();
  });

  describe('Pillar 1: Unified NUMERIC (OID 1700) Parser', () => {
    it('should configure pg driver to parse NUMERIC OID 1700 strings into numbers', () => {
      const parser = types.getTypeParser(1700);
      expect(typeof parser).toBe('function');

      expect(parser('12345.67')).toBe(12345.67);
      expect(typeof parser('12345.67')).toBe('number');
      expect(parser('0')).toBe(0);
      expect(parser('-987654.321')).toBe(-987654.321);
      expect(parser(null)).toBeNull();
    });
  });

  describe('Pillar 2: AsyncLocalStorage TenantContext & Middleware', () => {
    it('should be undefined outside execution context', () => {
      expect(TenantContext.get()).toBeUndefined();
      expect(TenantContext.getOrganizationId()).toBeUndefined();
      expect(TenantContext.getUserId()).toBeUndefined();
      expect(() => TenantContext.requireOrganizationId()).toThrow(ForbiddenException);
    });

    it('should isolate context across asynchronous callbacks using TenantContext.run()', async () => {
      await TenantContext.run(
        { organizationId: 'org-alpha', userId: 'user-1', roles: ['SALES'] },
        async () => {
          expect(TenantContext.getOrganizationId()).toBe('org-alpha');
          expect(TenantContext.getUserId()).toBe('user-1');
          expect(TenantContext.requireOrganizationId()).toBe('org-alpha');

          // Nested isolation
          await TenantContext.run({ organizationId: 'org-beta' }, async () => {
            expect(TenantContext.getOrganizationId()).toBe('org-beta');
          });

          // Restores after nested run
          expect(TenantContext.getOrganizationId()).toBe('org-alpha');
        },
      );

      // Cleared after outer run
      expect(TenantContext.getOrganizationId()).toBeUndefined();
    });

    it('should support TenantMiddleware lifecycle on req/res', (done) => {
      const middleware = new TenantMiddleware();
      let finishCallback: () => void = () => {};

      const req: any = {};
      const res: any = {
        on: (event: string, cb: () => void) => {
          if (event === 'finish') finishCallback = cb;
        },
      };

      middleware.use(req, res, () => {
        TenantContext.setContext({ organizationId: 'org-http-1' });
        expect(TenantContext.getOrganizationId()).toBe('org-http-1');

        // Trigger finish event
        finishCallback();
        expect(TenantContext.getOrganizationId()).toBeUndefined();
        done();
      });
    });
  });

  describe('Pillar 3: TenantScopedRepository Seam Helper', () => {
    let mockRawRepo: MockTypeOrmRepository<any>;
    let scopedRepo: any;

    beforeEach(() => {
      mockRawRepo = new MockTypeOrmRepository([
        { id: 'item-alpha-1', organizationId: 'org-alpha', status: 'ACTIVE' },
        { id: 'item-alpha-2', organizationId: 'org-alpha', status: 'INACTIVE' },
        { id: 'item-beta-1', organizationId: 'org-beta', status: 'ACTIVE' },
      ]);
      scopedRepo = createTenantScopedRepository(mockRawRepo as any);
    });

    it('should automatically inject organizationId when caller omits it from find/findOne', async () => {
      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        const results = await scopedRepo.find({ where: { status: 'ACTIVE' } });
        expect(results).toHaveLength(1);
        expect(results[0].id).toBe('item-alpha-1');

        const single = await scopedRepo.findOne({ where: { id: 'item-alpha-1' } });
        expect(single).toBeDefined();
        expect(single.id).toBe('item-alpha-1');
      });
    });

    it('should immediately throw ForbiddenException when caller specifies a conflicting organizationId in read where clause', async () => {
      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        await expect(
          scopedRepo.find({ where: { organizationId: 'org-beta' } }),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          scopedRepo.findOne({ where: { id: 'item-beta-1', organizationId: 'org-beta' } }),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          scopedRepo.findOneBy({ organizationId: 'org-beta' }),
        ).rejects.toThrow(ForbiddenException);
      });
    });

    it('should automatically assign organizationId on create and save when missing', async () => {
      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        const created = scopedRepo.create({ name: 'New Item' });
        expect(created.organizationId).toBe('org-alpha');

        const saved = await scopedRepo.save({ name: 'Saved Item' });
        expect(saved.organizationId).toBe('org-alpha');
      });
    });

    it('should immediately throw ForbiddenException when caller attempts cross-tenant write', async () => {
      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        await expect(
          scopedRepo.save({ name: 'Hacked', organizationId: 'org-beta' }),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          scopedRepo.insert({ name: 'Hacked', organizationId: 'org-beta' }),
        ).rejects.toThrow(ForbiddenException);
      });
    });

    it('should automatically scope update and delete operations and block cross-tenant mutations', async () => {
      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        // Conflicting criteria throws ForbiddenException
        await expect(
          scopedRepo.update({ id: 'item-beta-1', organizationId: 'org-beta' }, { status: 'DELETED' }),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          scopedRepo.delete({ id: 'item-beta-1', organizationId: 'org-beta' }),
        ).rejects.toThrow(ForbiddenException);

        // Valid mutation within tenant succeeds
        const updateResult = await scopedRepo.update('item-alpha-1', { status: 'UPDATED' });
        expect(updateResult.affected).toBe(1);

        const deleteResult = await scopedRepo.delete('item-alpha-1');
        expect(deleteResult.affected).toBe(1);
      });
    });

    it('should automatically bind organizationId to createQueryBuilder and prevent tampering via where or orWhere', async () => {
      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        const qb = scopedRepo.createQueryBuilder('item');
        expect(qb.getSql()).toContain('item.organizationId = :__tenant_item_organizationId');
        expect(qb.getParameters().__tenant_item_organizationId).toBe('org-alpha');

        // Calling qb.where does NOT wipe out tenant condition
        qb.where('item.status = :status', { status: 'ACTIVE' });
        expect(qb.getSql()).toContain('item.organizationId = :__tenant_item_organizationId');

        // Calling qb.orWhere safely brackets and appends tenant condition
        qb.orWhere('item.code = :code', { code: 'SPECIAL' });
        expect(qb.getSql()).toContain('item.organizationId = :__tenant_item_organizationId');

        // Setting conflicting cross-tenant parameters throws ForbiddenException
        expect(() => {
          qb.setParameters({ organizationId: 'org-beta' });
        }).toThrow(ForbiddenException);

        expect(() => {
          qb.orWhere('item.code = :code', { organizationId: 'org-beta' });
        }).toThrow(ForbiddenException);
      });
    });
  });

  describe('Pillar 4: Rollout to Customers, Suppliers, Dossiers, Tasks', () => {
    let customersService: CustomersService;
    let suppliersService: SuppliersService;
    let dossiersService: DossiersService;
    let tasksService: TasksService;
    let mockCustomerRepo: MockTypeOrmRepository<any>;
    let mockSupplierRepo: MockTypeOrmRepository<any>;
    let mockDossierRepo: MockTypeOrmRepository<any>;
    let mockTaskRepo: MockTypeOrmRepository<any>;

    beforeEach(async () => {
      mockCustomerRepo = new MockTypeOrmRepository([
        { id: 'cust-1', organizationId: 'org-alpha', code: 'CUST-01', displayName: 'Customer Alpha' },
        { id: 'cust-2', organizationId: 'org-beta', code: 'CUST-02', displayName: 'Customer Beta' },
      ]);
      mockSupplierRepo = new MockTypeOrmRepository([
        { id: 'sup-1', organizationId: 'org-alpha', code: 'SUP-01', name: 'Supplier Alpha' },
        { id: 'sup-2', organizationId: 'org-beta', code: 'SUP-02', name: 'Supplier Beta' },
      ]);
      mockDossierRepo = new MockTypeOrmRepository([
        { id: 'dos-1', organizationId: 'org-alpha', code: 'DOS-01', status: 'DRAFT' },
        { id: 'dos-2', organizationId: 'org-beta', code: 'DOS-02', status: 'DRAFT' },
      ]);
      mockTaskRepo = new MockTypeOrmRepository([
        {
          id: 'task-1',
          organizationId: 'org-alpha',
          assignedTo: 'user-1',
          createdBy: 'user-1',
          title: 'Task Alpha',
          status: 'TODO',
        },
        {
          id: 'task-2',
          organizationId: 'org-beta',
          assignedTo: 'user-2',
          createdBy: 'user-2',
          title: 'Task Beta',
          status: 'TODO',
        },
      ]);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CustomersService,
          SuppliersService,
          DossiersService,
          TasksService,
          { provide: getRepositoryToken(Customer), useValue: mockCustomerRepo },
          { provide: getRepositoryToken(CustomerContact), useValue: new MockTypeOrmRepository() },
          { provide: getRepositoryToken(Supplier), useValue: mockSupplierRepo },
          { provide: getRepositoryToken(SupplierType), useValue: new MockTypeOrmRepository() },
          { provide: getRepositoryToken(EstimateCostLine), useValue: new MockTypeOrmRepository() },
          { provide: getRepositoryToken(Dossier), useValue: mockDossierRepo },
          { provide: getRepositoryToken(Comment), useValue: new MockTypeOrmRepository() },
          { provide: getRepositoryToken(Task), useValue: mockTaskRepo },
          { provide: getRepositoryToken(TaskChecklistItem), useValue: new MockTypeOrmRepository() },
          { provide: getRepositoryToken(User), useValue: new MockTypeOrmRepository([{ id: 'sales-1', organizationId: 'org-alpha' }]) },
          {
            provide: AuditLogsService,
            useValue: { record: jest.fn().mockResolvedValue(undefined) },
          },
          {
            provide: FinancialReadModelService,
            useValue: {
              getValuedTotalsForEstimates: jest.fn(),
              getSupplierTotalsByIds: jest.fn().mockResolvedValue(new Map()),
            },
          },
          {
            provide: DossierAccessPolicyService,
            useValue: {
              applyVisibilityScope: jest.fn(),
              assertCanView: jest.fn().mockResolvedValue(true),
              assertCanEdit: jest.fn().mockResolvedValue(true),
              assertCanViewDossierEntity: jest.fn().mockReturnValue(true),
              canViewDossier: jest.fn().mockReturnValue(true),
            },
          },
          {
            provide: RedisService,
            useValue: { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined) },
          },
          {
            provide: DataSource,
            useValue: {
              getRepository: jest.fn((entity) => {
                if (entity === Dossier) return mockDossierRepo;
                return new MockTypeOrmRepository();
              }),
            },
          },
        ],
      }).compile();

      customersService = module.get(CustomersService);
      suppliersService = module.get(SuppliersService);
      dossiersService = module.get(DossiersService);
      tasksService = module.get(TasksService);
    });

    it('CustomersService should enforce tenant persistence seam automatically', async () => {
      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        // Accessing org-alpha customer succeeds
        const cust = await customersService.findOne('org-alpha', 'cust-1');
        expect(cust.id).toBe('cust-1');

        // Cross-tenant customer lookup throws ForbiddenException
        await expect(
          customersService.findOne('org-beta', 'cust-2'),
        ).rejects.toThrow(ForbiddenException);
      });
    });

    it('SuppliersService should block cross-tenant access via tenant persistence seam', async () => {
      const userAlpha: any = {
        id: 'user-1',
        organizationId: 'org-alpha',
        roles: ['OPERATOR'],
        permissions: ['task.view'],
      };
      const userBeta: any = {
        id: 'user-2',
        organizationId: 'org-beta',
        roles: ['OPERATOR'],
        permissions: ['task.view'],
      };

      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        // Querying with userBeta while in org-alpha context throws ForbiddenException
        await expect(
          suppliersService.findOne(userBeta, 'sup-2'),
        ).rejects.toThrow(ForbiddenException);

        // Querying with matching userAlpha succeeds
        const sup = await suppliersService.findOne(userAlpha, 'sup-1');
        expect(sup.id).toBe('sup-1');
      });
    });

    it('DossiersService should block cross-tenant access via tenant persistence seam', async () => {
      const userAlpha: any = { id: 'user-1', organizationId: 'org-alpha', roles: ['SALES'] };
      const userBeta: any = { id: 'user-2', organizationId: 'org-beta', roles: ['SALES'] };

      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        await expect(
          dossiersService.findOne(userBeta, 'dos-2'),
        ).rejects.toThrow(ForbiddenException);

        const dos = await dossiersService.findOne(userAlpha, 'dos-1');
        expect(dos.id).toBe('dos-1');
      });
    });

    it('TasksService should block cross-tenant access via tenant persistence seam', async () => {
      const userAlpha: any = {
        id: 'user-1',
        organizationId: 'org-alpha',
        roles: ['OPERATOR'],
        permissions: ['task.view'],
      };
      const userBeta: any = {
        id: 'user-2',
        organizationId: 'org-beta',
        roles: ['OPERATOR'],
        permissions: ['task.view'],
      };

      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        await expect(
          tasksService.findOne(userBeta, 'task-2'),
        ).rejects.toThrow(ForbiddenException);

        const task = await tasksService.findOne(userAlpha, 'task-1');
        expect(task.data.id).toBe('task-1');
      });
    });
  });

  describe('Pillar 5: DossierWorkflowService & FinancialReadModelService TenantContext Integration', () => {
    let financialReadModel: FinancialReadModelService;
    let workflowService: DossierWorkflowService;

    beforeEach(async () => {
      const mockEstimateRepo = new MockTypeOrmRepository();
      const mockRevenueRepo = new MockTypeOrmRepository();
      const mockCostRepo = new MockTypeOrmRepository();

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          FinancialReadModelService,
          DossierWorkflowService,
          { provide: getRepositoryToken(Estimate), useValue: mockEstimateRepo },
          { provide: getRepositoryToken(EstimateRevenueLine), useValue: mockRevenueRepo },
          { provide: getRepositoryToken(EstimateCostLine), useValue: mockCostRepo },
          {
            provide: DataSource,
            useValue: {
              getRepository: jest.fn(() => new MockTypeOrmRepository()),
              transaction: jest.fn(async (cb) => {
                const mgr: any = {
                  getRepository: jest.fn(() => new MockTypeOrmRepository()),
                };
                return cb(mgr);
              }),
            },
          },
          {
            provide: AuditLogsService,
            useValue: { record: jest.fn().mockResolvedValue(undefined) },
          },
        ],
      }).compile();

      financialReadModel = module.get(FinancialReadModelService);
      workflowService = module.get(DossierWorkflowService);
    });

    it('FinancialReadModelService should reject cross-tenant requests and resolve matching/omitted tenant correctly', async () => {
      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        // Cross-tenant call throws ForbiddenException
        await expect(
          financialReadModel.getValuedTotalsForEstimates('org-beta', ['est-1']),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          financialReadModel.getLatestApprovedEstimateIds({ organizationId: 'org-beta' }),
        ).rejects.toThrow(ForbiddenException);

        // Matching tenant succeeds without error
        const result = await financialReadModel.getValuedTotalsForEstimates('org-alpha', []);
        expect(result.revenueGross).toBe(0);

        // Omitted organizationId automatically adopts TenantContext org-alpha
        const omittedResult = await financialReadModel.getValuedTotalsForEstimates(undefined as any, []);
        expect(omittedResult.revenueGross).toBe(0);
      });
    });

    it('DossierWorkflowService should reject cross-tenant workflow executions', async () => {
      const foreignUser: any = { id: 'user-beta', organizationId: 'org-beta', roles: ['SALES'] };

      await TenantContext.run({ organizationId: 'org-alpha' }, async () => {
        await expect(
          workflowService.submit(foreignUser, 'dos-1', {} as any),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          workflowService.findAllApprovals('org-beta', 'user-1', {} as any),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          workflowService.findOneApproval('org-beta', 'user-1', 'app-1'),
        ).rejects.toThrow(ForbiddenException);
      });
    });
  });
});
