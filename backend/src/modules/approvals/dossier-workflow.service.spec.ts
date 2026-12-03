import { ConflictException, NotFoundException } from '@nestjs/common';
import {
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
    return {
      service: new DossierWorkflowService(
        dataSource,
        auditLogsService as any,
        dossierAccessPolicy as any,
        notificationsService as any,
        redisService as any,
      ),
      dossierRepository,
      estimateRepository,
      approvalRepository,
      historyRepository,
      notificationsService,
      auditLogsService,
      redisService,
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
});
