import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { User } from '../../users/entities/user.entity';

export type DisplayCodeEntityType = 'DOSSIER' | 'CUSTOMER';

@Entity('display_code_histories')
@Index('idx_display_code_histories_entity', [
  'organizationId',
  'entityType',
  'entityId',
  'createdAt',
])
@Index('idx_display_code_histories_org_created', [
  'organizationId',
  'createdAt',
])
export class DisplayCodeHistory extends BaseEntity {
  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ name: 'entity_type', type: 'varchar', length: 30 })
  entityType: DisplayCodeEntityType;

  @Column({ name: 'entity_id', type: 'uuid' })
  entityId: string;

  @Column({
    name: 'old_display_code',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  oldDisplayCode?: string | null;

  @Column({ name: 'new_display_code', type: 'varchar', length: 50 })
  newDisplayCode: string;

  @Column({ type: 'text' })
  reason: string;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy?: string | null;

  @Column({
    name: 'entity_status_at_change',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  entityStatusAtChange?: string | null;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'changed_by' })
  changedByUser?: User;
}
