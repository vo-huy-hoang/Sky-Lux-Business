import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApprovalRequest } from './entities/approval-request.entity';
import { WorkflowListQueryDto } from './dto/workflow-list-query.dto';
import { DossierWorkflowService } from './dossier-workflow.service';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import {
  applyApprovalVisibilityScope,
  canAccessApprovalItem,
  normalizeApprovalActor,
} from './approval-visibility.helper';

@Injectable()
export class ApprovalsService {
  constructor(
    @InjectRepository(ApprovalRequest)
    private readonly approvalRepository: Repository<ApprovalRequest>,
    @Optional()
    private readonly dossierWorkflowService?: DossierWorkflowService,
    @Optional()
    private readonly dossierAccessPolicy?: DossierAccessPolicyService,
  ) {}

  async findAll(user: CurrentUserPayload, query: WorkflowListQueryDto): Promise<any>;
  async findAll(
    organizationId: string,
    userId: string,
    query: WorkflowListQueryDto,
  ): Promise<any>;
  async findAll(
    userOrOrgId: CurrentUserPayload | string,
    userIdOrQuery: string | WorkflowListQueryDto,
    maybeQuery?: WorkflowListQueryDto,
  ) {
    if (this.dossierWorkflowService) {
      if (typeof userOrOrgId === 'string') {
        return this.dossierWorkflowService.findAllApprovals(
          userOrOrgId,
          userIdOrQuery as string,
          maybeQuery as WorkflowListQueryDto,
        );
      }
      return this.dossierWorkflowService.findAllApprovals(
        userOrOrgId,
        userIdOrQuery as WorkflowListQueryDto,
      );
    }

    const actor = normalizeApprovalActor(
      userOrOrgId,
      typeof userIdOrQuery === 'string' ? userIdOrQuery : undefined,
    );
    const query =
      typeof userOrOrgId === 'string'
        ? (maybeQuery as WorkflowListQueryDto)
        : (userIdOrQuery as WorkflowListQueryDto);

    const page = query.page || 1;
    const pageSize = Math.min(query.pageSize || 20, 100);
    const qb = this.approvalRepository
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
      data: items.map((item) => this.toResponse(item)),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  async findOne(user: CurrentUserPayload, id: string): Promise<any>;
  async findOne(
    organizationId: string,
    userId: string,
    id: string,
  ): Promise<any>;
  async findOne(
    userOrOrgId: CurrentUserPayload | string,
    userIdOrId: string,
    maybeId?: string,
  ) {
    if (this.dossierWorkflowService) {
      if (typeof userOrOrgId === 'string') {
        return this.dossierWorkflowService.findOneApproval(
          userOrOrgId,
          userIdOrId,
          maybeId as string,
        );
      }
      return this.dossierWorkflowService.findOneApproval(
        userOrOrgId,
        userIdOrId,
      );
    }

    const actor = normalizeApprovalActor(
      userOrOrgId,
      typeof userOrOrgId === 'string' ? userIdOrId : undefined,
    );
    const id = typeof userOrOrgId === 'string' ? (maybeId as string) : userIdOrId;

    const qb = this.approvalRepository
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
    return { data: this.toResponse(item) };
  }

  private toResponse(item: ApprovalRequest) {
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
}
