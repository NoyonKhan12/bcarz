import { BadRequestException, Body, ConflictException, Controller, Get, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { Database } from '../database.js';
import { Staff } from '../identity/staff.js';
import { recordAudit } from '../identity/staff-auth.js';
import { requireSameOrigin } from '../identity/same-origin.js';
import { resolveIncident, substituteDriver } from './assignment.js';

type Input = Record<string, unknown>;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

@Controller('ops/bookings')
export class DispatchOpsController {
  constructor(private readonly database: Database, private readonly staffAuth: Staff) {}

  @Post(':id/assignments')
  async assign(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    requireSameOrigin(origin);
    const staff = await this.staffAuth.authenticate(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const resourceId = input?.resourceId;
    if (resourceId !== undefined && (typeof resourceId !== 'string' || !uuid.test(resourceId))) {
      throw new BadRequestException('INVALID_ASSIGNMENT_INPUT');
    }
    try {
      const result = await substituteDriver(this.database.pool, id, resourceId);
      await recordAudit(this.database.pool, staff, 'booking.driver_assigned', 'booking', id, {
        before: { driverResourceId: result.previousDriverResourceId }, after: { driverResourceId: result.driverResourceId },
      });
      return result;
    } catch (error) {
      if (error instanceof Error && ['NO_ACTIVE_DRIVER_RESERVATION', 'NO_SUBSTITUTE_AVAILABLE', 'DRIVER_UNAVAILABLE', 'AVAILABILITY_CHANGED'].includes(error.message)) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  @Get(':id/assignments')
  async history(@Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    await this.staffAuth.authenticate(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query(`
      SELECT assignment.id, assignment.resource_id AS "resourceId", assignment.state,
        assignment.offered_at AS "offeredAt", assignment.responded_at AS "respondedAt",
        driver.name AS "driverName", driver.phone AS "driverPhone"
      FROM assignments assignment
      LEFT JOIN driver_profiles driver ON driver.resource_id = assignment.resource_id
      WHERE assignment.booking_id = $1
      ORDER BY assignment.offered_at DESC
    `, [id]);
    return rows;
  }

  @Get(':id/trip-events')
  async tripEvents(@Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    await this.staffAuth.authenticate(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query(`
      SELECT event.id, event.event_type AS "eventType", event.occurred_at AS "occurredAt",
        event.odometer, event.severity, event.notes, driver.name AS "driverName",
        event.resolved_at AS "resolvedAt", resolver.full_name AS "resolvedBy"
      FROM trip_events event
      LEFT JOIN driver_profiles driver ON driver.resource_id = event.resource_id
      LEFT JOIN staff_users resolver ON resolver.id = event.resolved_by
      WHERE event.booking_id = $1
      ORDER BY event.occurred_at
    `, [id]);
    return rows;
  }

  @Post(':id/trip-events/:eventId/resolution')
  async resolveTripIncident(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Param('eventId') eventId: string) {
    requireSameOrigin(origin);
    const staff = await this.staffAuth.authenticate(cookie);
    if (!uuid.test(id) || !uuid.test(eventId)) throw new NotFoundException();
    try {
      await resolveIncident(this.database.pool, id, eventId, staff.id);
    } catch (error) {
      if (error instanceof Error && error.message === 'INCIDENT_NOT_FOUND') throw new NotFoundException(error.message);
      throw error;
    }
    await recordAudit(this.database.pool, staff, 'incident.resolved', 'trip_event', eventId, { bookingId: id });
    return { id: eventId, resolved: true };
  }
}
