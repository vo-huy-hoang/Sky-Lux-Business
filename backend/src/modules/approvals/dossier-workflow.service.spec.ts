import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import {
  Brackets,
  DataSource,
  EntityManager,
  OptimisticLockVersionMismatchError,
} from 'typeorm';
import {
  ApprovalStatus,
  DossierStatus,
  EstimateStatus,
} from '../../common/enums';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { ApprovalRequest } from './entities/approval-request.entity';
import { DossierWorkflowService } from './dossier-workflow.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import { CustomerAccessPolicyService } from '../customers/customer-access-policy.service';
import { createMockRepository } from '../../common/testing/typeorm-test-adapters';

describe('DossierWorkflowService', () => {
  const user = {
    id: 'sales-user',
    organizationId: 'organization-id',
    employeeCode: 'SL-001',
    fullName: 'Sales User',
    email: 'sales@example.com',
    roles: ['SALES'],
    permissions: ['dossier.update', 'dossier.view.own'],
  } satisfies CurrentUserPayload;

  const dossier = {
    id: 'dossier-id',
    organizationId: user.organizationId,
    code: 'HS-001',
    status: DossierStatus.DRAFT,
    salesUserId: user.id,
    createdBy: user.id,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  } as Dossier;

  const estimate = {
    id: 'estimate-id',
    dossierId: dossier.id,
    organizationId: user.organizationId,
    versionNo: 1,
    status: EstimateStatus.DRAFT,
  } as Estimate;

  function createService() {
    const dossierRepository = {
      findOne: jest.fn(),
      save: jest.fn(),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn(async () => dossierRepository.findOne()),
      })),
    };
    const estimateRepository = {
      findOne: jest.fn(),
      save: jest.fn(),
      createQueryBuilder: jest.fn(() => ({
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getOne: jest.fn(async () => estimateRepository.findOne()),
      })),
    };
    const approvalRepository = {
      create: jest.fn((value) => value),
      save: jest.fn(),
      findOne: jest.fn(),
    };
    const historyRepository = {
      create: jest.fn((value) => value),
      save: jest.fn(),
    };
    const manager = {
      getRepository: jest.fn((entity) => {
        if (entity === Dossier) return dossierRepository;
        if (entity === Estimate) return estimateRepository;
        if (entity === ApprovalRequest) return approvalRepository;
        return historyRepository;
      }),
    } as unknown as EntityManager;
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
      getRepository: jest.fn(() => createMockRepository()),
    } as unknown as DataSource;
    const notificationsService = {
      notify: jest.fn().mockResolvedValue({}),
    };
    const auditLogsService = {
      record: jest.fn().mockResolvedValue(undefined),
    };
    const redisService = {
      delByPattern: jest.fn().mockResolvedValue(undefined),
    };
    const dossierAccessPolicy = {
      canViewDossier: jest.fn().mockReturnValue(true),
      assertCanViewDossierEntity: jest.fn((u, d) => d),
      assertCanViewLockedDossier: jest.fn(async (_u, _r, d) => d),
      assertCanView: jest.fn().mockImplementation(async (u, id) => ({
        id,
        organizationId: u.organizationId,
        salesUserId: u.id,
      })),
      isAdmin: jest.fn((u) =>
        u.roles?.some((r: string) => ['SUPER_ADMIN', 'CEO_ADMIN'].includes(r)),
      ),
    };
    const kpisService = {
      syncLiveKpisForSalesUser: jest.fn().mockResolvedValue(undefined),
    };
    const customerAccessPolicy = new CustomerAccessPolicyService();
    return {
      service: new DossierWorkflowService(
        dataSource,
        auditLogsService as any,
        dossierAccessPolicy as any,
        notificationsService as any,
        redisService as any,
        kpisService as any,
        customerAccessPolicy,
      ),
      dossierRepository,
      estimateRepository,
      approvalRepository,
      historyRepository,
      manager,
      dataSource,
      notificationsService,
      auditLogsService,
      redisService,
      kpisService,
    };
  }

  it('submits an owned draft dossier, estimate, approval request and history together', async () => {
    const context = createService();
    context.dossierRepository.findOne.mockResolvedValue({ ...dossier });
    context.dossierRepository.save.mockImplementation((value) => value);
    context.estimateRepository.findOne.mockResolvedValue({ ...estimate });
    context.estimateRepository.save.mockImplementation((value) => value);

    const result = await context.service.submit(user, dossier.id, {
      customerId: 'customer-id',
      operatorUserId: 'operator-id',
    });

    expect(result.data.status).toBe(DossierStatus.SUBMITTED);
    expect(context.dossierRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: 'customer-id',
        operatorUserId: 'operator-id',
        status: DossierStatus.SUBMITTED,
      }),
    );
    expect(context.estimateRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: EstimateStatus.SUBMITTED }),
    );
    expect(context.approvalRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: ApprovalStatus.PENDING }),
    );
    expect(context.historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SUBMIT',
        toStatus: DossierStatus.SUBMITTED,
      }),
    );
  });

  it('dispatches notification to operator when sales submits dossier', async () => {
    const context = createService();
    const draftDossier = { ...dossier, operatorUserId: 'operator-user-2' };
    context.dossierRepository.findOne.mockResolvedValue(draftDossier);
    context.dossierRepository.save.mockImplementation((val) => val);
    context.estimateRepository.findOne.mockResolvedValue({ ...estimate });
    context.estimateRepository.save.mockImplementation((val) => val);

    await context.service.submit(user, draftDossier.id, {
      operatorUserId: 'operator-user-2',
    });

    expect(context.notificationsService.notify).toHaveBeenCalledTimes(1);
    expect(context.notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'operator-user-2',
        type: 'DOSSIER',
        title: expect.stringContaining('HS-001'),
      }),
    );
    expect((context.service as any).dataSource.getRepository).not.toHaveBeenCalled();
  });

  it('rejects CEO_ADMIN approval directly from DRAFT status', async () => {
    const context = createService();
    context.dossierRepository.findOne.mockResolvedValue({
      ...dossier,
      status: DossierStatus.DRAFT,
    });
    const ceoUser = {
      ...user,
      id: 'ceo-admin-id',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };

    await expect(
      context.service.approve(ceoUser, dossier.id, {}),
    ).rejects.toThrow(ConflictException);
  });

  it('falls back to notifying active OPERATOR and CEO_ADMIN users in same org when SUBMIT has no operatorUserId', async () => {
    const context = createService();
    const draftDossier = { ...dossier, operatorUserId: null };
    context.dossierRepository.findOne.mockResolvedValue(draftDossier);
    context.dossierRepository.save.mockImplementation((val) => val);
    context.estimateRepository.findOne.mockResolvedValue({ ...estimate });
    context.estimateRepository.save.mockImplementation((val) => val);

    const userQb = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'operator-fallback-1' },
        { id: 'ceo-fallback-1' },
        { id: user.id },
      ]),
    };
    (context.service as any).dataSource.getRepository = jest.fn(() => ({
      createQueryBuilder: jest.fn(() => userQb),
    }));

    await context.service.submit(user, draftDossier.id, {});

    expect(context.notificationsService.notify).toHaveBeenCalledTimes(2);
    expect(context.notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: user.organizationId,
        userId: 'operator-fallback-1',
        type: 'DOSSIER',
        linkUrl: `/dossiers/${dossier.id}`,
        title: expect.stringContaining('HS-001'),
        metadata: { dossierId: dossier.id, action: 'SUBMIT' },
      }),
    );
    expect(context.notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: user.organizationId,
        userId: 'ceo-fallback-1',
        type: 'DOSSIER',
        linkUrl: `/dossiers/${dossier.id}`,
        title: expect.stringContaining('HS-001'),
        metadata: { dossierId: dossier.id, action: 'SUBMIT' },
      }),
    );
  });

  it('falls back to notifying active OPERATOR and CEO_ADMIN users when RESUBMIT has no operatorUserId', async () => {
    const context = createService();
    const needChangesDossier = {
      ...dossier,
      status: DossierStatus.NEED_CHANGES,
      operatorUserId: undefined,
    };
    context.dossierRepository.findOne.mockResolvedValue(needChangesDossier);
    context.dossierRepository.save.mockImplementation((val) => val);
    context.estimateRepository.findOne.mockResolvedValue({
      ...estimate,
      status: EstimateStatus.NEED_CHANGES,
    });
    context.estimateRepository.save.mockImplementation((val) => val);

    const userQb = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'operator-fallback-2' },
        { id: 'ceo-fallback-2' },
      ]),
    };
    (context.service as any).dataSource.getRepository = jest.fn(() => ({
      createQueryBuilder: jest.fn(() => userQb),
    }));

    await context.service.resubmit(user, needChangesDossier.id, {
      note: 'Đã bổ sung dự toán',
    });

    expect(context.notificationsService.notify).toHaveBeenCalledTimes(2);
    expect(context.notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'operator-fallback-2',
        metadata: { dossierId: dossier.id, action: 'RESUBMIT' },
      }),
    );
    expect(context.notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'ceo-fallback-2',
        metadata: { dossierId: dossier.id, action: 'RESUBMIT' },
      }),
    );
  });

  it('rejects an approval of a draft dossier', async () => {
    const context = createService();
    context.dossierRepository.findOne.mockResolvedValue({ ...dossier, status: DossierStatus.DRAFT });
    const operator = { ...user, roles: ['OPERATOR'] };

    await expect(
      context.service.approve(operator, dossier.id, {}),
    ).rejects.toThrow(ConflictException);
  });

  describe('Direct Approval from SUBMITTED and RESUBMITTED (Ticket 03)', () => {
    it('allows direct approval from SUBMITTED status without requiring intermediate START_REVIEW step', async () => {
      const context = createService();
      const submittedDossier = {
        ...dossier,
        status: DossierStatus.SUBMITTED,
        operatorUserId: null,
      };
      const submittedEstimate = {
        ...estimate,
        status: EstimateStatus.SUBMITTED,
      };
      const pendingApproval = {
        id: 'approval-req-1',
        dossierId: dossier.id,
        estimateId: estimate.id,
        organizationId: user.organizationId,
        status: ApprovalStatus.PENDING,
      };

      context.dossierRepository.findOne.mockResolvedValue(submittedDossier);
      context.dossierRepository.save.mockImplementation((val) => val);
      context.estimateRepository.findOne.mockResolvedValue(submittedEstimate);
      context.estimateRepository.save.mockImplementation((val) => val);
      context.approvalRepository.findOne.mockResolvedValue(pendingApproval);
      context.approvalRepository.save.mockImplementation((val) => val);

      const operatorUser = {
        ...user,
        id: 'operator-assigned-id',
        roles: ['OPERATOR'],
        permissions: ['dossier.approve', 'dossier.view.all'],
      };

      const result = await context.service.approve(operatorUser, dossier.id, {
        note: 'Duyệt nhanh trực tiếp từ hàng chờ SUBMITTED',
      });

      expect(result.data.status).toBe(DossierStatus.APPROVED);
      expect(context.dossierRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: DossierStatus.APPROVED,
          operatorUserId: 'operator-assigned-id',
        }),
      );
      expect(context.estimateRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: EstimateStatus.APPROVED,
          approvedBy: 'operator-assigned-id',
        }),
      );
      expect(context.approvalRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: ApprovalStatus.APPROVED,
          reviewerUserId: 'operator-assigned-id',
          comment: 'Duyệt nhanh trực tiếp từ hàng chờ SUBMITTED',
        }),
      );
      expect(context.historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          fromStatus: DossierStatus.SUBMITTED,
          toStatus: DossierStatus.APPROVED,
          action: 'APPROVE',
          actorUserId: 'operator-assigned-id',
        }),
      );
      expect(context.notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: submittedDossier.salesUserId,
          type: 'DOSSIER',
          title: expect.stringContaining('đã được phê duyệt'),
        }),
      );
    });

    it('allows CEO direct approval from SUBMITTED without overwriting operatorUserId', async () => {
      const context = createService();
      const submittedDossier = {
        ...dossier,
        status: DossierStatus.SUBMITTED,
        operatorUserId: null,
      };
      const submittedEstimate = {
        ...estimate,
        status: EstimateStatus.SUBMITTED,
      };

      context.dossierRepository.findOne.mockResolvedValue(submittedDossier);
      context.dossierRepository.save.mockImplementation((val) => val);
      context.estimateRepository.findOne.mockResolvedValue(submittedEstimate);
      context.estimateRepository.save.mockImplementation((val) => val);
      context.approvalRepository.findOne.mockResolvedValue(null);
      context.approvalRepository.save.mockImplementation((val) => val);
      context.approvalRepository.create.mockImplementation((val) => val);

      const ceoUser = {
        ...user,
        id: 'ceo-admin-id',
        roles: ['CEO_ADMIN'],
        permissions: ['dossier.approve', 'dossier.view.all'],
      };

      const result = await context.service.approve(ceoUser, dossier.id, {
        note: 'CEO phê duyệt trực tiếp',
      });

      expect(result.data.status).toBe(DossierStatus.APPROVED);
      expect(context.dossierRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: DossierStatus.APPROVED,
          operatorUserId: null,
        }),
      );
      expect(context.approvalRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          stepCode: 'EXECUTIVE_APPROVAL',
          reviewerUserId: 'ceo-admin-id',
        }),
      );
    });

    it('allows direct approval from RESUBMITTED status and preserves existing operatorUserId', async () => {
      const context = createService();
      const resubmittedDossier = {
        ...dossier,
        status: DossierStatus.RESUBMITTED,
        operatorUserId: 'existing-operator-id',
      };
      const submittedEstimate = {
        ...estimate,
        status: EstimateStatus.SUBMITTED,
      };

      context.dossierRepository.findOne.mockResolvedValue(resubmittedDossier);
      context.dossierRepository.save.mockImplementation((val) => val);
      context.estimateRepository.findOne.mockResolvedValue(submittedEstimate);
      context.estimateRepository.save.mockImplementation((val) => val);
      context.approvalRepository.findOne.mockResolvedValue(null);
      context.approvalRepository.save.mockImplementation((val) => val);

      const ceoUser = {
        ...user,
        id: 'ceo-user-id',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      };

      const result = await context.service.approve(ceoUser, dossier.id, {
        note: 'CEO phê duyệt nhanh hồ sơ sau khi sales bổ sung',
      });

      expect(result.data.status).toBe(DossierStatus.APPROVED);
      expect(context.dossierRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: DossierStatus.APPROVED,
          operatorUserId: 'existing-operator-id',
        }),
      );
      expect(context.approvalRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: ApprovalStatus.APPROVED,
          reviewerUserId: 'ceo-user-id',
        }),
      );
    });
  });

  it('purges tenant dashboard cache via delByPattern on workflow transition', async () => {
    const context = createService();
    context.dossierRepository.findOne.mockResolvedValue({ ...dossier });
    context.dossierRepository.save.mockImplementation((value) => value);
    context.estimateRepository.findOne.mockResolvedValue({ ...estimate });
    context.estimateRepository.save.mockImplementation((value) => value);

    await context.service.submit(user, dossier.id, {
      customerId: 'customer-id',
    });

    expect(context.redisService.delByPattern).toHaveBeenCalledWith(
      `dashboard:*${user.organizationId}*`,
    );
  });

  describe('Pessimistic & Optimistic Locking (Ticket 06)', () => {
    it('rejects stale version in workflow transition with 409 Conflict without saving', async () => {
      const dossierRepository = {
        createQueryBuilder: jest.fn(() => ({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({
            ...dossier,
            status: DossierStatus.IN_REVIEW,
            version: 3,
          }),
        })),
        save: jest.fn(),
      };
      const estimateRepository = {
        createQueryBuilder: jest.fn(() => ({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({ ...estimate }),
        })),
        save: jest.fn(),
      };
      const manager = {
        getRepository: jest.fn((entity) => {
          if (entity === Dossier) return dossierRepository;
          if (entity === Estimate) return estimateRepository;
          return { create: jest.fn((v) => v), save: jest.fn() };
        }),
      } as unknown as EntityManager;
      const dataSource = {
        transaction: jest.fn((cb: any) => cb(manager)),
        getRepository: jest.fn(),
      } as unknown as DataSource;

      const service = new DossierWorkflowService(
        dataSource,
        { record: jest.fn().mockResolvedValue(undefined) } as any,
      );
      const operator = { ...user, roles: ['OPERATOR'] };

      await expect(
        service.approve(operator, dossier.id, { version: 2 } as any),
      ).rejects.toThrow(ConflictException);
      expect(dossierRepository.save).not.toHaveBeenCalled();
    });

    it('serializes two concurrent approve requests via pessimistic_write so only one succeeds and the second fails with 409', async () => {
      let currentDossier = {
        ...dossier,
        status: DossierStatus.IN_REVIEW,
        version: 1,
      };
      let currentEstimate = {
        ...estimate,
        status: EstimateStatus.IN_REVIEW,
        version: 1,
      };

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

      const dataSource = {
        transaction: jest.fn(async (cb: any) => {
          let release: (() => void) | undefined;
          let pendingDossier: typeof currentDossier | undefined;
          let pendingEstimate: typeof currentEstimate | undefined;

          const dossierRepo = {
            createQueryBuilder: jest.fn(() => ({
              setLock: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              andWhere: jest.fn().mockReturnThis(),
              getOne: jest.fn(async () => {
                release = await acquireLock();
                return { ...currentDossier };
              }),
            })),
            save: jest.fn(async (d: any) => {
              await new Promise((r) => setTimeout(r, 15));
              pendingDossier = { ...d, version: (d.version ?? 1) + 1 };
              return pendingDossier;
            }),
          };

          const estimateRepo = {
            createQueryBuilder: jest.fn(() => ({
              setLock: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              andWhere: jest.fn().mockReturnThis(),
              orderBy: jest.fn().mockReturnThis(),
              getOne: jest.fn(async () => ({ ...currentEstimate })),
            })),
            save: jest.fn(async (e: any) => {
              pendingEstimate = { ...e, version: (e.version ?? 1) + 1 };
              return pendingEstimate;
            }),
          };

          const approvalRepo = {
            findOne: jest.fn().mockResolvedValue(null),
            create: jest.fn((v: any) => v),
            save: jest.fn(async (v: any) => v),
          };
          const historyRepo = {
            create: jest.fn((v: any) => v),
            save: jest.fn(async (v: any) => v),
          };

          const manager = {
            getRepository: jest.fn((entity) => {
              if (entity === Dossier) return dossierRepo;
              if (entity === Estimate) return estimateRepo;
              if (entity === ApprovalRequest) return approvalRepo;
              return historyRepo;
            }),
          } as unknown as EntityManager;

          try {
            const res = await cb(manager);
            if (pendingDossier) currentDossier = pendingDossier;
            if (pendingEstimate) currentEstimate = pendingEstimate;
            return res;
          } finally {
            release?.();
          }
        }),
        getRepository: jest.fn(),
      } as unknown as DataSource;

      const service = new DossierWorkflowService(
        dataSource,
        { record: jest.fn().mockResolvedValue(undefined) } as any,
      );
      const operator = { ...user, roles: ['OPERATOR'] };

      const results = await Promise.allSettled([
        service.approve(operator, dossier.id, {}),
        service.approve(operator, dossier.id, {}),
      ]);

      const fulfilled = results.filter(
        (r) => r.status === 'fulfilled',
      ) as PromiseFulfilledResult<any>[];
      const rejected = results.filter(
        (r) => r.status === 'rejected',
      ) as PromiseRejectedResult[];

      expect(fulfilled).toHaveLength(1);
      expect(fulfilled[0].value.data.status).toBe(DossierStatus.APPROVED);
      expect(fulfilled[0].value.data.version).toBe(2);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBeInstanceOf(ConflictException);
      expect(currentDossier.status).toBe(DossierStatus.APPROVED);
      expect(currentDossier.version).toBe(2);
    });

    it('maps OptimisticLockVersionMismatchError to 409 ConflictException during workflow save', async () => {
      const dossierRepository = {
        createQueryBuilder: jest.fn(() => ({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({
            ...dossier,
            status: DossierStatus.IN_REVIEW,
            version: 1,
          }),
        })),
        save: jest
          .fn()
          .mockRejectedValue(
            new OptimisticLockVersionMismatchError('Dossier', 1, 2),
          ),
      };
      const estimateRepository = {
        createQueryBuilder: jest.fn(() => ({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({ ...estimate }),
        })),
        save: jest.fn(),
      };
      const manager = {
        getRepository: jest.fn((entity) => {
          if (entity === Dossier) return dossierRepository;
          if (entity === Estimate) return estimateRepository;
          return { create: jest.fn((v) => v), save: jest.fn() };
        }),
      } as unknown as EntityManager;
      const dataSource = {
        transaction: jest.fn((cb: any) => cb(manager)),
        getRepository: jest.fn(),
      } as unknown as DataSource;

      const service = new DossierWorkflowService(
        dataSource,
        { record: jest.fn().mockResolvedValue(undefined) } as any,
      );
      const operator = { ...user, roles: ['OPERATOR'] };

      await expect(
        service.approve(operator, dossier.id, {}),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('PostgreSQL pessimistic_write + outer-join regression guard', () => {
    function buildLockHarness(
      dossierRepository: Record<string, any>,
      estimateOverride: Partial<Estimate> = {},
    ) {
      const estimateRepository = {
        createQueryBuilder: jest.fn(() => ({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({ ...estimate, ...estimateOverride }),
        })),
        save: jest.fn(async (v: any) => v),
      };
      const manager = {
        getRepository: jest.fn((entity) => {
          if (entity === Dossier) return dossierRepository;
          if (entity === Estimate) return estimateRepository;
          return {
            create: jest.fn((v: any) => v),
            save: jest.fn(async (v: any) => v),
            findOne: jest.fn(),
          };
        }),
      } as unknown as EntityManager;
      const dataSource = {
        transaction: jest.fn((cb: any) => cb(manager)),
        getRepository: jest.fn(),
      } as unknown as DataSource;
      const accessPolicy = new DossierAccessPolicyService(dossierRepository as any);
      return new DossierWorkflowService(
        dataSource,
        { record: jest.fn().mockResolvedValue(undefined) } as any,
        accessPolicy,
      );
    }

    it('submits a DRAFT dossier without combining un-scoped FOR UPDATE with outer joins (PostgreSQL 0A000)', async () => {
      let lockedAllTables = false;
      let usedOuterJoin = false;
      const findOne = jest.fn();
      const dossierRepository = {
        findOne,
        save: jest.fn(async (v: any) => v),
        createQueryBuilder: jest.fn(() => {
          const qb: any = {
            setLock: jest.fn((_mode: string, _onLocked?: any, lockTables?: string[]) => {
              if (!lockTables || lockTables.length === 0) {
                lockedAllTables = true;
              }
              return qb;
            }),
            leftJoinAndSelect: jest.fn(() => {
              usedOuterJoin = true;
              return qb;
            }),
            leftJoin: jest.fn(() => {
              usedOuterJoin = true;
              return qb;
            }),
            where: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            getOne: jest.fn(async () => {
              if (lockedAllTables && usedOuterJoin) {
                throw new Error(
                  'FOR UPDATE cannot be applied to the nullable side of an outer join',
                );
              }
              return { ...dossier, status: DossierStatus.DRAFT };
            }),
          };
          return qb;
        }),
      };

      const service = buildLockHarness(dossierRepository);
      const result = await service.submit(user, dossier.id, {});
      expect(result.data.status).toBe(DossierStatus.SUBMITTED);
      expect(usedOuterJoin).toBe(false);
      expect(findOne).not.toHaveBeenCalled();
    });

    it('loads team relations separately for dossier.view.team (salesUser, partial operatorUser, and denies cross-department)', async () => {
      const teamOperator: CurrentUserPayload = {
        ...user,
        id: 'team-op-1',
        departmentId: 'dept-1',
        roles: ['OPERATOR'],
        permissions: ['dossier.update', 'dossier.view.team'],
      };

      const createLockedRepo = (
        lockedDossier: Record<string, any>,
        hydratedDossier: Record<string, any>,
      ) => ({
        findOne: jest.fn().mockResolvedValue(hydratedDossier),
        save: jest.fn(async (v: any) => v),
        createQueryBuilder: jest.fn(() => ({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(lockedDossier),
        })),
      });

      // 1. Matches via salesUser.departmentId
      const salesRepo = createLockedRepo(
        {
          ...dossier,
          salesUserId: 'teammate-sales',
          createdBy: 'teammate-sales',
          status: DossierStatus.SUBMITTED,
        },
        {
          ...dossier,
          salesUser: {
            id: 'teammate-sales',
            organizationId: user.organizationId,
            departmentId: 'dept-1',
          },
        },
      );
      const salesMatch = await buildLockHarness(salesRepo, {
        status: EstimateStatus.SUBMITTED,
      }).startReview(teamOperator, dossier.id, {});
      expect(salesMatch.data.status).toBe(DossierStatus.IN_REVIEW);
      expect(salesRepo.findOne).toHaveBeenCalledWith({
        where: { id: dossier.id, organizationId: user.organizationId },
        relations: { salesUser: true, operatorUser: true },
      });

      // 2. Partial relation pre-populated (salesUser in other dept) still hydrates operatorUser
      const operatorRepo = createLockedRepo(
        {
          ...dossier,
          salesUserId: 'other-sales',
          operatorUserId: 'team-op-1',
          createdBy: 'other-sales',
          salesUser: {
            id: 'other-sales',
            organizationId: user.organizationId,
            departmentId: 'dept-other',
          },
          status: DossierStatus.IN_REVIEW,
        },
        {
          ...dossier,
          operatorUser: {
            id: 'team-op-1',
            organizationId: user.organizationId,
            departmentId: 'dept-1',
          },
        },
      );
      const operatorMatch = await buildLockHarness(operatorRepo, {
        status: EstimateStatus.IN_REVIEW,
      }).approve(teamOperator, dossier.id, {});
      expect(operatorMatch.data.status).toBe(DossierStatus.APPROVED);
      expect(operatorRepo.findOne).toHaveBeenCalledTimes(1);

      // 3. Cross-department user is denied with NotFoundException
      const crossDeptRepo = createLockedRepo(
        {
          ...dossier,
          salesUserId: 'other-sales',
          operatorUserId: 'other-op',
          createdBy: 'other-sales',
          status: DossierStatus.SUBMITTED,
        },
        {
          ...dossier,
          salesUser: {
            id: 'other-sales',
            organizationId: user.organizationId,
            departmentId: 'dept-other',
          },
          operatorUser: {
            id: 'other-op',
            organizationId: user.organizationId,
            departmentId: 'dept-other',
          },
        },
      );
      await expect(
        buildLockHarness(crossDeptRepo, {
          status: EstimateStatus.SUBMITTED,
        }).startReview(teamOperator, dossier.id, {}),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('Approvals Visibility Scoping via DossierAccessPolicy', () => {
    const orgId = 'org-1';
    const salesA: CurrentUserPayload = {
      id: 'sales-a',
      organizationId: orgId,
      employeeCode: 'SL-A',
      fullName: 'Sales A',
      email: 'sales-a@skylux.com',
      roles: ['SALES'],
      permissions: ['dossier.view.own', 'approval.view'],
    };
    const salesB: CurrentUserPayload = {
      id: 'sales-b',
      organizationId: orgId,
      employeeCode: 'SL-B',
      fullName: 'Sales B',
      email: 'sales-b@skylux.com',
      roles: ['SALES'],
      permissions: ['dossier.view.own', 'approval.view'],
    };
    const operatorUser: CurrentUserPayload = {
      id: 'operator-1',
      organizationId: orgId,
      employeeCode: 'OP-1',
      fullName: 'Operator One',
      email: 'operator@skylux.com',
      roles: ['OPERATOR'],
      permissions: ['dossier.view.all', 'approval.view'],
    };
    const ceoAdmin: CurrentUserPayload = {
      id: 'ceo-1',
      organizationId: orgId,
      employeeCode: 'CEO-1',
      fullName: 'CEO Admin',
      email: 'ceo@skylux.com',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };

    const records: ApprovalRequest[] = [
      {
        id: 'appr-sales-a-unassigned',
        organizationId: orgId,
        dossierId: 'dossier-a',
        estimateId: 'est-a',
        stepNo: 1,
        stepCode: 'OPERATOR_REVIEW',
        reviewerUserId: undefined,
        status: ApprovalStatus.PENDING,
        requestedAt: new Date('2026-12-01T10:00:00Z'),
        dossier: {
          id: 'dossier-a',
          organizationId: orgId,
          code: 'HS-A',
          name: 'Dossier A',
          salesUserId: salesA.id,
          createdBy: salesA.id,
        } as Dossier,
      } as ApprovalRequest,
      {
        id: 'appr-sales-b-unassigned',
        organizationId: orgId,
        dossierId: 'dossier-b',
        estimateId: 'est-b',
        stepNo: 1,
        stepCode: 'OPERATOR_REVIEW',
        reviewerUserId: undefined,
        status: ApprovalStatus.PENDING,
        requestedAt: new Date('2026-12-01T11:00:00Z'),
        dossier: {
          id: 'dossier-b',
          organizationId: orgId,
          code: 'HS-B',
          name: 'Dossier B',
          salesUserId: salesB.id,
          createdBy: salesB.id,
        } as Dossier,
      } as ApprovalRequest,
      {
        id: 'appr-assigned-to-sales-b',
        organizationId: orgId,
        dossierId: 'dossier-a',
        estimateId: 'est-a-2',
        stepNo: 2,
        stepCode: 'PEER_REVIEW',
        reviewerUserId: salesB.id,
        status: ApprovalStatus.PENDING,
        requestedAt: new Date('2026-12-01T12:00:00Z'),
        dossier: {
          id: 'dossier-a',
          organizationId: orgId,
          code: 'HS-A',
          name: 'Dossier A',
          salesUserId: salesA.id,
          createdBy: salesA.id,
        } as Dossier,
      } as ApprovalRequest,
      {
        id: 'appr-assigned-to-operator',
        organizationId: orgId,
        dossierId: 'dossier-a',
        estimateId: 'est-a-3',
        stepNo: 1,
        stepCode: 'OPERATOR_REVIEW',
        reviewerUserId: operatorUser.id,
        status: ApprovalStatus.APPROVED,
        requestedAt: new Date('2026-12-01T09:00:00Z'),
        dossier: {
          id: 'dossier-a',
          organizationId: orgId,
          code: 'HS-A',
          name: 'Dossier A',
          salesUserId: salesA.id,
          createdBy: salesA.id,
        } as Dossier,
      } as ApprovalRequest,
      {
        id: 'appr-other-org',
        organizationId: 'org-2',
        dossierId: 'dossier-other-org',
        estimateId: 'est-other',
        stepNo: 1,
        stepCode: 'OPERATOR_REVIEW',
        reviewerUserId: undefined,
        status: ApprovalStatus.PENDING,
        requestedAt: new Date('2026-12-01T13:00:00Z'),
        dossier: {
          id: 'dossier-other-org',
          organizationId: 'org-2',
          code: 'HS-OTHER',
          name: 'Other Org',
          salesUserId: salesB.id,
          createdBy: salesB.id,
        } as Dossier,
      } as ApprovalRequest,
    ];

    function evalSqlCondition(
      clause: string,
      params: Record<string, any>,
      row: ApprovalRequest,
    ): boolean {
      const normalized = clause.trim();
      if (normalized === '1 = 0') return false;
      if (normalized === 'approval.id = :id') return row.id === params.id;
      if (normalized === 'approval.organizationId = :organizationId') {
        return row.organizationId === params.organizationId;
      }
      if (normalized === 'approval.status = :status') {
        return row.status === params.status;
      }
      if (normalized === 'approval.reviewerUserId IS NULL') {
        return row.reviewerUserId == null;
      }
      if (
        normalized === 'approval.reviewerUserId = :reviewerUserId' ||
        normalized === 'approval.reviewerUserId = :approvalReviewerUserId'
      ) {
        const expected =
          params.reviewerUserId ?? params.approvalReviewerUserId;
        return row.reviewerUserId === expected;
      }
      if (
        normalized ===
        '(approval.reviewerUserId = :userId OR approval.reviewerUserId IS NULL)'
      ) {
        return (
          row.reviewerUserId === params.userId || row.reviewerUserId == null
        );
      }
      if (normalized.includes('dossier.salesUserId = :userId')) {
        return (
          row.dossier?.salesUserId === params.userId ||
          row.dossier?.operatorUserId === params.userId ||
          row.dossier?.createdBy === params.userId
        );
      }
      if (normalized.includes('.departmentId = :departmentId')) {
        return (
          row.dossier?.salesUser?.departmentId === params.departmentId ||
          row.dossier?.operatorUser?.departmentId === params.departmentId
        );
      }
      throw new Error(`Unhandled SQL clause in test harness: ${clause}`);
    }

    type Predicate = (row: ApprovalRequest) => boolean;

    function createWhereExpr() {
      const steps: Array<{ op: 'AND' | 'OR'; fn: Predicate }> = [];
      const builder: any = {
        where(expr: string | Brackets, params: Record<string, any> = {}) {
          steps.length = 0;
          steps.push({ op: 'AND', fn: toPredicate(expr, params) });
          return builder;
        },
        andWhere(expr: string | Brackets, params: Record<string, any> = {}) {
          steps.push({ op: 'AND', fn: toPredicate(expr, params) });
          return builder;
        },
        orWhere(expr: string | Brackets, params: Record<string, any> = {}) {
          steps.push({ op: 'OR', fn: toPredicate(expr, params) });
          return builder;
        },
        evaluate(row: ApprovalRequest): boolean {
          if (steps.length === 0) return true;
          let acc = steps[0].fn(row);
          for (let i = 1; i < steps.length; i++) {
            if (steps[i].op === 'AND') acc = acc && steps[i].fn(row);
            else acc = acc || steps[i].fn(row);
          }
          return acc;
        },
      };
      return builder;
    }

    function toPredicate(
      expr: string | Brackets,
      params: Record<string, any>,
    ): Predicate {
      if (expr instanceof Brackets) {
        const sub = createWhereExpr();
        expr.whereFactory(sub);
        return (row) => sub.evaluate(row);
      }
      return (row) => evalSqlCondition(expr, params, row);
    }

    function createApprovalReadService(withPolicy = true) {
      const approvalRepo = {
        createQueryBuilder: jest.fn(() => {
          const whereExpr = createWhereExpr();
          let skipCount = 0;
          let takeCount = 100;
          const qb: any = {
            leftJoin: jest.fn().mockReturnThis(),
            leftJoinAndSelect: jest.fn().mockReturnThis(),
            where: jest.fn((expr, params) => {
              whereExpr.where(expr, params);
              return qb;
            }),
            andWhere: jest.fn((expr, params) => {
              whereExpr.andWhere(expr, params);
              return qb;
            }),
            orWhere: jest.fn((expr, params) => {
              whereExpr.orWhere(expr, params);
              return qb;
            }),
            orderBy: jest.fn().mockReturnThis(),
            skip: jest.fn((n: number) => {
              skipCount = n;
              return qb;
            }),
            take: jest.fn((n: number) => {
              takeCount = n;
              return qb;
            }),
            getManyAndCount: jest.fn(async () => {
              const matched = records
                .filter((row) => whereExpr.evaluate(row))
                .sort(
                  (a, b) => b.requestedAt.getTime() - a.requestedAt.getTime(),
                );
              return [
                matched.slice(skipCount, skipCount + takeCount),
                matched.length,
              ];
            }),
            getOne: jest.fn(async () => {
              return records.find((row) => whereExpr.evaluate(row)) ?? null;
            }),
          };
          return qb;
        }),
      };

      const dataSource = {
        getRepository: jest.fn((entity) => {
          if (entity === ApprovalRequest) return approvalRepo;
          return createMockRepository();
        }),
      } as unknown as DataSource;

      const accessPolicy = withPolicy
        ? new DossierAccessPolicyService({} as any)
        : undefined;

      return new DossierWorkflowService(
        dataSource,
        { record: jest.fn().mockResolvedValue(undefined) } as any,
        accessPolicy,
      );
    }

    it('hides SALES_A unassigned (reviewerUserId IS NULL) approval requests from SALES_B in findAllApprovals', async () => {
      const service = createApprovalReadService();

      const resB = await service.findAllApprovals(salesB, {
        page: 1,
        pageSize: 20,
      });
      expect(resB.data.map((d) => d.id)).toEqual([
        'appr-assigned-to-sales-b',
        'appr-sales-b-unassigned',
      ]);
      expect(resB.meta.total).toBe(2);

      const resA = await service.findAllApprovals(salesA, {
        page: 1,
        pageSize: 20,
      });
      expect(resA.data.map((d) => d.id)).toEqual(['appr-sales-a-unassigned']);
      expect(resA.meta.total).toBe(1);
    });

    it('allows OPERATOR and CEO_ADMIN to see all organization approval requests including reviewerUserId IS NULL', async () => {
      const service = createApprovalReadService();

      const opRes = await service.findAllApprovals(operatorUser, {
        page: 1,
        pageSize: 20,
      });
      expect(opRes.data.map((d) => d.id)).toEqual([
        'appr-assigned-to-sales-b',
        'appr-sales-b-unassigned',
        'appr-sales-a-unassigned',
        'appr-assigned-to-operator',
      ]);
      expect(opRes.meta.total).toBe(4);

      const ceoRes = await service.findAllApprovals(ceoAdmin, {
        page: 1,
        pageSize: 20,
      });
      expect(ceoRes.data.map((d) => d.id)).toEqual([
        'appr-assigned-to-sales-b',
        'appr-sales-b-unassigned',
        'appr-sales-a-unassigned',
        'appr-assigned-to-operator',
      ]);
      expect(ceoRes.meta.total).toBe(4);
    });

    it('throws NotFoundException when SALES_B calls findOneApproval on SALES_A unassigned request, while allowing SALES_A, OPERATOR, and CEO_ADMIN', async () => {
      const service = createApprovalReadService();

      await expect(
        service.findOneApproval(salesB, 'appr-sales-a-unassigned'),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.findOneApproval(salesB, 'appr-sales-b-unassigned'),
      ).resolves.toMatchObject({ data: { id: 'appr-sales-b-unassigned' } });

      await expect(
        service.findOneApproval(salesB, 'appr-assigned-to-sales-b'),
      ).resolves.toMatchObject({ data: { id: 'appr-assigned-to-sales-b' } });

      await expect(
        service.findOneApproval(salesA, 'appr-sales-a-unassigned'),
      ).resolves.toMatchObject({ data: { id: 'appr-sales-a-unassigned' } });

      await expect(
        service.findOneApproval(operatorUser, 'appr-sales-a-unassigned'),
      ).resolves.toMatchObject({ data: { id: 'appr-sales-a-unassigned' } });

      await expect(
        service.findOneApproval(ceoAdmin, 'appr-sales-a-unassigned'),
      ).resolves.toMatchObject({ data: { id: 'appr-sales-a-unassigned' } });
    });

    it('fails closed for reviewer with approval.view only (no dossier.view.*) and when policy service is absent', async () => {
      const reviewerOnly: CurrentUserPayload = {
        id: salesB.id,
        organizationId: orgId,
        employeeCode: 'REV-1',
        fullName: 'Reviewer Only',
        email: 'reviewer@skylux.com',
        roles: ['SALES'],
        permissions: ['approval.view'],
      };

      const serviceWithPolicy = createApprovalReadService(true);
      const resPolicy = await serviceWithPolicy.findAllApprovals(reviewerOnly, {
        page: 1,
        pageSize: 20,
      });
      expect(resPolicy.data.map((d) => d.id)).toEqual([
        'appr-assigned-to-sales-b',
      ]);

      await expect(
        serviceWithPolicy.findOneApproval(
          reviewerOnly,
          'appr-sales-b-unassigned',
        ),
      ).rejects.toThrow(NotFoundException);

      const serviceWithoutPolicy = createApprovalReadService(false);
      const resNoPolicy = await serviceWithoutPolicy.findAllApprovals(salesA, {
        page: 1,
        pageSize: 20,
      });
      expect(resNoPolicy.data).toEqual([]);
      await expect(
        serviceWithoutPolicy.findOneApproval(salesA, 'appr-sales-a-unassigned'),
      ).rejects.toThrow(NotFoundException);
    });

    it('syncs live KPIs for both approval date and prior dossier.createdAt when approving a dossier (Bug Spec #3)', async () => {
      const context = createService();
      const createdAtNov = new Date('2026-11-25T08:00:00Z');
      const submittedDossier = {
        ...dossier,
        status: DossierStatus.SUBMITTED,
        createdAt: createdAtNov,
      };
      const submittedEstimate = {
        ...estimate,
        status: EstimateStatus.SUBMITTED,
      };
      const pendingApproval = {
        id: 'approval-req-kpi-1',
        dossierId: dossier.id,
        estimateId: estimate.id,
        organizationId: user.organizationId,
        status: ApprovalStatus.PENDING,
      };

      context.dossierRepository.findOne.mockResolvedValue(submittedDossier);
      context.dossierRepository.save.mockImplementation((val) => val);
      context.estimateRepository.findOne.mockResolvedValue(submittedEstimate);
      context.estimateRepository.save.mockImplementation((val) => val);
      context.approvalRepository.findOne.mockResolvedValue(pendingApproval);
      context.approvalRepository.save.mockImplementation((val) => val);

      const operatorUser = {
        ...user,
        id: 'operator-assigned-id',
        roles: ['OPERATOR'],
        permissions: ['dossier.approve', 'dossier.view.all'],
      };

      await context.service.approve(operatorUser, dossier.id, {});

      expect(context.kpisService.syncLiveKpisForSalesUser).toHaveBeenCalledWith(
        user.organizationId,
        submittedDossier.salesUserId,
        [expect.any(Date), createdAtNov],
      );
    });

    it('transitions COMPLETED dossier into EDITING when revising an approved estimate without leaving edits silently active (Ticket 03)', async () => {
      const context = createService();
      const completedDossier = {
        ...dossier,
        status: DossierStatus.COMPLETED,
      };
      const editedEstimate = {
        ...estimate,
        status: EstimateStatus.EDITING,
      };
      context.dossierRepository.save.mockImplementation((v) => v);
      context.historyRepository.create.mockImplementation((v) => v);
      context.historyRepository.save.mockImplementation((v) => v);

      const res = await context.service.reviseApprovedEstimateInTx(
        context.manager,
        {
          user,
          dossier: completedDossier,
          estimate: editedEstimate,
          wasApproved: true,
          targetEstimateStatus: EstimateStatus.EDITING,
        },
      );

      expect(res.targetDossierStatus).toBe(DossierStatus.EDITING);
      expect(completedDossier.status).toBe(DossierStatus.EDITING);
      expect(context.dossierRepository.save).toHaveBeenCalled();
    });

    it('rejects SUBMIT when dto supplies a cross-tenant or unauthorized customerId, operatorUserId, businessLineId, or marketTypeId', async () => {
      const context = createService();
      const customerRepository = { findOne: jest.fn() };
      const userRepository = { find: jest.fn() };
      const businessLineRepository = { findOne: jest.fn() };
      const marketTypeRepository = { findOne: jest.fn() };
      (context.manager.getRepository as jest.Mock).mockImplementation((entity: any) => {
        if (entity === Dossier) return context.dossierRepository;
        if (entity === Estimate) return context.estimateRepository;
        if (entity === ApprovalRequest) return context.approvalRepository;
        if (entity?.name === 'Customer') return customerRepository;
        if (entity?.name === 'User') return userRepository;
        if (entity?.name === 'BusinessLine') return businessLineRepository;
        if (entity?.name === 'MarketType') return marketTypeRepository;
        return context.historyRepository;
      });

      context.dossierRepository.findOne.mockResolvedValue({ ...dossier });
      context.estimateRepository.findOne.mockResolvedValue({ ...estimate });

      // Cross-tenant customer -> not found in org
      customerRepository.findOne.mockResolvedValueOnce(null);
      await expect(
        context.service.submit(user, dossier.id, { customerId: 'foreign-cust-1' }),
      ).rejects.toThrow(BadRequestException);

      // Private customer belonging to another Sales rep -> rejected by CustomerAccessPolicy
      context.dossierRepository.findOne
        .mockResolvedValueOnce({ ...dossier })
        .mockResolvedValueOnce(null);
      customerRepository.findOne.mockResolvedValueOnce({
        id: 'other-sales-cust',
        organizationId: user.organizationId,
        assignedSalesId: 'other-sales-id',
      });
      await expect(
        context.service.submit(user, dossier.id, { customerId: 'other-sales-cust' }),
      ).rejects.toThrow(NotFoundException);
      context.dossierRepository.findOne.mockResolvedValue({ ...dossier });

      // Cross-tenant operatorUserId -> rejected
      userRepository.find.mockResolvedValueOnce([]);
      await expect(
        context.service.submit(user, dossier.id, { operatorUserId: 'foreign-op-1' }),
      ).rejects.toThrow(BadRequestException);

      // Inactive / unknown businessLineId -> rejected
      businessLineRepository.findOne.mockResolvedValueOnce(null);
      await expect(
        context.service.submit(user, dossier.id, { businessLineId: 'invalid-bl' }),
      ).rejects.toThrow(BadRequestException);

      // Inactive / unknown marketTypeId -> rejected
      marketTypeRepository.findOne.mockResolvedValueOnce(null);
      await expect(
        context.service.submit(user, dossier.id, { marketTypeId: 'invalid-mt' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('notifies both assigned Sales and Operator when CEO approves a dossier', async () => {
      const context = createService();
      const ceoUser: CurrentUserPayload = {
        ...user,
        id: 'ceo-user',
        fullName: 'CEO Admin',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      };
      const reviewDossier = {
        ...dossier,
        status: DossierStatus.IN_REVIEW,
        salesUserId: 'sales-user',
        operatorUserId: 'operator-user',
      } as Dossier;
      const reviewEstimate = {
        ...estimate,
        status: EstimateStatus.IN_REVIEW,
      } as Estimate;

      context.dossierRepository.findOne.mockResolvedValue(reviewDossier);
      context.estimateRepository.findOne.mockResolvedValue(reviewEstimate);
      context.dossierRepository.save.mockImplementation(async (d) => d);
      context.estimateRepository.save.mockImplementation(async (e) => e);
      context.approvalRepository.findOne.mockResolvedValue(null);
      context.approvalRepository.save.mockImplementation(async (a) => a);
      context.historyRepository.save.mockImplementation(async (h) => h);

      await context.service.approve(ceoUser, dossier.id, {});

      expect(context.notificationsService.notify).toHaveBeenCalledTimes(2);
      expect(context.notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'sales-user',
          type: 'DOSSIER',
          metadata: expect.objectContaining({ action: 'APPROVE' }),
        }),
      );
      expect(context.notificationsService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'operator-user',
          type: 'DOSSIER',
          metadata: expect.objectContaining({ action: 'APPROVE' }),
        }),
      );
    });

    it('continues notifying remaining recipients when one recipient fails (e.g. soft-deleted user)', async () => {
      const context = createService();
      const ceoUser: CurrentUserPayload = {
        ...user,
        id: 'ceo-user',
        fullName: 'CEO Admin',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      };
      const reviewDossier = {
        ...dossier,
        status: DossierStatus.IN_REVIEW,
        salesUserId: 'deleted-sales-user',
        operatorUserId: 'active-operator-user',
      } as Dossier;
      const reviewEstimate = {
        ...estimate,
        status: EstimateStatus.IN_REVIEW,
      } as Estimate;

      context.dossierRepository.findOne.mockResolvedValue(reviewDossier);
      context.estimateRepository.findOne.mockResolvedValue(reviewEstimate);
      context.dossierRepository.save.mockImplementation(async (d) => d);
      context.estimateRepository.save.mockImplementation(async (e) => e);
      context.approvalRepository.findOne.mockResolvedValue(null);
      context.approvalRepository.save.mockImplementation(async (a) => a);
      context.historyRepository.save.mockImplementation(async (h) => h);
      context.notificationsService.notify
        .mockRejectedValueOnce(new NotFoundException('Deleted user'))
        .mockResolvedValueOnce({});

      await expect(
        context.service.approve(ceoUser, dossier.id, {}),
      ).resolves.toBeDefined();

      expect(context.notificationsService.notify).toHaveBeenCalledTimes(2);
      expect(context.notificationsService.notify).toHaveBeenLastCalledWith(
        expect.objectContaining({ userId: 'active-operator-user' }),
      );
    });

    it('preserves audit logging in respondToChangeRequest even if notify throws for soft-deleted requester', async () => {
      const context = createService();
      const changeRequestRepo = {
        findOne: jest.fn().mockResolvedValue({
          id: 'cr-1',
          dossierId: dossier.id,
          organizationId: user.organizationId,
          requestedBy: 'deleted-operator',
          status: 'OPEN',
        }),
        save: jest.fn(async (req) => req),
      };
      (context.dataSource.getRepository as jest.Mock).mockReturnValue(
        changeRequestRepo,
      );
      context.dossierRepository.findOne.mockResolvedValue({
        ...dossier,
        status: DossierStatus.NEED_CHANGES,
      });
      context.notificationsService.notify.mockRejectedValueOnce(
        new NotFoundException('Deleted requester'),
      );

      const res = await context.service.respondToChangeRequest(
        user,
        dossier.id,
        'cr-1',
        { responseText: 'Đã bổ sung chứng từ' },
      );

      expect(res.data.responseText).toBe('Đã bổ sung chứng từ');
      expect(context.auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          entityId: dossier.id,
          afterData: expect.objectContaining({
            changeRequestId: 'cr-1',
            action: 'RESPOND_CHANGE_REQUEST',
          }),
        }),
      );
    });
  });
});
