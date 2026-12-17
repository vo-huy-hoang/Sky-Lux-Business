import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { KpisService } from './kpis.service';
import { KpisController } from './kpis.controller';
import { KpiCatalogService } from './services/kpi-catalog.service';
import { KpiTargetService } from './services/kpi-target.service';
import { KpiEvaluationService } from './services/kpi-evaluation.service';
import { KpiEvidenceService } from './services/kpi-evidence.service';
import { KpiTarget } from './entities/kpi-target.entity';
import { KpiResult } from './entities/kpi-result.entity';
import { KpiMetricDefinition } from './entities/kpi-metric-definition.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { User } from '../users/entities/user.entity';
import { Task } from '../tasks/entities/task.entity';
import { FinancialsModule } from '../financials/financials.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AttachmentsModule } from '../attachments/attachments.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      KpiTarget,
      KpiResult,
      KpiMetricDefinition,
      Dossier,
      Customer,
      Supplier,
      Estimate,
      EstimateRevenueLine,
      EstimateCostLine,
      User,
      Task,
    ]),
    FinancialsModule,
    NotificationsModule,
    AttachmentsModule,
  ],
  controllers: [KpisController],
  providers: [
    KpiCatalogService,
    KpiTargetService,
    KpiEvaluationService,
    KpiEvidenceService,
    KpisService,
  ],
  exports: [
    KpisService,
    KpiCatalogService,
    KpiTargetService,
    KpiEvaluationService,
    KpiEvidenceService,
    TypeOrmModule,
  ],
})
export class KpisModule {}
