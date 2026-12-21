import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { FinanceController } from './finance.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [FinanceController],
})
export class BillingModule {}
