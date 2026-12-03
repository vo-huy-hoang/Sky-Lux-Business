import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { Payment } from '../dossiers/entities/payment.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { EstimateCostLine } from '../estimates/entities/estimate-cost-line.entity';
import { EstimateRevenueLine } from '../estimates/entities/estimate-revenue-line.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { DossierAccessModule } from '../dossiers/dossier-access.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Payment,
      Dossier,
      EstimateCostLine,
      EstimateRevenueLine,
    ]),
    DossierAccessModule,
    NotificationsModule,
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
