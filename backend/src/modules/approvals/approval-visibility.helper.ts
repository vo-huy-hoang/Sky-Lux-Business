import { Brackets, SelectQueryBuilder } from 'typeorm';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import type { DossierAccessPolicyService } from '../dossiers/dossier-access-policy.service';
import type { ApprovalRequest } from './entities/approval-request.entity';

/**
 * Normalizes either a full `CurrentUserPayload` or a legacy `(organizationId, userId)` pair
 * into a `CurrentUserPayload` for approvals read queries.
 */
export function normalizeApprovalActor(
  userOrOrgId: CurrentUserPayload | string,
  userId?: string,
): CurrentUserPayload {
  if (typeof userOrOrgId !== 'string') {
    return userOrOrgId;
  }
  return {
    id: userId ?? '',
    organizationId: userOrOrgId,
    employeeCode: '',
    fullName: '',
    email: '',
    roles: [],
    permissions: [],
  };
}

/**
 * Applies `DossierAccessPolicyService` visibility scoping to an `ApprovalRequest` query.
 * - Callers with `hasViewAllAccess` retain organization-wide visibility (including `reviewerUserId IS NULL`).
 * - Restricted callers only see requests directly assigned to them (`reviewerUserId = actor.id`)
 *   or unassigned requests (`reviewerUserId IS NULL`) whose linked `dossier` passes `applyVisibilityScope`.
 */
export function applyApprovalVisibilityScope(
  qb: SelectQueryBuilder<ApprovalRequest>,
  actor: CurrentUserPayload,
  dossierAccessPolicy?: DossierAccessPolicyService,
): void {
  if (dossierAccessPolicy?.hasViewAllAccess(actor)) {
    return;
  }

  if (!dossierAccessPolicy) {
    // Fail-closed when policy service is not wired: restrict to directly assigned requests only.
    qb.andWhere('approval.reviewerUserId = :reviewerUserId', {
      reviewerUserId: actor.id,
    });
    return;
  }

  const permissions = actor.permissions || [];
  const needsTeamJoin =
    permissions.includes('dossier.view.team') && Boolean(actor.departmentId);
  const salesUserAlias = 'dossierPolicySalesUser';
  const operatorUserAlias = 'dossierPolicyOperatorUser';

  if (needsTeamJoin) {
    qb.leftJoinAndSelect(
      'dossier.salesUser',
      salesUserAlias,
      `${salesUserAlias}.organizationId = dossier.organizationId`,
    ).leftJoinAndSelect(
      'dossier.operatorUser',
      operatorUserAlias,
      `${operatorUserAlias}.organizationId = dossier.organizationId`,
    );
  }

  qb.andWhere(
    new Brackets((orQb) => {
      orQb
        .where('approval.reviewerUserId = :approvalReviewerUserId', {
          approvalReviewerUserId: actor.id,
        })
        .orWhere(
          new Brackets((unassignedQb) => {
            unassignedQb.where('approval.reviewerUserId IS NULL');
            dossierAccessPolicy.applyVisibilityScope(
              unassignedQb as unknown as SelectQueryBuilder<ApprovalRequest>,
              'dossier',
              actor,
              needsTeamJoin ? { salesUserAlias, operatorUserAlias } : undefined,
            );
          }),
        );
    }),
  );
}

/**
 * Entity-level defense-in-depth check matching `applyApprovalVisibilityScope` for single-item lookups.
 */
export function canAccessApprovalItem(
  item: ApprovalRequest,
  actor: CurrentUserPayload,
  dossierAccessPolicy?: DossierAccessPolicyService,
): boolean {
  if (item.organizationId !== actor.organizationId) {
    return false;
  }
  if (dossierAccessPolicy?.hasViewAllAccess(actor)) {
    return true;
  }
  if (item.reviewerUserId) {
    return item.reviewerUserId === actor.id;
  }
  if (!dossierAccessPolicy) {
    return false;
  }
  return dossierAccessPolicy.canViewDossier(actor, item.dossier);
}
