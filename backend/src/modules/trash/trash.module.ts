import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module';
import { TasksModule } from '../tasks/tasks.module';
import { CustomersModule } from '../customers/customers.module';
import { DossierAccessModule } from '../dossiers/dossier-access.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { User } from '../users/entities/user.entity';
import { Customer } from '../customers/entities/customer.entity';
import { CustomerContact } from '../customers/entities/customer-contact.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { Department } from '../departments/entities/department.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { Task } from '../tasks/entities/task.entity';
import { Document } from '../documents/entities/document.entity';
import { Attachment } from '../attachments/entities/attachment.entity';
import { SavedReport } from '../reports/entities/report.entity';
import { Estimate } from '../estimates/entities/estimate.entity';
import { Dossier } from '../dossiers/entities/dossier.entity';
import { TrashController } from './trash.controller';
import { TrashService } from './trash.service';

@Module({
  imports: [
    UsersModule,
    TasksModule,
    CustomersModule,
    DossierAccessModule,
    AuditLogsModule,
    TypeOrmModule.forFeature([
      User,
      Customer,
      CustomerContact,
      Supplier,
      Department,
      Organization,
      Task,
      Document,
      Attachment,
      SavedReport,
      Estimate,
      Dossier,
    ]),
  ],
  controllers: [TrashController],
  providers: [TrashService],
})
export class TrashModule {}
