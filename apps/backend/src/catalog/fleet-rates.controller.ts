import {
  BadRequestException, Body, ConflictException, Controller, Get, Headers, NotFoundException, Param, Post, Query,
} from '@nestjs/common';
import { ApiQuery } from '@nestjs/swagger';
import { Database } from '../database.js';
import { Staff } from '../identity/staff.js';
import { recordAudit } from '../identity/staff-auth.js';
import { requireSameOrigin } from '../identity/same-origin.js';
import { normalizePhone } from '../domain.js';
import { isAirportTransfer } from '../trip-locations.js';

type Input = Record<string, unknown>;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const slug = /^[a-z0-9-]{1,48}$/;
const services = ['city', 'airport', 'interdistrict', 'return'];
const vehicleClasses = ['sedan', 'suv', 'mpv', 'micro', 'hiace', 'coaster'];
const dayMinutes = 24 * 60;

const conflict = (error: unknown, code: string): never => {
  if (error instanceof Error && (error as { code?: string }).code === '23505') throw new ConflictException(code);
  throw error as Error;
};

const isIntegerBetween = (value: unknown, minimum: number, maximum: number): boolean =>
  Number.isInteger(value) && (value as number) >= minimum && (value as number) <= maximum;

const fleetRead = `
  SELECT resource.id, resource.kind, resource.branch, resource.vehicle_class AS "vehicleClass",
    resource.eligible_until AS "eligibleUntil", resource.enabled,
    count(reservation.id) FILTER (WHERE reservation.booking_id IS NOT NULL
      AND reservation.occupied_window @> now()) AS "busyNow",
    count(reservation.id) FILTER (WHERE reservation.booking_id IS NOT NULL
      AND lower(reservation.occupied_window) > now()) AS "upcoming",
    count(reservation.id) FILTER (WHERE reservation.booking_id IS NULL
      AND reservation.occupied_window @> now()) AS "inMaintenance",
    driver.name AS "driverName", driver.name_bn AS "driverNameBn", driver.phone AS "driverPhone",
    driver.license_number AS "driverLicenseNumber", driver.license_expiry AS "driverLicenseExpiry",
    driver.photo_key AS "driverPhotoKey",
    vehicle.model AS "vehicleModel", vehicle.plate AS "vehiclePlate", vehicle.color AS "vehicleColor"
  FROM resources resource
  LEFT JOIN resource_reservations reservation ON reservation.resource_type = resource.kind
    AND reservation.resource_id = resource.id AND reservation.active
  LEFT JOIN driver_profiles driver ON driver.resource_id = resource.id
  LEFT JOIN vehicle_profiles vehicle ON vehicle.resource_id = resource.id
  GROUP BY resource.id, driver.name, driver.name_bn, driver.phone, driver.license_number, driver.license_expiry,
    driver.photo_key, vehicle.model, vehicle.plate, vehicle.color
`;

@Controller('ops')
export class CatalogController {
  constructor(private readonly database: Database, private readonly staffAuth: Staff) {}

  private async staff(cookie: string | undefined) {
    return this.staffAuth.authenticate(cookie);
  }

  private eligibleUntil(input: unknown): string {
    if (input === 'infinity') return input;
    if (typeof input === 'string' && /^\d{4}-\d\d-\d\d$/.test(input)) return input + 'T00:00:00Z';
    throw new BadRequestException('INVALID_FLEET_INPUT');
  }

  private isoTimestamp(input: unknown): string {
    if (typeof input !== 'string' || !Number.isFinite(Date.parse(input))) throw new BadRequestException('INVALID_MAINTENANCE_WINDOW');
    return new Date(input).toISOString();
  }

  private isoDate(input: unknown): string {
    if (typeof input !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(input)) throw new BadRequestException('INVALID_DRIVER_PROFILE');
    return input;
  }

  @Get('fleet')
  async fleet(@Headers('cookie') cookie: string | undefined) {
    await this.staff(cookie);
    const { rows } = await this.database.pool.query(`
      ${fleetRead}
      ORDER BY resource.enabled DESC, resource.kind, resource.vehicle_class NULLS LAST, resource.id
    `);
    return rows;
  }

