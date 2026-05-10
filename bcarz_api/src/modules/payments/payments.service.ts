import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

@Injectable()
export class PaymentsService {
  constructor(private prisma: PrismaService) {}

  async processRidePayment(rideId: string) {
    // Placeholder for payment processing
    return null;
  }

  async getDriverDueAmount(driverId: string) {
    const driver = await this.prisma.driver.findUnique({
      where: { id: driverId },
    });
    return driver?.dueAmount || 0;
  }

  async settleDriverPayment(driverId: string, amount: number) {
    return this.prisma.driver.update({
      where: { id: driverId },
      data: { dueAmount: 0, lastPaymentDate: new Date() },
    });
  }
}
