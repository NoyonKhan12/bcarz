import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

@Injectable()
export class RidesService {
  constructor(private prisma: PrismaService) {}

  async createRideRequest(data: any) {
    // Placeholder for ride request creation
    return null;
  }

  async getRides() {
    return this.prisma.ride.findMany();
  }
}
