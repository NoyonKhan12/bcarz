import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService) {}

  async getCustomerById(customerId: string) {
    return this.prisma.customer.findUnique({
      where: { id: customerId },
      include: { user: true },
    });
  }

  async getCustomerRides(customerId: string) {
    return this.prisma.rideRequest.findMany({
      where: { customerId },
    });
  }
}
