import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { ReportingController } from './reporting.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [ReportingController],
})
export class ReportingModule {}
