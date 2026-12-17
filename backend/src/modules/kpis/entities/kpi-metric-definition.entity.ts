import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import {
  KpiCalculationMode,
  KpiMetricCategory,
  KpiValueFormat,
} from '../../../common/enums';
import { type KpiScopeFilters } from '../types/kpi-scope-filters';

/**
 * Per-organization customizable KPI metric catalog entry replacing rigid global enums.
 */
@Entity('kpi_metric_definitions')
@Index(
  'idx_kpi_metric_definitions_org_code_partial',
  ['organizationId', 'code'],
  {
    unique: true,
    where: '"deleted_at" IS NULL',
  },
)
export class KpiMetricDefinition extends BaseEntity {
  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @Column({ type: 'varchar', length: 64 })
  code: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description?: string | null;

  @Column({
    type: 'varchar',
    length: 32,
    default: KpiMetricCategory.ACTIVITY,
  })
  category: KpiMetricCategory;

  @Column({ name: 'unit_label', type: 'varchar', length: 40, default: 'lần' })
  unitLabel: string;

  @Column({
    name: 'value_format',
    type: 'varchar',
    length: 32,
    default: KpiValueFormat.COUNT,
  })
  valueFormat: KpiValueFormat;

  @Column({
    name: 'calculation_mode',
    type: 'varchar',
    length: 32,
    default: KpiCalculationMode.MANUAL,
  })
  calculationMode: KpiCalculationMode;

  @Column({
    name: 'system_formula_key',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  systemFormulaKey?: string | null;

  @Column({ name: 'is_system', type: 'boolean', default: false })
  isSystem: boolean;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'sort_order', type: 'int', default: 100 })
  sortOrder: number;

  @Column({ name: 'scope_filters', type: 'jsonb', nullable: true })
  scopeFilters?: KpiScopeFilters | null;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;
}
