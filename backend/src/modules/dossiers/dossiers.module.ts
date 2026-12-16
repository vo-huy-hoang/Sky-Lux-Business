import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DossiersService } from './dossiers.service';
import { DossiersController } from './dossiers.controller';
import { Dossier } from './entities/dossier.entity';
import { DossierPassenger } from './entities/dossier-passenger.entity';
import { Payment } from './entities/payment.entity';
import { Comment } from './entities/comment.entity';
import { Customer } from '../customers/entities/customer.entity';
import { User } from '../users/entities/user.entity';
import { BusinessLine } from '../master-data/entities/business-line.entity';
import { MarketType } from '../master-data/entities/market-type.entity';
import { ApprovalsModule } from '../approvals/approvals.module';
import { DocumentsModule } from '../documents/documents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { CustomersModule } from '../customers/customers.module';
import { DossierAccessModule } from './dossier-access.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Dossier,
      DossierPassenger,
      Payment,
      Comment,
      Customer,
      User,
      BusinessLine,
      MarketType,
    ]),
    DossierAccessModule,
    CustomersModule,
    ApprovalsModule,
    DocumentsModule,
    NotificationsModule,
    AuditLogsModule,
  ],
  controllers: [DossiersController],
  providers: [DossiersService],
  exports: [DossiersService, DossierAccessModule, TypeOrmModule],
})
export class DossiersModule {}