  @Post('fleet')
  async addFleet(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    const kind = input?.kind;
    const vehicleClass = input?.vehicleClass;
    if ((kind !== 'vehicle' && kind !== 'driver') ||
        (kind === 'vehicle' && (typeof vehicleClass !== 'string' || !vehicleClasses.includes(vehicleClass))) ||
        (kind === 'driver' && vehicleClass !== undefined)) throw new BadRequestException('INVALID_FLEET_INPUT');
    const eligibleUntil = this.eligibleUntil(input?.eligibleUntil);
    if (kind === 'vehicle') {
      const knownClass = await this.database.pool.query(
        'SELECT 1 FROM service_rates WHERE vehicle_class = $1 LIMIT 1', [vehicleClass]);
      if (!knownClass.rowCount) throw new BadRequestException('UNKNOWN_VEHICLE_CLASS');
    }
    const { rows } = await this.database.pool.query(`
      INSERT INTO resources (kind, branch, vehicle_class, eligible_until)
      VALUES ($1, 'dhaka', $2, $3::timestamptz) RETURNING id, kind, branch, vehicle_class, eligible_until, enabled
    `, [kind, kind === 'vehicle' ? vehicleClass : null, eligibleUntil]);
    await recordAudit(this.database.pool, staff, 'fleet.created', 'resource', rows[0].id,
      { kind, vehicleClass: rows[0].vehicle_class });
    return rows[0];
  }

  @Post('fleet/:id/state')
  async fleetState(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const enabled = input?.enabled;
    const eligibleUntil = input?.eligibleUntil === undefined ? undefined : this.eligibleUntil(input.eligibleUntil);
    if (enabled !== undefined && typeof enabled !== 'boolean') throw new BadRequestException('INVALID_FLEET_INPUT');
    if (enabled === undefined && eligibleUntil === undefined) throw new BadRequestException('INVALID_FLEET_INPUT');
    const { rows: before } = await this.database.pool.query<{ enabled: boolean; eligible_until: string | null }>(
      'SELECT enabled, eligible_until FROM resources WHERE id = $1', [id]);
    if (!before[0]) throw new NotFoundException();
    const { rows } = await this.database.pool.query(`
      UPDATE resources SET enabled = COALESCE($2, enabled), eligible_until = COALESCE($3::timestamptz, eligible_until)
      WHERE id = $1 RETURNING id, kind, branch, vehicle_class, eligible_until, enabled
    `, [id, typeof enabled === 'boolean' ? enabled : null, eligibleUntil ?? null]);
    if (!rows[0]) throw new NotFoundException();
    await recordAudit(this.database.pool, staff, 'fleet.updated', 'resource', id, {
      before: { enabled: before[0].enabled, eligibleUntil: before[0].eligible_until },
      after: { enabled: rows[0].enabled, eligibleUntil: rows[0].eligible_until },
    });
    return rows[0];
  }

  @Post('fleet/:id/driver-profile')
  async setDriverProfile(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (name.length < 2 || name.length > 100 || !/\p{L}/u.test(name)) throw new BadRequestException('INVALID_DRIVER_PROFILE');
    const nameBn = typeof input?.nameBn === 'string' && input.nameBn.trim() ? input.nameBn.trim() : null;
    let phone: string;
    try { phone = normalizePhone(String(input?.phone ?? '')); }
    catch { throw new BadRequestException('INVALID_DRIVER_PROFILE'); }
    const licenseNumber = typeof input?.licenseNumber === 'string' && input.licenseNumber.trim()
      ? input.licenseNumber.trim().slice(0, 40) : null;
    const licenseExpiry = input?.licenseExpiry == null ? null : this.isoDate(input.licenseExpiry);
    // An opaque pointer to wherever the photo is hosted (external URL, or a storage key once real
    // object storage is introduced) -- there's no upload pipeline in this codebase, so ops pastes
    // a reference rather than uploading a file.
    if (input?.photoKey !== undefined && input.photoKey !== null && typeof input.photoKey !== 'string') {
      throw new BadRequestException('INVALID_DRIVER_PROFILE');
    }
    const photoKey = typeof input?.photoKey === 'string' && input.photoKey.trim() ? input.photoKey.trim().slice(0, 500) : null;
    const { rows: before } = await this.database.pool.query<{ name: string; phone: string }>(
      'SELECT name, phone FROM driver_profiles WHERE resource_id = $1', [id]);
    const { rows } = await this.database.pool.query(`
      INSERT INTO driver_profiles (resource_id, name, name_bn, phone, license_number, license_expiry, photo_key)
      SELECT $1, $2, $3, $4, $5, $6::date, $7 WHERE EXISTS (SELECT 1 FROM resources WHERE id = $1 AND kind = 'driver')
      ON CONFLICT (resource_id) DO UPDATE SET
        name = $2, name_bn = $3, phone = $4, license_number = $5, license_expiry = $6::date, photo_key = $7, updated_at = now()
      RETURNING resource_id
    `, [id, name, nameBn, phone, licenseNumber, licenseExpiry, photoKey]);
    if (!rows[0]) throw new NotFoundException();
    await recordAudit(this.database.pool, staff, 'fleet.driver_profile_updated', 'resource', id,
      { before: before[0] ?? null, after: { name, phone } });
    return { resourceId: id, name, nameBn, phone, licenseNumber, licenseExpiry, photoKey };
  }

