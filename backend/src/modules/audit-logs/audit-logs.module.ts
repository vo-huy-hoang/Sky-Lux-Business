import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLog } from './entities/audit-log.entity';
import { DisplayCodeHistory } from './entities/display-code-history.entity';
import { DisplayCodeService } from './display-code.service';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLog, DisplayCodeHistory])],
  controllers: [AuditLogsController],
  providers: [AuditLogsService, DisplayCodeService],
  exports: [AuditLogsService, DisplayCodeService, TypeOrmModule],
})
export class AuditLogsModule {}
