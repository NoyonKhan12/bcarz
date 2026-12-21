import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { DispatchOpsController } from './dispatch-ops.controller.js';
import { DriverController } from './driver.controller.js';
import { DriverIdentity } from './driver-identity.js';

@Module({
  imports: [IdentityModule],
  controllers: [DriverController, DispatchOpsController],
  providers: [DriverIdentity],
})
export class DispatchModule {}
