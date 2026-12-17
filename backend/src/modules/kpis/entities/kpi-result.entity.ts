import { Entity, Column, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { User } from '../../users/entities/user.entity';
import { KpiPeriodType } from '../../../common/enums';
import { KpiTarget } from './kpi-target.entity';

export interface KpiCompletionLogEntry {
  id: string;
  completedAt: string;
  incrementBy: number;
  note?: string | null;
  source: 'ONE_CLICK' | 'TASK';
  actorId?: string | null;
  actorName?: string | null;
  taskId?: string | null;
  taskTitle?: string | null;
  attachmentIds?: string[];
}

@Entity('kpi_results')
export class KpiResult extends BaseEntity {
  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ name: 'target_id', type: 'uuid', nullable: true })
  targetId?: string | null;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({
    name: 'metric_code',
    type: 'varchar',
    length: 64,
  })
  metricCode: string;

  @Column({
    name: 'period_type',
    type: 'enum',
    enum: KpiPeriodType,
    default: KpiPeriodType.MONTHLY,
  })
  periodType: KpiPeriodType;

  @Column({ name: 'period_start', type: 'date' })
  periodStart: string;

  @Column({ name: 'period_end', type: 'date' })
  periodEnd: string;

  @Column({
    name: 'actual_value',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  actualValue: number;

  @Column({
    name: 'achievement_rate',
    type: 'numeric',
    precision: 10,
    scale: 2,
    default: 0,
  })
  achievementRate: number;

  @Column({ name: 'is_locked', type: 'boolean', default: false })
  isLocked: boolean;

  @Column({ name: 'completion_logs', type: 'jsonb', nullable: true })
  completionLogs?: KpiCompletionLogEntry[] | null;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => KpiTarget, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'target_id' })
  target?: KpiTarget;
}
