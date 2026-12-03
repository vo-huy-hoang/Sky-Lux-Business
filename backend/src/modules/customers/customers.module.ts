import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersService } from './customers.service';
import { CustomersController } from './customers.controller';
import { Customer } from './entities/customer.entity';
import { CustomerContact } from './entities/customer-contact.entity';
import { CustomerActivity } from './entities/customer-activity.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { User } from '../users/entities/user.entity';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { CustomerActivitiesService } from './customer-activities.service';
import { CustomerAccessPolicyService } from './customer-access-policy.service';
import { FinancialsModule } from '../financials/financials.module';
import { DossierAccessModule } from '../dossiers/dossier-access.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Customer,
      CustomerContact,
      CustomerActivity,
      Dossier,
      User,
    ]),
    AuditLogsModule,
    FinancialsModule,
    DossierAccessModule,
  ],
  controllers: [CustomersController],
  providers: [CustomersService, CustomerActivitiesService, CustomerAccessPolicyService],
  exports: [
    CustomersService,
    CustomerActivitiesService,
    CustomerAccessPolicyService,
    TypeOrmModule,
  ],
})
export class CustomersModule {}
