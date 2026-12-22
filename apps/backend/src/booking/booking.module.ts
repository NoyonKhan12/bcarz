import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { BookingController } from './booking.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [BookingController],
})
export class BookingModule {}
