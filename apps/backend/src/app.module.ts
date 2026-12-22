import { BadRequestException, Controller, Get, Module, Query } from '@nestjs/common';
import { ApiQuery } from '@nestjs/swagger';
import { Database } from './database.js';
import { DatabaseModule } from './database.module.js';
import { BillingModule } from './billing/billing.module.js';
import { BookingModule } from './booking/booking.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { retiredBookingVehicleClass, splitFare } from './domain.js';
import { DispatchModule } from './dispatch/dispatch.module.js';
import { HealthController } from './health.controller.js';
import { IdentityModule } from './identity/identity.module.js';
import { JobScheduler } from './jobs.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { OpsConsoleController } from './ops.js';
import { ReportingModule } from './reporting/reporting.module.js';

const availabilitySql = `
  SELECT rate.vehicle_class, rate.total_paisa, rate.advance_bps, rate.duration_minutes
  FROM service_rates rate
  WHERE rate.published AND rate.service = $1 AND rate.pickup_zone = $2 AND rate.destination_zone = $3
    AND rate.vehicle_class <> $5
    AND EXISTS (
      SELECT 1 FROM resources resource
      WHERE resource.branch = 'dhaka' AND resource.kind = 'vehicle' AND resource.enabled
        AND resource.vehicle_class = rate.vehicle_class
        AND resource.eligible_until >= $4::timestamptz + make_interval(mins => rate.duration_minutes + rate.turnaround_minutes)
        AND NOT EXISTS (
          SELECT 1 FROM resource_reservations reservation
          LEFT JOIN bookings booking ON booking.id = reservation.booking_id
          WHERE reservation.active AND reservation.resource_type = resource.kind
            AND reservation.resource_id = resource.id
            AND reservation.occupied_window && tstzrange($4::timestamptz,
              $4::timestamptz + make_interval(mins => rate.duration_minutes + rate.turnaround_minutes), '[)')
            AND (booking.id IS NULL OR booking.status <> 'HELD' OR booking.expires_at > now())
        )
    )
  ORDER BY rate.total_paisa, rate.vehicle_class
`;

@Controller('availability')
class AvailabilityController {
  constructor(private readonly database: Database) {}

  @Get()
  @ApiQuery({ name: 'service', type: String })
  @ApiQuery({ name: 'pickup', type: String })
  @ApiQuery({ name: 'destination', type: String })
  @ApiQuery({ name: 'at', type: String, description: 'ISO 8601 UTC timestamp' })
  async search(@Query('service') service: unknown, @Query('pickup') pickup: unknown,
    @Query('destination') destination: unknown, @Query('at') at: unknown) {
    const zone = /^[a-z0-9-]{1,48}$/;
    if (typeof service !== 'string' || !['city', 'airport', 'interdistrict'].includes(service) ||
        typeof pickup !== 'string' || !zone.test(pickup) ||
        typeof destination !== 'string' || !zone.test(destination) ||
        typeof at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(at)) {
      throw new BadRequestException('INVALID_SEARCH');
    }
    const time = Date.parse(at);
    if (!Number.isFinite(time) || time <= Date.now()) throw new BadRequestException('INVALID_PICKUP_TIME');
    const { rows } = await this.database.pool.query<{
      vehicle_class: string; total_paisa: string; advance_bps: number; duration_minutes: number;
    }>(availabilitySql, [service, pickup, destination, new Date(time).toISOString(), retiredBookingVehicleClass]);
    return rows.map(row => ({
      vehicleClass: row.vehicle_class,
      durationMinutes: row.duration_minutes,
      farePaisa: splitFare(BigInt(row.total_paisa), row.advance_bps),
    }));
  }
}

@Module({
  imports: [DatabaseModule, IdentityModule, CatalogModule, DispatchModule, BillingModule, ReportingModule, MessagingModule, BookingModule],
  controllers: [AvailabilityController, OpsConsoleController, HealthController],
  providers: [JobScheduler],
})
export class AppModule {}