  @Post('fleet/:id/vehicle-profile')
  async setVehicleProfile(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const model = typeof input?.model === 'string' ? input.model.trim() : '';
    const plate = typeof input?.plate === 'string' ? input.plate.trim().toUpperCase() : '';
    if (model.length < 2 || model.length > 60 || plate.length < 2 || plate.length > 20) {
      throw new BadRequestException('INVALID_VEHICLE_PROFILE');
    }
    const color = typeof input?.color === 'string' && input.color.trim() ? input.color.trim().slice(0, 30) : null;
    const { rows: before } = await this.database.pool.query<{ model: string; plate: string }>(
      'SELECT model, plate FROM vehicle_profiles WHERE resource_id = $1', [id]);
    const { rows } = await this.database.pool.query(`
      INSERT INTO vehicle_profiles (resource_id, model, plate, color)
      SELECT $1, $2, $3, $4 WHERE EXISTS (SELECT 1 FROM resources WHERE id = $1 AND kind = 'vehicle')
      ON CONFLICT (resource_id) DO UPDATE SET model = $2, plate = $3, color = $4, updated_at = now()
      RETURNING resource_id
    `, [id, model, plate, color]);
    if (!rows[0]) throw new NotFoundException();
    await recordAudit(this.database.pool, staff, 'fleet.vehicle_profile_updated', 'resource', id,
      { before: before[0] ?? null, after: { model, plate } });
    return { resourceId: id, model, plate, color };
  }

  @Post('fleet/:id/maintenance')
  async scheduleMaintenance(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const startAt = this.isoTimestamp(input?.startAt);
    const endAt = this.isoTimestamp(input?.endAt);
    if (Date.parse(endAt) <= Date.parse(startAt)) throw new BadRequestException('INVALID_MAINTENANCE_WINDOW');
    const reason = typeof input?.reason === 'string' && input.reason.trim() ? input.reason.trim().slice(0, 200) : null;
    const { rows: [resource] } = await this.database.pool.query<{ kind: string }>(
      'SELECT kind FROM resources WHERE id = $1', [id],
    );
    if (!resource) throw new NotFoundException();
    try {
      const { rows } = await this.database.pool.query<{ id: string }>(`
        INSERT INTO resource_reservations (resource_type, resource_id, booking_id, occupied_window, reason)
        VALUES ($1, $2, NULL, tstzrange($3::timestamptz, $4::timestamptz, '[)'), $5)
        RETURNING id
      `, [resource.kind, id, startAt, endAt, reason]);
      await recordAudit(this.database.pool, staff, 'fleet.maintenance_scheduled', 'resource', id, { startAt, endAt, reason });
      return { id: rows[0].id, resourceId: id, startAt, endAt, reason };
    } catch (error) {
      if (error instanceof Error && (error as { code?: string }).code === '23P01') throw new ConflictException('MAINTENANCE_CONFLICT');
      throw error;
    }
  }

  @Get('fleet/:id/maintenance')
  async listMaintenance(@Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query(`
      SELECT id, lower(occupied_window) AS "startAt", upper(occupied_window) AS "endAt", reason
      FROM resource_reservations
      WHERE resource_id = $1 AND booking_id IS NULL AND active AND upper(occupied_window) > now()
      ORDER BY lower(occupied_window)
    `, [id]);
    return rows;
  }

