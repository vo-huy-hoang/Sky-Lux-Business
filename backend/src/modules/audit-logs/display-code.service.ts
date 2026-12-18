import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, ObjectLiteral, Repository } from 'typeorm';
import {
  DisplayCodeEntityType,
  DisplayCodeHistory,
} from './entities/display-code-history.entity';
import { AuditLogsService } from './audit-logs.service';
import { AuditAction, AuditEntityType } from './audit-event.constants';
import { toPublicUser } from '../../common/utils/public-user';

@Injectable()
export class DisplayCodeService {
  constructor(
    @InjectRepository(DisplayCodeHistory)
    private readonly historyRepository: Repository<DisplayCodeHistory>,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async assertUniqueDisplayCode<T extends ObjectLiteral>(
    repository: Repository<T>,
    alias: string,
    organizationId: string,
    displayCode: string,
    excludeId?: string,
    entityLabel = 'Bản ghi',
  ): Promise<void> {
    if (typeof repository.createQueryBuilder !== 'function') {
      return;
    }

    const qb = repository
      .createQueryBuilder(alias)
      .where(`${alias}.organizationId = :organizationId`, { organizationId })
      .andWhere(`UPPER(${alias}.displayCode) = UPPER(:displayCode)`, {
        displayCode,
      });

    if (excludeId) {
      qb.andWhere(`${alias}.id != :excludeId`, { excludeId });
    }

    const existing = await qb.getOne();
    if (existing) {
      throw new ConflictException(
        `${entityLabel} với mã hiển thị "${displayCode}" đã tồn tại trong tổ chức của bạn`,
      );
    }
  }

  async recordChange(
    manager: EntityManager | undefined,
    params: {
      organizationId: string;
      entityType: DisplayCodeEntityType;
      entityId: string;
      oldDisplayCode?: string | null;
      newDisplayCode: string;
      reason: string;
      changedBy?: string | null;
      entityStatusAtChange?: string | null;
    },
  ): Promise<DisplayCodeHistory> {
    const repo = manager
      ? manager.getRepository(DisplayCodeHistory)
      : this.historyRepository;

    const entry = repo.create({
      organizationId: params.organizationId,
      entityType: params.entityType,
      entityId: params.entityId,
      oldDisplayCode: params.oldDisplayCode ?? null,
      newDisplayCode: params.newDisplayCode,
      reason: params.reason,
      changedBy: params.changedBy ?? null,
      entityStatusAtChange: params.entityStatusAtChange ?? null,
    });

    const saved = await repo.save(entry);

    await this.auditLogsService.record({
      organizationId: params.organizationId,
      actorUserId: params.changedBy ?? undefined,
      action:
        params.entityType === 'DOSSIER'
          ? AuditAction.DOSSIER_DISPLAY_CODE_CHANGED
          : AuditAction.CUSTOMER_DISPLAY_CODE_CHANGED,
      entityType:
        params.entityType === 'DOSSIER'
          ? AuditEntityType.DOSSIER
          : AuditEntityType.CUSTOMER,
      entityId: params.entityId,
      beforeData: {
        displayCode: params.oldDisplayCode ?? null,
      },
      afterData: {
        displayCode: params.newDisplayCode,
        reason: params.reason,
        entityStatusAtChange: params.entityStatusAtChange ?? null,
      },
    });

    return saved;
  }

  async getHistory(
    organizationId: string,
    entityType: DisplayCodeEntityType,
    entityId: string,
  ) {
    const items = await this.historyRepository.find({
      where: { organizationId, entityType, entityId },
      relations: { changedByUser: true },
      order: { createdAt: 'DESC' },
    });

    return {
      data: items.map((item) => ({
        id: item.id,
        organizationId: item.organizationId,
        entityType: item.entityType,
        entityId: item.entityId,
        oldDisplayCode: item.oldDisplayCode ?? null,
        newDisplayCode: item.newDisplayCode,
        reason: item.reason,
        changedBy: item.changedBy ?? null,
        changedByUser: item.changedByUser
          ? toPublicUser(item.changedByUser)
          : null,
        entityStatusAtChange: item.entityStatusAtChange ?? null,
        createdAt: item.createdAt,
      })),
    };
  }
}
