import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  dispatchNotifications,
  NotificationsService,
} from '../notifications/notifications.service';
import {
  DataSource,
  EntityManager,
  OptimisticLockVersionMismatchError,
  Repository,
} from 'typeorm';
import {
  ApprovalStatus,
  DossierStatus,
  EstimateStatus,
  UserStatus,
} from '../../common/enums';
import { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { Customer } from '../customers/entities/customer.entity';
import { CustomerAccessPolicyService } from '../customers/customer-access-policy.service';
import { BusinessLine } from '../master-data/entities/business-line.entity';
import { MarketType } from '../master-data/entities/market-type.entity';
import { User } from '../users/entities/user.entity';
import {
  validateDossierCatalogReferences,
  validateDossierCustomerReference,
  validateDossierUserReferences,
} from '../dossiers/dossier-reference-validator.util';
import { ApprovalRequest } from './entities/approval-request.entity';
import { WorkflowHistory } from './entities/workflow-history.entity';
import {
  DossierChangeRequest,
  DossierChangeRequestStatus,
} from './entities/dossier-change-request.entity';
import { WorkflowActionDto } from './dto/workflow-action.dto';
import { RespondChangeRequestDto } from './dto/respond-change-request.dto';
import { WorkflowListQueryDto } from './dto/workflow-list-query.dto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  AuditAction,
  AuditEntityType,
} from '../audit-logs/audit-event.constants';
import { RedisService } from '../../common/redis/redis.service';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import {
  normalizeCustomerEmail,
  normalizeCustomerPhone,
} from '../imports/customer-contact-policy';
import { KpisService } from '../kpis/kpis.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import {
  applyApprovalVisibilityScope,
  canAccessApprovalItem,
  normalizeApprovalActor,
} from './approval-visibility.helper';

type WorkflowAction =
  | 'SUBMIT'
  | 'START_REVIEW'
  | 'RETURN_TO_OPERATIONS'
  | 'REQUEST_CHANGES'
  | 'RESUBMIT'
  | 'APPROVE'
  | 'COMPLETE'
  | 'LOCK';

type ExtendedWorkflowHistoryAction = WorkflowAction | 'REVISE' | 'DRAFT';

const ADMIN_ROLES = ['SUPER_ADMIN', 'CEO_ADMIN'];

@Injectable()
export class DossierWorkflowService {
  private readonly logger = new Logger(DossierWorkflowService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    @Optional()
    private readonly dossierAccessPolicy?: DossierAccessPolicyService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
    @Optional()
    private readonly redisService?: RedisService,
    @Optional()
    private readonly kpisService?: KpisService,
    @Optional()
    private readonly customerAccessPolicy?: CustomerAccessPolicyService,
  ) {}

  private assertTenantAccess(organizationId?: string): void {
    const contextOrgId = TenantContext.getOrganizationId();
    if (contextOrgId && organizationId && contextOrgId !== organizationId) {
      throw new ForbiddenException(
        `Cross-tenant workflow action blocked by persistence seam: context=${contextOrgId}, requested=${organizationId}`,
      );
    }
  }

  submit(user: CurrentUserPayload, dossierId: string, dto: WorkflowActionDto) {
    return this.execute(user, dossierId, dto, 'SUBMIT');
  }

  startReview(
    user: CurrentUserPayload,
    dossierId: string,
    dto: WorkflowActionDto,
  ) {
    return this.execute(user, dossierId, dto, 'START_REVIEW');
  }

  returnToOperations(
    user: CurrentUserPayload,
    dossierId: string,
    dto: WorkflowActionDto,
  ) {
    return this.execute(user, dossierId, dto, 'RETURN_TO_OPERATIONS');
  }

  requestChanges(
    user: CurrentUserPayload,
    dossierId: string,
    dto: WorkflowActionDto,
  ) {
    return this.execute(user, dossierId, dto, 'REQUEST_CHANGES');
  }

  resubmit(
    user: CurrentUserPayload,
    dossierId: string,
    dto: WorkflowActionDto,
  ) {
    return this.execute(user, dossierId, dto, 'RESUBMIT');
  }

  approve(user: CurrentUserPayload, dossierId: string, dto: WorkflowActionDto) {
    return this.execute(user, dossierId, dto, 'APPROVE');
  }

  complete(
    user: CurrentUserPayload,
    dossierId: string,
    dto: WorkflowActionDto,
  ) {
    return this.execute(user, dossierId, dto, 'COMPLETE');
  }

  lock(user: CurrentUserPayload, dossierId: string, dto: WorkflowActionDto) {
    return this.execute(user, dossierId, dto, 'LOCK');
  }

