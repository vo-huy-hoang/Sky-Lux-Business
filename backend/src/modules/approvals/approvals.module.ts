import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApprovalsController } from './approvals.controller';
import { ApprovalRequest } from './entities/approval-request.entity';
import { WorkflowHistory } from './entities/workflow-history.entity';
import { DossierChangeRequest } from './entities/dossier-change-request.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { DossierWorkflowService } from './dossier-workflow.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { DossierAccessModule } from '../dossiers/dossier-access.module';
import { CustomersModule } from '../customers/customers.module';
import { KpisModule } from '../kpis/kpis.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApprovalRequest,
      WorkflowHistory,
      DossierChangeRequest,
      Dossier,
      Estimate,
    ]),
    DossierAccessModule,
    CustomersModule,
    NotificationsModule,
    AuditLogsModule,
    KpisModule,
  ],
  controllers: [ApprovalsController],
  providers: [
    DossierWorkflowService,
    {
      provide: 'DossierLifecycleService',
      useExisting: DossierWorkflowService,
    },
  ],
  exports: [
    DossierWorkflowService,
    'DossierLifecycleService',
    TypeOrmModule,
  ],
})
export class ApprovalsModule {}

export { ApprovalsModule as DossierLifecycleModule };
