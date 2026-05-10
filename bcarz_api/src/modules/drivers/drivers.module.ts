import { Module } from '@nestjs/common';
import { DriversService } from './drivers.service';
import { PrismaModule } from '@/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [DriversService],
  exports: [DriversService],
})
export class DriversModule {}
