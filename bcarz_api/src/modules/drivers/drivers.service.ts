import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

@Injectable()
export class DriversService {
  constructor(private prisma: PrismaService) {}

  async getAvailableDrivers(scheduledTime: Date) {
    // Placeholder for getting available drivers
    return [];
  }

  async updateDriverStatus(driverId: string, status: string) {
    return this.prisma.driver.update({
      where: { id: driverId },
      data: { user: { update: { status: status as any } } },
    });
  }
}