  async findHistory(
    user: CurrentUserPayload,
    dossierId: string,
    query: WorkflowListQueryDto,
  ) {
    this.assertTenantAccess(user?.organizationId);
    await this.findReadableDossier(user, dossierId);
    const repository = this.dataSource.getRepository(WorkflowHistory);
    const [items, total] = await repository.findAndCount({
      where: { dossierId, organizationId: user.organizationId },
      relations: { actor: true },
      order: { createdAt: 'DESC' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return {
      data: items.map((item) => this.historyResponse(item)),
      meta: this.pageMeta(query, total),
    };
  }

  async findApprovals(
    user: CurrentUserPayload,
    dossierId: string,
    query: WorkflowListQueryDto,
  ) {
    this.assertTenantAccess(user?.organizationId);
    await this.findReadableDossier(user, dossierId);
    const repository = this.dataSource.getRepository(ApprovalRequest);
    const [items, total] = await repository.findAndCount({
      where: {
        dossierId,
        organizationId: user.organizationId,
        ...(query.status ? { status: query.status } : {}),
      },
      relations: { reviewer: true },
      order: { requestedAt: 'DESC' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return {
      data: items.map((item) => this.approvalResponse(item)),
      meta: this.pageMeta(query, total),
    };
  }

  async findChangeRequests(user: CurrentUserPayload, dossierId: string) {
    this.assertTenantAccess(user?.organizationId);
    await this.findReadableDossier(user, dossierId);
    const repository = this.dataSource.getRepository(DossierChangeRequest);
    const items = await repository.find({
      where: { dossierId, organizationId: user.organizationId },
      relations: { requester: true, responder: true },
      order: { requestedAt: 'DESC' },
    });
    return {
      data: items.map((item) => this.changeRequestResponse(item)),
      meta: { total: items.length },
    };
  }

  async respondToChangeRequest(
    user: CurrentUserPayload,
    dossierId: string,
    requestId: string,
    dto: RespondChangeRequestDto,
  ) {
    this.assertTenantAccess(user?.organizationId);
    const dossier = this.dossierAccessPolicy
      ? await this.dossierAccessPolicy.assertCanView(user, dossierId)
      : await this.dataSource.getRepository(Dossier).findOne({
          where: { id: dossierId, organizationId: user.organizationId },
        });
    if (!dossier) throw new NotFoundException('Không tìm thấy hồ sơ');

    const isAssignedSales =
      user.roles.includes('SALES') &&
      [dossier.salesUserId, dossier.createdBy].includes(user.id);
    if (!this.isAdmin(user) && !isAssignedSales) {
      throw new ForbiddenException(
        'Chỉ Sales phụ trách hồ sơ mới được trả lời yêu cầu bổ sung',
      );
    }

    const repository = this.dataSource.getRepository(DossierChangeRequest);
    const request = await repository.findOne({
      where: {
        id: requestId,
        dossierId,
        organizationId: user.organizationId,
      },
      relations: { requester: true },
    });
    if (!request) throw new NotFoundException('Không tìm thấy yêu cầu bổ sung');
    if (request.status !== DossierChangeRequestStatus.OPEN) {
      throw new ConflictException('Yêu cầu bổ sung này đã được trả lời');
    }

    const responseText = dto.responseText.trim();
    if (!responseText) {
      throw new BadRequestException('Nội dung phản hồi không được để trống');
    }
    request.responseText = responseText;
    request.respondedBy = user.id;
    request.respondedAt = new Date();
    request.status = DossierChangeRequestStatus.RESPONDED;
    const saved = await repository.save(request);

    await dispatchNotifications(
      this.notificationsService,
      {
        organizationId: user.organizationId,
        userIds: [request.requestedBy],
        excludeUserId: user.id,
        title: `Sales đã phản hồi yêu cầu bổ sung hồ sơ ${dossier.code}`,
        content: `${user.fullName || 'Sales'} đã phản hồi: "${responseText}"`,
        type: 'DOSSIER',
        linkUrl: `/dossiers/${dossier.id}`,
        metadata: {
          dossierId: dossier.id,
          changeRequestId: request.id,
          action: 'RESPOND_CHANGE_REQUEST',
        },
        contextLabel: `phản hồi yêu cầu bổ sung hồ sơ ${dossier.id}`,
      },
      this.logger,
    );

    await this.auditLogsService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: AuditAction.DOSSIER_UPDATED,
      entityType: AuditEntityType.DOSSIER,
      entityId: dossier.id,
      afterData: {
        changeRequestId: request.id,
        action: 'RESPOND_CHANGE_REQUEST',
      },
    });

    return {
      data: {
        ...this.changeRequestResponse(saved),
        responder: { id: user.id, fullName: user.fullName },
      },
      meta: {},
    };
  }

  private async execute(
    user: CurrentUserPayload,
    dossierId: string,
    dto: WorkflowActionDto,
    action: WorkflowAction,
  ) {
    this.assertTenantAccess(user?.organizationId);
    const result = await this.dataSource.transaction(async (manager) => {
      const dossiers = manager.getRepository(Dossier);
      const estimates = manager.getRepository(Estimate);
      const dossier = await this.findDossierForUpdate(
        dossiers,
        user,
        dossierId,
      );
      if (dto.version !== undefined && dossier.version !== dto.version) {
        throw new ConflictException(
          'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi thực hiện.',
        );
      }
      this.assertActionPermission(user, dossier, action);
      this.assertTransition(dossier.status, action);

      const estimate = await estimates
        .createQueryBuilder('estimate')
        .setLock('pessimistic_write')
        .where('estimate.dossierId = :dossierId', { dossierId })
        .andWhere('estimate.organizationId = :organizationId', {
          organizationId: user.organizationId,
        })
        .orderBy('estimate.versionNo', 'DESC')
        .getOne();
      if (this.requiresEstimate(action) && !estimate) {
        throw new ConflictException(
          'Hồ sơ cần có dự toán trước khi chuyển workflow',
        );
      }

      const previousStatus = dossier.status;
      const previousOperatorUserId = dossier.operatorUserId;
      if (action === 'SUBMIT') {
        await validateDossierCustomerReference({
          user,
          customerId: dto.customerId,
          customerRepository: manager.getRepository(Customer),
          customerAccessPolicy: this.customerAccessPolicy,
          dossierRepository: dossiers,
        });
        await validateDossierUserReferences({
          organizationId: user.organizationId,
          userRepository: manager.getRepository(User),
          operatorUserId: dto.operatorUserId,
        });
        await validateDossierCatalogReferences({
          businessLineId: dto.businessLineId,
          marketTypeId: dto.marketTypeId,
          businessLineRepository: manager.getRepository(BusinessLine),
          marketTypeRepository: manager.getRepository(MarketType),
        });
      }
      this.applyDossierAction(dossier, user, dto, action);
      let savedDossier: Dossier;
      try {
        savedDossier = await dossiers.save(dossier);
      } catch (err) {
        if (err instanceof OptimisticLockVersionMismatchError) {
          throw new ConflictException(
            'Hồ sơ đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi thực hiện.',
          );
        }
        throw err;
      }
      const savedEstimate = estimate
        ? await this.applyEstimateAction(
            estimates,
            estimate,
            savedDossier,
            manager,
            user,
            action,
          )
        : undefined;

      const changeRequest =
        action === 'REQUEST_CHANGES'
          ? await this.createChangeRequest(
              manager,
              savedDossier,
              user,
              dto.note,
            )
          : undefined;

      await this.updateApproval(
        manager,
        savedDossier,
        savedEstimate,
        user,
        dto.note,
        action,
      );
      await manager.getRepository(WorkflowHistory).save(
        manager.getRepository(WorkflowHistory).create({
          organizationId: user.organizationId,
          dossierId: savedDossier.id,
          estimateId: savedEstimate?.id,
          fromStatus: previousStatus,
          toStatus: savedDossier.status,
          action,
          actorUserId: user.id,
          comment: dto.note,
          metadata: changeRequest
            ? { changeRequestId: changeRequest.id }
            : undefined,
        }),
      );
      return {
        data: this.dossierResponse(savedDossier),
        meta: {},
        savedDossier,
        previousStatus,
        previousOperatorUserId,
        changeRequestId: changeRequest?.id,
      };
    });

    if (this.notificationsService) {
      try {
        await this.dispatchWorkflowNotification(
          result.savedDossier,
          user,
          action,
          dto.note,
          result.changeRequestId,
        );
      } catch (notifErr: any) {
        this.logger.error(
          `Lỗi phát thông báo workflow hồ sơ ${dossierId}: ${notifErr?.message}`,
        );
      }
    }

    if (
      this.kpisService &&
      ['APPROVE', 'COMPLETE', 'LOCK'].includes(action) &&
      result.savedDossier.salesUserId
    ) {
      try {
        await this.kpisService.syncLiveKpisForSalesUser(
          user.organizationId,
          result.savedDossier.salesUserId,
          [new Date(), result.savedDossier.createdAt],
        );
      } catch (kpiErr: any) {
        this.logger.warn(
          `Không thể đồng bộ KPI sau ${action} hồ sơ ${dossierId}: ${kpiErr?.message}`,
        );
      }
    }

    await this.auditLogsService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: AuditAction.DOSSIER_STATUS_CHANGED,
      entityType: AuditEntityType.DOSSIER,
      entityId: result.savedDossier.id,
      beforeData: {
        status: result.previousStatus,
        operatorUserId: result.previousOperatorUserId ?? null,
        workflowAction: action,
      },
      afterData: { status: result.savedDossier.status, workflowAction: action },
    });

    if (this.redisService) {
      try {
        await this.redisService.delByPattern(
          `dashboard:*${user.organizationId}*`,
        );
      } catch (cacheErr: any) {
        this.logger.warn(
          `Lỗi xóa cache dashboard khi cập nhật workflow hồ sơ ${dossierId}: ${cacheErr?.message}`,
        );
      }
    }

    return { data: result.data, meta: result.meta };
  }

  private async findDossierForUpdate(
    repository: Repository<Dossier>,
    user: CurrentUserPayload,
    dossierId: string,
  ) {
    // Keep FOR UPDATE strictly on `dossiers` without outer joins (PostgreSQL SQLSTATE 0A000).
    const dossier = await repository
      .createQueryBuilder('dossier')
      .setLock('pessimistic_write')
      .where('dossier.id = :dossierId', { dossierId })
      .andWhere('dossier.organizationId = :organizationId', {
        organizationId: user.organizationId,
      })
      .getOne();
    if (!dossier) throw new NotFoundException('Không tìm thấy hồ sơ');
    if (this.dossierAccessPolicy) {
      return this.dossierAccessPolicy.assertCanViewLockedDossier(
        user,
        repository,
        dossier,
        dossierId,
      );
    }
    return dossier;
  }

  private async findReadableDossier(
    user: CurrentUserPayload,
    dossierId: string,
  ) {
    if (this.dossierAccessPolicy) {
      return this.dossierAccessPolicy.assertCanView(user, dossierId);
    }
    const dossier = await this.dataSource.getRepository(Dossier).findOne({
      where: { id: dossierId, organizationId: user.organizationId },
    });
    if (!dossier) throw new NotFoundException('Không tìm thấy hồ sơ');
    return dossier;
  }

  private assertActionPermission(
    user: CurrentUserPayload,
    dossier: Dossier,
    action: WorkflowAction,
  ) {
    if (this.isAdmin(user)) return;
    const isSalesOwner =
      user.roles.includes('SALES') &&
      [dossier.salesUserId, dossier.createdBy].includes(user.id);
    const isAssignedOperator =
      user.roles.includes('OPERATOR') &&
      (!dossier.operatorUserId || dossier.operatorUserId === user.id);
    const allowed =
      action === 'RETURN_TO_OPERATIONS'
        ? false
        : (['SUBMIT', 'RESUBMIT'] as WorkflowAction[]).includes(action)
          ? isSalesOwner
          : action === 'LOCK'
            ? false
            : isAssignedOperator;
    if (!allowed)
      throw new ForbiddenException(
        'Vai trò hiện tại không có quyền thực hiện bước workflow này',
      );
  }

  private assertTransition(status: DossierStatus, action: WorkflowAction) {
    const expected: Record<WorkflowAction, DossierStatus[]> = {
      SUBMIT: [DossierStatus.DRAFT],
      START_REVIEW: [DossierStatus.SUBMITTED, DossierStatus.RESUBMITTED],
      RETURN_TO_OPERATIONS: [DossierStatus.IN_REVIEW],
      REQUEST_CHANGES: [DossierStatus.IN_REVIEW],
      RESUBMIT: [DossierStatus.NEED_CHANGES],
      APPROVE: [
        DossierStatus.IN_REVIEW,
        DossierStatus.SUBMITTED,
        DossierStatus.RESUBMITTED,
      ],
      COMPLETE: [DossierStatus.APPROVED],
      LOCK: [DossierStatus.APPROVED, DossierStatus.COMPLETED],
    };
    if (!expected[action].includes(status))
      throw new ConflictException(
        `Không thể ${action.toLowerCase()} hồ sơ đang ở trạng thái ${status}`,
      );
  }

  private applyDossierAction(
    dossier: Dossier,
    user: CurrentUserPayload,
    dto: WorkflowActionDto,
    action: WorkflowAction,
  ) {
    if (action === 'SUBMIT') Object.assign(dossier, this.submitFields(dto));
    if (
      !dossier.operatorUserId &&
      (action === 'START_REVIEW' ||
        (action === 'APPROVE' && user.roles?.includes('OPERATOR')))
    ) {
      dossier.operatorUserId = user.id;
    }
    const statusByAction: Record<WorkflowAction, DossierStatus> = {
      SUBMIT: DossierStatus.SUBMITTED,
      START_REVIEW: DossierStatus.IN_REVIEW,
      RETURN_TO_OPERATIONS: DossierStatus.SUBMITTED,
      REQUEST_CHANGES: DossierStatus.NEED_CHANGES,
      RESUBMIT: DossierStatus.RESUBMITTED,
      APPROVE: DossierStatus.APPROVED,
      COMPLETE: DossierStatus.COMPLETED,
      LOCK: DossierStatus.LOCKED,
    };
    dossier.status = statusByAction[action];
    if (action === 'LOCK') {
      dossier.lockedAt = new Date();
      dossier.lockedBy = user.id;
    }
  }

  private async applyEstimateAction(
    repository: Repository<Estimate>,
    estimate: Estimate,
    dossier: Dossier,
    manager: EntityManager,
    user: CurrentUserPayload,
    action: WorkflowAction,
  ) {
    const statusByAction: Partial<Record<WorkflowAction, EstimateStatus>> = {
      SUBMIT: EstimateStatus.SUBMITTED,
      START_REVIEW: EstimateStatus.IN_REVIEW,
      RETURN_TO_OPERATIONS: EstimateStatus.SUBMITTED,
      REQUEST_CHANGES: EstimateStatus.NEED_CHANGES,
      RESUBMIT: EstimateStatus.SUBMITTED,
      APPROVE: EstimateStatus.APPROVED,
    };
    const status = statusByAction[action];
    if (!status) return estimate;
    estimate.status = status;
    if (status === EstimateStatus.SUBMITTED) {
      estimate.submittedAt = new Date();
      estimate.submittedBy = user.id;
    }
    if (status === EstimateStatus.APPROVED) {
      estimate.approvedAt = new Date();
      estimate.approvedBy = user.id;
    }
    if (
      status === EstimateStatus.SUBMITTED ||
      status === EstimateStatus.APPROVED
    ) {
      const customerRepo =
        typeof manager?.getRepository === 'function'
          ? manager.getRepository(Customer)
          : null;
      if (
        dossier.customerId &&
        customerRepo &&
        typeof customerRepo.findOne === 'function'
      ) {
        const customer = await customerRepo.findOne({
          where: {
            id: dossier.customerId,
            organizationId: dossier.organizationId,
          },
        });
        if (customer) {
          estimate.customerPhoneSnapshot =
            normalizeCustomerPhone(customer.phone) || null;
          estimate.customerEmailSnapshot =
            normalizeCustomerEmail(customer.email) || null;
          estimate.contactSnapshotAt = new Date();
        }
      }
    }
    try {
      return await repository.save(estimate);
    } catch (err) {
      if (err instanceof OptimisticLockVersionMismatchError) {
        throw new ConflictException(
          'Báo giá đã được cập nhật bởi thao tác khác. Vui lòng tải lại trước khi thực hiện.',
        );
      }
      throw err;
    }
  }

  private async updateApproval(
    manager: EntityManager,
    dossier: Dossier,
    estimate: Estimate | undefined,
    user: CurrentUserPayload,
    note: string | undefined,
    action: WorkflowAction,
  ) {
    if (!estimate) return;
    const repository = manager.getRepository(ApprovalRequest);
    if (
      action === 'SUBMIT' ||
      action === 'RESUBMIT' ||
      action === 'RETURN_TO_OPERATIONS'
    ) {
      const pendingApproval =
        action === 'RETURN_TO_OPERATIONS'
          ? await repository.findOne({
              where: {
                dossierId: dossier.id,
                estimateId: estimate.id,
                organizationId: user.organizationId,
                status: ApprovalStatus.PENDING,
              },
              order: { requestedAt: 'DESC' },
            })
          : null;

      if (pendingApproval) {
        pendingApproval.requestedAt = new Date();
        pendingApproval.comment = note;
        await repository.save(pendingApproval);
      } else {
        await repository.save(
          repository.create({
            organizationId: user.organizationId,
            dossierId: dossier.id,
            estimateId: estimate.id,
            stepNo: 1,
            stepCode: 'OPERATOR_REVIEW',
            reviewerUserId: dossier.operatorUserId,
            status: ApprovalStatus.PENDING,
            comment: note,
          }),
        );
      }
      return;
    }
    if (action !== 'REQUEST_CHANGES' && action !== 'APPROVE') return;
    const approval = await repository.findOne({
      where: {
        dossierId: dossier.id,
        estimateId: estimate.id,
        organizationId: user.organizationId,
        status: ApprovalStatus.PENDING,
      },
      order: { requestedAt: 'DESC' },
    });
    if (!approval) {
      if (action === 'APPROVE') {
        await repository.save(
          repository.create({
            organizationId: user.organizationId,
            dossierId: dossier.id,
            estimateId: estimate.id,
            stepNo: 1,
            stepCode: user.roles?.includes('OPERATOR')
              ? 'OPERATOR_REVIEW'
              : 'EXECUTIVE_APPROVAL',
            reviewerUserId: user.id,
            status: ApprovalStatus.APPROVED,
            decidedAt: new Date(),
            comment: note,
          }),
        );
      }
      return;
    }
    approval.status =
      action === 'APPROVE'
        ? ApprovalStatus.APPROVED
        : ApprovalStatus.CHANGES_REQUESTED;
    approval.reviewerUserId = user.id;
    approval.decidedAt = new Date();
    approval.comment = note;
    await repository.save(approval);
  }

  private requiresEstimate(action: WorkflowAction) {
    return !(['COMPLETE', 'LOCK'] as WorkflowAction[]).includes(action);
  }

  private submitFields(dto: WorkflowActionDto) {
    return {
      ...(dto.customerId ? { customerId: dto.customerId } : {}),
      ...(dto.operatorUserId ? { operatorUserId: dto.operatorUserId } : {}),
      ...(dto.businessLineId ? { businessLineId: dto.businessLineId } : {}),
      ...(dto.marketTypeId ? { marketTypeId: dto.marketTypeId } : {}),
    };
  }

  private isAdmin(user: CurrentUserPayload) {
    if (this.dossierAccessPolicy) {
      return this.dossierAccessPolicy.isAdmin(user);
    }
    return user.roles.some((role) => ADMIN_ROLES.includes(role));
  }

  private dossierResponse(dossier: Dossier) {
    return {
      id: dossier.id,
      code: dossier.code,
      status: dossier.status,
      version: dossier.version,
      createdAt: dossier.createdAt,
      updatedAt: dossier.updatedAt,
    };
  }

  private historyResponse(history: WorkflowHistory) {
    return {
      id: history.id,
      fromStatus: history.fromStatus,
      toStatus: history.toStatus,
      action: history.action,
      comment: history.comment,
      metadata: history.metadata,
      createdAt: history.createdAt,
      actor: history.actor
        ? { id: history.actor.id, fullName: history.actor.fullName }
        : undefined,
    };
  }

  private changeRequestResponse(request: DossierChangeRequest) {
    return {
      id: request.id,
      dossierId: request.dossierId,
      requestText: request.requestText,
      responseText: request.responseText,
      status: request.status,
      requestedAt: request.requestedAt,
      respondedAt: request.respondedAt,
      requester: request.requester
        ? { id: request.requester.id, fullName: request.requester.fullName }
        : undefined,
      responder: request.responder
        ? { id: request.responder.id, fullName: request.responder.fullName }
        : undefined,
    };
  }

  private async createChangeRequest(
    manager: EntityManager,
    dossier: Dossier,
    user: CurrentUserPayload,
    note?: string,
  ) {
    const repository = manager.getRepository(DossierChangeRequest);
    return repository.save(
      repository.create({
        organizationId: user.organizationId,
        dossierId: dossier.id,
        requestedBy: user.id,
        requestText: note?.trim() || 'Vui lòng kiểm tra và bổ sung lại hồ sơ.',
        status: DossierChangeRequestStatus.OPEN,
        requestedAt: new Date(),
      }),
    );
  }

  private approvalResponse(approval: ApprovalRequest) {
    return {
      id: approval.id,
      estimateId: approval.estimateId,
      stepNo: approval.stepNo,
      stepCode: approval.stepCode,
      status: approval.status,
      requestedAt: approval.requestedAt,
      decidedAt: approval.decidedAt,
      comment: approval.comment,
      reviewer: approval.reviewer
        ? { id: approval.reviewer.id, fullName: approval.reviewer.fullName }
        : undefined,
    };
  }

  private pageMeta(query: WorkflowListQueryDto, total: number) {
    return {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    };
  }

  private async dispatchWorkflowNotification(
    dossier: Dossier,
    actor: CurrentUserPayload,
    action: WorkflowAction,
    note?: string,
    changeRequestId?: string,
  ) {
    if (!this.notificationsService) return;

    const linkUrl = `/dossiers/${dossier.id}`;
    const dossierName = dossier.name || dossier.code;

    // 1. SUBMIT / RESUBMIT: Sales submits to Operator (or fallback to org OPERATOR / CEO_ADMIN)
    if (action === 'SUBMIT' || action === 'RESUBMIT') {
      const recipients = dossier.operatorUserId
        ? [dossier.operatorUserId]
        : await this.findSubmissionFallbackRecipients(actor);

      await dispatchNotifications(
        this.notificationsService,
        {
          organizationId: actor.organizationId,
          userIds: recipients,
          excludeUserId: actor.id,
          title: `Hồ sơ ${dossier.code} đã được gửi duyệt`,
          content: `${actor.fullName || 'Nhân viên Sales'} đã gửi hồ sơ "${dossierName}" để thẩm định.`,
          type: 'DOSSIER',
          linkUrl,
          metadata: { dossierId: dossier.id, action },
          contextLabel: `workflow ${action} hồ sơ ${dossier.id}`,
        },
        this.logger,
      );
    }

    if (action === 'RETURN_TO_OPERATIONS') {
      await dispatchNotifications(
        this.notificationsService,
        {
          organizationId: actor.organizationId,
          userIds: [dossier.operatorUserId],
          excludeUserId: actor.id,
          title: `Hồ sơ ${dossier.code} đã được gửi lại Điều hành`,
          content: `CEO/Admin đã chuyển hồ sơ "${dossierName}" về hàng chờ Điều hành.`,
          type: 'DOSSIER',
          linkUrl,
          metadata: { dossierId: dossier.id, action },
          contextLabel: `workflow ${action} hồ sơ ${dossier.id}`,
        },
        this.logger,
      );
    }

    // 2. START_REVIEW: Operator begins review
    if (action === 'START_REVIEW') {
      await dispatchNotifications(
        this.notificationsService,
        {
          organizationId: actor.organizationId,
          userIds: [dossier.salesUserId],
          excludeUserId: actor.id,
          title: `Hồ sơ ${dossier.code} đang được thẩm định`,
          content: `Điều hành viên ${actor.fullName || ''} đã tiếp nhận thẩm định hồ sơ "${dossierName}".`,
          type: 'DOSSIER',
          linkUrl,
          metadata: { dossierId: dossier.id, action },
          contextLabel: `workflow ${action} hồ sơ ${dossier.id}`,
        },
        this.logger,
      );
    }

    // 3. REQUEST_CHANGES: notify the assigned Sales and Operator users.
    if (action === 'REQUEST_CHANGES') {
      const requesterLabel = this.isAdmin(actor)
        ? 'Ban điều hành'
        : 'Điều hành viên';

      await dispatchNotifications(
        this.notificationsService,
        {
          organizationId: actor.organizationId,
          userIds: [dossier.salesUserId, dossier.operatorUserId],
          excludeUserId: actor.id,
          title: `Hồ sơ ${dossier.code} yêu cầu điều chỉnh`,
          content: `${requesterLabel} ${actor.fullName || ''} yêu cầu chỉnh sửa: "${note || 'Vui lòng kiểm tra lại dự toán'}".`,
          type: 'DOSSIER',
          linkUrl,
          metadata: { dossierId: dossier.id, action, note, changeRequestId },
          contextLabel: `workflow ${action} hồ sơ ${dossier.id}`,
        },
        this.logger,
      );
    }

    // 4. APPROVE: Operator/CEO approves dossier -> notify assigned Sales & Operator (deduped, excluding actor)
    if (action === 'APPROVE') {
      const approverLabel = this.isAdmin(actor)
        ? actor.fullName || 'Ban Giám Đốc'
        : actor.fullName || 'Điều hành';
      await dispatchNotifications(
        this.notificationsService,
        {
          organizationId: actor.organizationId,
          userIds: [dossier.salesUserId, dossier.operatorUserId],
          excludeUserId: actor.id,
          title: `Hồ sơ ${dossier.code} đã được phê duyệt`,
          content: `Hồ sơ "${dossierName}" đã được phê duyệt thành công bởi ${approverLabel}.`,
          type: 'DOSSIER',
          linkUrl,
          metadata: { dossierId: dossier.id, action },
          contextLabel: `workflow ${action} hồ sơ ${dossier.id}`,
        },
        this.logger,
      );
    }

    // 5. COMPLETE: Dossier tour completed
    if (action === 'COMPLETE') {
      await dispatchNotifications(
        this.notificationsService,
        {
          organizationId: actor.organizationId,
          userIds: [dossier.salesUserId, dossier.operatorUserId],
          excludeUserId: actor.id,
          title: `Hồ sơ ${dossier.code} đã hoàn thành`,
          content: `Hồ sơ "${dossierName}" đã được đánh dấu hoàn thành.`,
          type: 'DOSSIER',
          linkUrl,
          metadata: { dossierId: dossier.id, action },
          contextLabel: `workflow ${action} hồ sơ ${dossier.id}`,
        },
        this.logger,
      );
    }

    // 6. LOCK: CEO/Admin locks dossier
    if (action === 'LOCK') {
      await dispatchNotifications(
        this.notificationsService,
        {
          organizationId: actor.organizationId,
          userIds: [dossier.salesUserId, dossier.operatorUserId],
          excludeUserId: actor.id,
          title: `Hồ sơ ${dossier.code} đã được khóa`,
          content: `Hồ sơ "${dossierName}" đã được chốt và khóa bởi ${actor.fullName || 'Ban Giám Đốc'}.`,
          type: 'DOSSIER',
          linkUrl,
          metadata: { dossierId: dossier.id, action },
          contextLabel: `workflow ${action} hồ sơ ${dossier.id}`,
        },
        this.logger,
      );
    }
  }

  private async findSubmissionFallbackRecipients(
    actor: CurrentUserPayload,
  ): Promise<string[]> {
    const userRepository = this.dataSource.getRepository(User);
    const qb = userRepository.createQueryBuilder('user');

    const users = await qb
      .innerJoin('user.roles', 'role')
      .where('user.organizationId = :organizationId', {
        organizationId: actor.organizationId,
      })
      .andWhere('user.status = :status', { status: UserStatus.ACTIVE })
      .andWhere('role.code IN (:...roleCodes)', {
        roleCodes: ['OPERATOR', 'CEO_ADMIN'],
      })
      .andWhere('user.id != :actorId', { actorId: actor.id })
      .select(['user.id'])
      .getMany();

    return [
      ...new Set(
        (users || [])
          .map((u) => u.id)
          .filter((id): id is string => Boolean(id && id !== actor.id)),
      ),
    ];
  }

  // =========================================================================
  // Unified Approvals Read Model (Folded from shallow ApprovalsService)
  // =========================================================================

  async findAllApprovals(
    user: CurrentUserPayload,
    query: WorkflowListQueryDto,
  ): Promise<{
    data: ReturnType<DossierWorkflowService['approvalItemResponse']>[];
    meta: { page: number; pageSize: number; total: number; totalPages: number };
  }>;
  async findAllApprovals(
    organizationId: string,
    userId: string,
    query: WorkflowListQueryDto,
  ): Promise<{
    data: ReturnType<DossierWorkflowService['approvalItemResponse']>[];
    meta: { page: number; pageSize: number; total: number; totalPages: number };
  }>;
  async findAllApprovals(
    userOrOrgId: CurrentUserPayload | string,
    userIdOrQuery: string | WorkflowListQueryDto,
    maybeQuery?: WorkflowListQueryDto,
  ) {
    const actor = normalizeApprovalActor(
      userOrOrgId,
      typeof userIdOrQuery === 'string' ? userIdOrQuery : undefined,
    );
    const query =
      typeof userOrOrgId === 'string'
        ? (maybeQuery as WorkflowListQueryDto)
        : (userIdOrQuery as WorkflowListQueryDto);

    this.assertTenantAccess(actor.organizationId);
    const page = query.page || 1;
    const pageSize = Math.min(query.pageSize || 20, 100);
    const qb = this.dataSource
      .getRepository(ApprovalRequest)
      .createQueryBuilder('approval')
      .leftJoinAndSelect('approval.dossier', 'dossier')
      .leftJoinAndSelect('approval.estimate', 'estimate')
      .leftJoinAndSelect('approval.reviewer', 'reviewer')
      .where('approval.organizationId = :organizationId', {
        organizationId: actor.organizationId,
      });

    applyApprovalVisibilityScope(qb, actor, this.dossierAccessPolicy);

    if (query.status)
      qb.andWhere('approval.status = :status', { status: query.status });
    qb.orderBy('approval.requestedAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    const [items, total] = await qb.getManyAndCount();
    return {
      data: items.map((item) => this.approvalItemResponse(item)),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async findOneApproval(
    user: CurrentUserPayload,
    id: string,
  ): Promise<{
    data: ReturnType<DossierWorkflowService['approvalItemResponse']>;
  }>;
  async findOneApproval(
    organizationId: string,
    userId: string,
    id: string,
  ): Promise<{
    data: ReturnType<DossierWorkflowService['approvalItemResponse']>;
  }>;
  async findOneApproval(
    userOrOrgId: CurrentUserPayload | string,
    userIdOrId: string,
    maybeId?: string,
  ) {
    const actor = normalizeApprovalActor(
      userOrOrgId,
      typeof userOrOrgId === 'string' ? userIdOrId : undefined,
    );
    const id =
      typeof userOrOrgId === 'string' ? (maybeId as string) : userIdOrId;

    this.assertTenantAccess(actor.organizationId);
    const qb = this.dataSource
      .getRepository(ApprovalRequest)
      .createQueryBuilder('approval')
      .leftJoinAndSelect('approval.dossier', 'dossier')
      .leftJoinAndSelect('approval.estimate', 'estimate')
      .leftJoinAndSelect('approval.reviewer', 'reviewer')
      .where('approval.id = :id', { id })
      .andWhere('approval.organizationId = :organizationId', {
        organizationId: actor.organizationId,
      });

    applyApprovalVisibilityScope(qb, actor, this.dossierAccessPolicy);

    const item = await qb.getOne();
    if (
      !item ||
      !canAccessApprovalItem(item, actor, this.dossierAccessPolicy)
    ) {
      throw new NotFoundException('Không tìm thấy yêu cầu phê duyệt');
    }
    return { data: this.approvalItemResponse(item) };
  }

  private approvalItemResponse(item: ApprovalRequest) {
    return {
      id: item.id,
      dossierId: item.dossierId,
      estimateId: item.estimateId,
      stepNo: item.stepNo,
      stepCode: item.stepCode,
      reviewerUserId: item.reviewerUserId,
      reviewer: item.reviewer
        ? {
            id: item.reviewer.id,
            fullName: item.reviewer.fullName,
            email: item.reviewer.email,
          }
        : undefined,
      status: item.status,
      requestedAt: item.requestedAt,
      decidedAt: item.decidedAt,
      comment: item.comment,
      dossier: item.dossier
        ? {
            id: item.dossier.id,
            code: item.dossier.code,
            name: item.dossier.name,
          }
        : undefined,
      estimate: item.estimate
        ? {
            id: item.estimate.id,
            versionNo: item.estimate.versionNo,
            status: item.estimate.status,
          }
        : undefined,
    };
  }

  // =========================================================================
  // Atomic Estimate Revision & Import Initialization Seams (Ticket 05)
  // =========================================================================

  async reviseApprovedEstimateInTx(
    manager: EntityManager,
    params: {
      user: CurrentUserPayload;
      dossier: Dossier;
      estimate: Estimate;
      wasApproved: boolean;
      targetEstimateStatus: EstimateStatus;
    },
  ): Promise<{
    targetDossierStatus?: DossierStatus;
    updatedDossier?: Dossier;
    historyRecords: WorkflowHistory[];
  }> {
    const { user, dossier, estimate, wasApproved, targetEstimateStatus } =
      params;
    const historyRecords: WorkflowHistory[] = [];

    if (!wasApproved && dossier.status !== DossierStatus.EDITING) {
      return { updatedDossier: dossier, historyRecords };
    }

    const targetDossierStatus =
      targetEstimateStatus === EstimateStatus.SUBMITTED
        ? DossierStatus.RESUBMITTED
        : DossierStatus.EDITING;

    const historyRepo = manager.getRepository(WorkflowHistory);

    // If dossier was APPROVED or COMPLETED and is directly resubmitted, record intermediate EDITING state
    const needsIntermediateEditing =
      (dossier.status === DossierStatus.APPROVED ||
        dossier.status === DossierStatus.COMPLETED) &&
      targetDossierStatus === DossierStatus.RESUBMITTED;
    if (needsIntermediateEditing) {
      const intermediateHistory = await historyRepo.save(
        historyRepo.create({
          organizationId: user.organizationId,
          dossierId: dossier.id,
          estimateId: estimate.id,
          fromStatus: dossier.status,
          toStatus: DossierStatus.EDITING,
          action: 'REVISE',
          actorUserId: user.id,
          comment: 'Bắt đầu chỉnh sửa dự toán đã duyệt',
        }),
      );
      historyRecords.push(intermediateHistory);
    }

    const fromStatus = needsIntermediateEditing
      ? DossierStatus.EDITING
      : dossier.status;

    if (dossier.status !== targetDossierStatus) {
      dossier.status = targetDossierStatus;
      const updatedDossier = await manager.getRepository(Dossier).save(dossier);

      const finalHistory = await historyRepo.save(
        historyRepo.create({
          organizationId: user.organizationId,
          dossierId: dossier.id,
          estimateId: estimate.id,
          fromStatus,
          toStatus: targetDossierStatus,
          action:
            targetDossierStatus === DossierStatus.RESUBMITTED
              ? 'RESUBMIT'
              : 'REVISE',
          actorUserId: user.id,
          comment:
            targetDossierStatus === DossierStatus.RESUBMITTED
              ? 'Hoàn tất chỉnh sửa dự toán và gửi duyệt lại'
              : 'Lưu bản chỉnh sửa dự toán',
        }),
      );
      historyRecords.push(finalHistory);

      if (targetDossierStatus === DossierStatus.RESUBMITTED) {
        await this.updateApproval(
          manager,
          updatedDossier,
          estimate,
          user,
          'Dự toán được gửi duyệt lại sau khi chỉnh sửa',
          'RESUBMIT',
        );
      }

      return { targetDossierStatus, updatedDossier, historyRecords };
    }

    return { targetDossierStatus, updatedDossier: dossier, historyRecords };
  }

  async initializeImportedDossierInTx(
    manager: EntityManager,
    params: {
      user: CurrentUserPayload;
      dossier: Dossier;
      estimate?: Estimate;
    },
  ): Promise<{
    initialStatus: DossierStatus;
    approvalRequest?: ApprovalRequest;
    workflowHistory: WorkflowHistory;
  }> {
    const { user, dossier, estimate } = params;
    const organizationId = user.organizationId;

    const initialStatus = this.isAdmin(user)
      ? DossierStatus.IN_REVIEW
      : (user.roles || []).includes('OPERATOR')
        ? DossierStatus.SUBMITTED
        : DossierStatus.DRAFT;

    dossier.status = initialStatus;
    if (initialStatus === DossierStatus.IN_REVIEW && !dossier.operatorUserId) {
      dossier.operatorUserId = user.id;
    }
    await manager.getRepository(Dossier).save(dossier);

    if (estimate) {
      estimate.status =
        initialStatus === DossierStatus.IN_REVIEW
          ? EstimateStatus.IN_REVIEW
          : initialStatus === DossierStatus.SUBMITTED
            ? EstimateStatus.SUBMITTED
            : EstimateStatus.DRAFT;
      await manager.getRepository(Estimate).save(estimate);
    }

    const historyAction: ExtendedWorkflowHistoryAction =
      initialStatus === DossierStatus.DRAFT
        ? 'DRAFT'
        : initialStatus === DossierStatus.SUBMITTED
          ? 'SUBMIT'
          : 'START_REVIEW';

    const historyRepo = manager.getRepository(WorkflowHistory);
    const workflowHistory = await historyRepo.save(
      historyRepo.create({
        organizationId,
        dossierId: dossier.id,
        estimateId: estimate?.id,
        fromStatus: DossierStatus.DRAFT,
        toStatus: initialStatus,
        action: historyAction,
        actorUserId: user.id,
        comment: 'Khởi tạo hồ sơ từ tập tin Excel import dự toán',
      }),
    );

    let approvalRequest: ApprovalRequest | undefined;
    if (
      estimate &&
      (initialStatus === DossierStatus.SUBMITTED ||
        initialStatus === DossierStatus.IN_REVIEW)
    ) {
      const approvalRepo = manager.getRepository(ApprovalRequest);
      approvalRequest = await approvalRepo.save(
        approvalRepo.create({
          organizationId,
          dossierId: dossier.id,
          estimateId: estimate.id,
          stepNo: 1,
          stepCode:
            initialStatus === DossierStatus.IN_REVIEW
              ? 'EXECUTIVE_REVIEW'
              : 'OPERATOR_REVIEW',
          reviewerUserId:
            initialStatus === DossierStatus.IN_REVIEW
              ? user.id
              : dossier.operatorUserId,
          status: ApprovalStatus.PENDING,
          comment: 'Yêu cầu duyệt dự toán khởi tạo từ file import Excel',
        }),
      );
    }

    return { initialStatus, approvalRequest, workflowHistory };
  }
}

export { DossierWorkflowService as DossierLifecycleService };
