import { Injectable, NotFoundException } from '@nestjs/common';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ImportSession } from './entities/import-session.entity';

export type ImportSessionVisibilityScope = 'ALL' | 'OWN';

const VIEW_ALL_ROLES = new Set([
  'SUPER_ADMIN',
  'CEO_ADMIN',
  'DIRECTOR',
  'ADMIN',
  'OPERATOR',
]);

const VIEW_ALL_PERMISSIONS = new Set([
  '*',
  'import.view.all',
  'import.manage.all',
  'dossier.view.all',
  'dossier.manage.all',
]);

/**
 * Centralized domain policy seam controlling tenant + uploader-scoped
 * access to import staging sessions.
 */
@Injectable()
export class ImportAccessPolicyService {
  /**
   * Executive, admin, and operations roles (or explicit global import/dossier
   * capabilities) can inspect and operate on all import sessions within their
   * organization.
   */
  hasViewAllSessions(user: CurrentUserPayload): boolean {
    const roles = user.roles || [];
    const permissions = user.permissions || [];
    return (
      roles.some((role) => VIEW_ALL_ROLES.has(role)) ||
      permissions.some((permission) => VIEW_ALL_PERMISSIONS.has(permission))
    );
  }

  resolveVisibilityScope(
    user: CurrentUserPayload,
  ): ImportSessionVisibilityScope {
    return this.hasViewAllSessions(user) ? 'ALL' : 'OWN';
  }

  /**
   * Anti-IDOR access guard for single import session reads and mutations.
   * Throws 404 NotFoundException if the session does not exist, belongs to
   * another organization, or falls outside the caller's ownership scope.
   */
  assertCanAccessSession(
    user: CurrentUserPayload,
    session: ImportSession | null | undefined,
    sessionId?: string,
  ): ImportSession {
    const targetId = sessionId || session?.id || '';
    const notFoundMessage = `Không tìm thấy phiên nhập dữ liệu với ID: ${targetId}`;

    if (!session || session.organizationId !== user.organizationId) {
      throw new NotFoundException(notFoundMessage);
    }

    if (this.hasViewAllSessions(user)) {
      return session;
    }

    if (!session.uploadedBy || session.uploadedBy !== user.id) {
      throw new NotFoundException(notFoundMessage);
    }

    return session;
  }
}
