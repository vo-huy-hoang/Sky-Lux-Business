import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TasksService } from './tasks.service';
import { TaskAccessPolicyService } from './task-access-policy.service';
import { TasksController } from './tasks.controller';
import { Task } from './entities/task.entity';
import { TaskChecklistItem } from './entities/task-checklist-item.entity';
import { User } from '../users/entities/user.entity';

import { DossiersModule } from '../dossiers/dossiers.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { KpisModule } from '../kpis/kpis.module';
import { AttachmentsModule } from '../attachments/attachments.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Task, TaskChecklistItem, User]),
    DossiersModule,
    NotificationsModule,
    KpisModule,
    AttachmentsModule,
  ],
  controllers: [TasksController],
  providers: [TasksService, TaskAccessPolicyService],
  exports: [TasksService, TaskAccessPolicyService, TypeOrmModule],
})
export class TasksModule {}
