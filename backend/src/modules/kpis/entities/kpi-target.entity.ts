import { Entity, Column, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { User } from '../../users/entities/user.entity';
import { KpiPeriodType, KpiTargetSource } from '../../../common/enums';
import { type KpiScopeFilters } from '../types/kpi-scope-filters';

@Entity('kpi_targets')
export class KpiTarget extends BaseEntity {
  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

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

  @Column({ name: 'target_value', type: 'numeric', precision: 18, scale: 2 })
  targetValue: number;

  @Column({
    name: 'source',
    type: 'enum',
    enum: KpiTargetSource,
    default: KpiTargetSource.COMPANY_ASSIGNED,
  })
  source: KpiTargetSource;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy?: string;

  @Column({ name: 'scope_filters', type: 'jsonb', nullable: true })
  scopeFilters?: KpiScopeFilters | null;

  @Column({ name: 'scope_key', type: 'varchar', length: 64, default: '' })
  scopeKey: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  creator?: User;
}
