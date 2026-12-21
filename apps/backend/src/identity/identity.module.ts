import { Module } from '@nestjs/common';
import { CustomerAccountController } from './customer-account.controller.js';
import { CustomerIdentity } from './customer-identity.js';
import { CustomerSignInController } from './customer-sign-in.js';
import { OpsAuthController } from './staff-session.controller.js';
import { Staff } from './staff.js';

@Module({
  controllers: [CustomerAccountController, CustomerSignInController, OpsAuthController],
  providers: [Staff, CustomerIdentity],
  exports: [Staff, CustomerIdentity],
})
export class IdentityModule {}