  @Post('fleet/maintenance/:id/release')
  async releaseMaintenance(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string) {
    requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query<{ resource_id: string; start_at: string; end_at: string }>(`
      UPDATE resource_reservations SET active = false
      WHERE id = $1 AND booking_id IS NULL AND active
      RETURNING resource_id, lower(occupied_window) AS start_at, upper(occupied_window) AS end_at
    `, [id]);
    if (!rows[0]) throw new NotFoundException();
    await recordAudit(this.database.pool, staff, 'fleet.maintenance_released', 'resource', rows[0].resource_id, {
      maintenanceId: id, startAt: rows[0].start_at, endAt: rows[0].end_at,
      before: { active: true }, after: { active: false },
    });
    return { released: true };
  }

  @Get('rates')
  @ApiQuery({ name: 'service', required: false })
  @ApiQuery({ name: 'published', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'page', required: false })
  async rates(@Headers('cookie') cookie: string | undefined, @Query('service') service?: string,
    @Query('published') published?: string, @Query('q') q?: string, @Query('page') page?: string) {
    await this.staff(cookie);
    if (service !== undefined && !services.includes(service)) throw new BadRequestException('INVALID_SERVICE_FILTER');
    let publishedFilter: boolean | null = null;
    if (published === 'true') publishedFilter = true;
    else if (published === 'false') publishedFilter = false;
    else if (published !== undefined) throw new BadRequestException('INVALID_PUBLISHED_FILTER');
    const search = q && q.length >= 2 && q.length <= 48 ? q.trim() : null;
    const pageNumber = page === undefined ? 1 : Number(page);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 2000) throw new BadRequestException('INVALID_PAGE');
    const pageSize = 200;
    const pattern = search ? `%${search}%` : null;
    const where = `
      WHERE ($1::text IS NULL OR rate.service = $1)
        AND ($2::boolean IS NULL OR rate.published = $2)
        AND ($3::text IS NULL OR rate.pickup_zone ILIKE $3 OR rate.destination_zone ILIKE $3 OR rate.vehicle_class ILIKE $3)`;
    const parameters = [service ?? null, publishedFilter, pattern];
    const [versions, totals] = await Promise.all([
      this.database.pool.query(`
        SELECT rate.id, rate.service, rate.pickup_zone, rate.destination_zone, rate.vehicle_class AS "vehicleClass",
          rate.version, rate.total_paisa::text AS "totalPaisa", rate.advance_bps AS "advanceBps",
          rate.duration_minutes AS "durationMinutes", rate.turnaround_minutes AS "turnaroundMinutes",
          rate.cancellation_minutes AS "cancellationMinutes", rate.published
        FROM service_rates rate${where}
        ORDER BY rate.service, rate.pickup_zone, rate.destination_zone, rate.vehicle_class, rate.version DESC
        LIMIT $4 OFFSET $5
      `, [...parameters, pageSize, (pageNumber - 1) * pageSize]),
      this.database.pool.query<{ total: string }>(
        `SELECT count(*) AS total FROM service_rates rate${where}`, parameters),
    ]);
    const total = Number(totals.rows[0].total);
    return {
      versions: versions.rows, total, page: pageNumber,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  @Post('rates')
  async addRate(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    this.staffAuth.requireAdmin(staff);
    const route = this.route(input);
    const totalPaisa = input?.totalPaisa;
    const publish = input?.publish === true;
    if (!isIntegerBetween(totalPaisa, 1, 1e11) || !isIntegerBetween(input?.advanceBps, 1, 10000) ||
        !isIntegerBetween(input?.durationMinutes, 1, 14 * dayMinutes) ||
        !isIntegerBetween(input?.turnaroundMinutes, 0, 14 * dayMinutes) ||
        !isIntegerBetween(input?.cancellationMinutes, 0, 14 * dayMinutes)) {
      throw new BadRequestException('INVALID_RATE');
    }
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [this.routeKey(route)]);
      if (publish) {
        await client.query(`
          UPDATE service_rates SET published = false
          WHERE service = $1 AND pickup_zone = $2 AND destination_zone = $3 AND vehicle_class = $4 AND published
        `, [route.service, route.pickup, route.destination, route.vehicleClass]);
      }
      const { rows } = await client.query<{ id: string; version: number; published: boolean }>(`
        INSERT INTO service_rates (service, pickup_zone, destination_zone, vehicle_class, version, total_paisa,
          advance_bps, duration_minutes, turnaround_minutes, cancellation_minutes, published)
        SELECT $1, $2, $3, $4, COALESCE(max(version), 0) + 1, $5, $6, $7, $8, $9, $10
        FROM service_rates WHERE service = $1 AND pickup_zone = $2 AND destination_zone = $3 AND vehicle_class = $4
        RETURNING id, version, published
      `, [route.service, route.pickup, route.destination, route.vehicleClass, totalPaisa, input?.advanceBps,
        input?.durationMinutes, input?.turnaroundMinutes, input?.cancellationMinutes, publish]);
      const rate = rows[0];
      await recordAudit(client, staff, 'rate.created', 'service_rate', rate.id,
        { route: this.routeKey(route), version: rate.version, published: rate.published, totalPaisa });
      await client.query('COMMIT');
      return rate;
    } catch (error) {
      await client.query('ROLLBACK');
      throw conflict(error, 'RATE_VERSION_CONFLICT');
    } finally {
      client.release();
    }
  }

  @Post('rates/:id/publication')
  async publishRate(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string) {
    requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    this.staffAuth.requireAdmin(staff);
    if (!uuid.test(id)) throw new NotFoundException();
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{
        service: string; pickup_zone: string; destination_zone: string; vehicle_class: string; published: boolean;
      }>('SELECT service, pickup_zone, destination_zone, vehicle_class, published FROM service_rates WHERE id = $1', [id]);
      const rate = rows[0];
      if (!rate) throw new NotFoundException();
      if (rate.service === 'airport' && !isAirportTransfer(rate.pickup_zone, rate.destination_zone)) {
        throw new BadRequestException('INVALID_AIRPORT_ROUTE');
      }
      if (rate.published) {
        await client.query('COMMIT');
        return { id, published: true };
      }
      // Serialise per route before locking rows so concurrent publications cannot deadlock.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`${rate.service}:${rate.pickup_zone}:${rate.destination_zone}:${rate.vehicle_class}`]);
      const current = await client.query<{ id: string }>(`
        UPDATE service_rates SET published = false
        WHERE service = $2 AND pickup_zone = $3 AND destination_zone = $4 AND vehicle_class = $5 AND published AND id <> $1
        RETURNING id
      `, [id, rate.service, rate.pickup_zone, rate.destination_zone, rate.vehicle_class]);
      await client.query('UPDATE service_rates SET published = true WHERE id = $1', [id]);
      await recordAudit(client, staff, 'rate.published', 'service_rate', id, {
        route: `${rate.service}:${rate.pickup_zone}:${rate.destination_zone}:${rate.vehicle_class}`,
        replaced: current.rows[0]?.id ?? null,
        before: { published: false }, after: { published: true },
      });
      await client.query('COMMIT');
      return { id, published: true };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  @Post('rates/:id/withdrawal')
  async withdrawRate(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string) {
    requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    this.staffAuth.requireAdmin(staff);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query<{
      service: string; pickup_zone: string; destination_zone: string; vehicle_class: string;
    }>('UPDATE service_rates SET published = false WHERE id = $1 AND published ' +
      'RETURNING service, pickup_zone, destination_zone, vehicle_class', [id]);
    if (!rows[0]) {
      const existing = await this.database.pool.query<{ published: boolean }>('SELECT published FROM service_rates WHERE id = $1', [id]);
      if (!existing.rows[0]) throw new NotFoundException();
      return { id, published: existing.rows[0].published };
    }
    const rate = rows[0];
    await recordAudit(this.database.pool, staff, 'rate.withdrawn', 'service_rate', id, {
      route: `${rate.service}:${rate.pickup_zone}:${rate.destination_zone}:${rate.vehicle_class}`,
      before: { published: true }, after: { published: false },
    });
    return { id, published: false };
  }

  private route(input: Input) {
    const { service, pickup, destination, vehicleClass } = input ?? {};
    if (typeof service !== 'string' || !services.includes(service) ||
        typeof pickup !== 'string' || !slug.test(pickup) ||
        typeof destination !== 'string' || !slug.test(destination) ||
        typeof vehicleClass !== 'string' || !vehicleClasses.includes(vehicleClass)) {
      throw new BadRequestException('INVALID_RATE');
    }
    if (service === 'airport' && !isAirportTransfer(pickup, destination)) {
      throw new BadRequestException('INVALID_AIRPORT_ROUTE');
    }
    return { service, pickup, destination, vehicleClass };
  }

  private routeKey(route: { service: string; pickup: string; destination: string; vehicleClass: string }) {
    return `${route.service}:${route.pickup}:${route.destination}:${route.vehicleClass}`;
  }
}
