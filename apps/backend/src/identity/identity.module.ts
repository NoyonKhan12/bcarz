import { Module } from '@nestjs/common';
import { CustomerSignInController } from './customer-sign-in.js';
import { OpsAuthController } from './staff-session.controller.js';
import { Staff } from './staff.js';

@Module({
  controllers: [CustomerSignInController, OpsAuthController],
  providers: [Staff],
  exports: [Staff],
})
export class IdentityModule {}
