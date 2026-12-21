import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, HttpCode,
  NotFoundException, Param, Post, Query, Res, UnauthorizedException,
} from '@nestjs/common';
import { Database } from './database.js';
import type { QueryResultRow } from 'pg';
import { Staff } from './staff.js';
import {
  hashPassword, isValidStaffEmail, recordAudit, staffEmail, staffTokenFrom, type StaffIdentity,
} from './staff-auth.js';
import { Payments } from './payments.js';
import { isAirportTransfer } from './trip-locations.js';

type Input = Record<string, unknown>;
type CookieResponse = { cookie(name: string, value: string, options: object): void };
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const slug = /^[a-z0-9-]{1,48}$/;
const services = ['city', 'airport', 'interdistrict', 'return'];
const vehicleClasses = ['sedan', 'suv', 'mpv', 'micro', 'hiace', 'coaster'];
const bookingStatuses = ['HELD', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW'];
const dayMinutes = 24 * 60;
const localDemo = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.PUBLIC_ORIGIN ?? '') &&
  process.env.DEMO_CHECKOUT === 'true';

const opsBookingRead = `
  SELECT booking.id, 'BC-' || booking.booking_number AS booking_code,
    CASE WHEN booking.status = 'HELD' AND booking.expires_at <= now()
    THEN 'EXPIRED' ELSE booking.status END AS status,
    booking.expires_at, customer.id AS customer_id, customer.phone AS customer_phone,
    customer.full_name AS customer_name, quote.pickup_at, quote.cancellation_at,
    rate.service, rate.vehicle_class, rate.pickup_zone, rate.destination_zone,
    quote.snapshot->'pickupLocation' AS pickup_location, quote.snapshot->'dropoffLocation' AS dropoff_location,
    quote.snapshot->>'returnAt' AS return_at, quote.snapshot->>'totalPaisa' AS total_paisa,
    round((quote.snapshot->>'totalPaisa')::numeric * (quote.snapshot->>'advanceBps')::numeric / 10000)::bigint::text AS advance_paisa,
    collection.amount_paisa::text AS paid_paisa, collection.recorded_at AS paid_at,
    EXISTS (SELECT 1 FROM payment_collections exception
      WHERE exception.obligation_id = advance.id AND exception.disposition <> 'APPLIED') AS payment_review,
    refund.amount_paisa::text AS refunded_paisa
  FROM bookings booking
  JOIN customers customer ON customer.id = booking.customer_id
  JOIN quotes quote ON quote.id = booking.quote_id
  JOIN service_rates rate ON rate.id = quote.rate_id
  LEFT JOIN payment_obligations advance ON advance.booking_id = booking.id AND advance.purpose = 'ADVANCE'
  LEFT JOIN payment_collections collection ON collection.obligation_id = advance.id AND collection.disposition = 'APPLIED'
  LEFT JOIN demo_refunds refund ON refund.booking_id = booking.id
`;

const conflict = (error: unknown, code: string): never => {
  if (error instanceof Error && (error as { code?: string }).code === '23505') {
    throw new ConflictException(code);
  }
  throw error as Error;
};

const isIntegerBetween = (value: unknown, minimum: number, maximum: number): boolean =>
  Number.isInteger(value) && (value as number) >= minimum && (value as number) <= maximum;

/** Resolves a cursor id into the ordering key of the list, or null when absent. */
async function cursorKey<T extends QueryResultRow>(pool: Database['pool'], id: string | undefined,
  query: string): Promise<T | null> {
  if (id === undefined) return null;
  if (!uuid.test(id)) throw new BadRequestException('INVALID_CURSOR');
  const { rows } = await pool.query<T>(query, [id]);
  if (!rows[0]) throw new BadRequestException('INVALID_CURSOR');
  return rows[0];
}

@Controller('ops/auth')
export class OpsAuthController {
  constructor(private readonly database: Database, private readonly staffAuth: Staff) {}

  private requireSameOrigin(origin: string | undefined) {
    if (!origin || origin !== process.env.PUBLIC_ORIGIN) throw new ForbiddenException('INVALID_ORIGIN');
  }

  @Post('login')
  @HttpCode(200)
  async login(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input, @Res({ passthrough: true }) response: CookieResponse) {
    this.requireSameOrigin(origin);
    const email = staffEmail(input?.email);
    const password = typeof input?.password === 'string' ? input.password : '';
    const staff = password ? await this.staffAuth.verifyCredentials(email, password) : null;
    if (!staff) {
      // Hold the response briefly so password checks cannot be timed or flooded cheaply.
      await new Promise(resolve => setTimeout(resolve, 400));
      throw new UnauthorizedException('INVALID_CREDENTIALS');
    }
    await this.staffAuth.dropSession(staffTokenFrom(cookie));
    const token = await this.staffAuth.issueSession(staff.id);
    await recordAudit(this.database.pool, staff, 'staff.signed_in', 'staff_user', staff.id);
    response.cookie('bcarz_staff_session', token, {
      httpOnly: true, sameSite: 'strict', secure: origin?.startsWith('https:'), path: '/', maxAge: 43_200_000,
    });
    return { email: staff.email, fullName: staff.fullName, role: staff.role };
  }

  @Get('session')
  async session(@Headers('cookie') cookie: string | undefined) {
    return this.staffAuth.authenticate(cookie);
  }

  @Post('logout')
  async logout(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Res({ passthrough: true }) response: CookieResponse) {
    this.requireSameOrigin(origin);
    await this.staffAuth.dropSession(staffTokenFrom(cookie));
    response.cookie('bcarz_staff_session', '', {
      httpOnly: true, sameSite: 'strict', secure: origin?.startsWith('https:'), path: '/', maxAge: 0,
    });
    return { signedOut: true };
  }
}

@Controller('ops')
export class OpsConsoleController {
  constructor(private readonly database: Database, private readonly staffAuth: Staff, private readonly payments: Payments) {}

  private requireSameOrigin(origin: string | undefined) {
    if (!origin || origin !== process.env.PUBLIC_ORIGIN) throw new ForbiddenException('INVALID_ORIGIN');
  }

  private async staff(cookie: string | undefined): Promise<StaffIdentity> {
    return this.staffAuth.authenticate(cookie);
  }

  @Get('overview')
  async overview(@Headers('cookie') cookie: string | undefined) {
    await this.staff(cookie);
    const { rows } = await this.database.pool.query<Record<string, string>>(`
      SELECT
        (SELECT count(*) FROM bookings WHERE status = 'HELD' AND expires_at > now()) AS held,
        (SELECT count(*) FROM bookings WHERE status = 'HELD' AND expires_at <= now()) AS expired,
        (SELECT count(*) FROM bookings WHERE status = 'CONFIRMED') AS confirmed,
        (SELECT count(*) FROM bookings WHERE status = 'IN_PROGRESS') AS in_progress,
        (SELECT count(*) FROM bookings WHERE status = 'COMPLETED') AS completed,
        (SELECT count(*) FROM bookings WHERE status = 'CANCELLED') AS cancelled,
        (SELECT count(*) FROM bookings active JOIN quotes quote ON quote.id = active.quote_id
          WHERE active.status IN ('HELD', 'CONFIRMED', 'IN_PROGRESS')
            AND quote.pickup_at >= now() AND quote.pickup_at < now() + interval '24 hours') AS pickups_ahead,
        (SELECT count(*) FROM customer_inquiries WHERE status = 'PENDING') AS open_inquiries,
        (SELECT count(*) FROM payment_collections WHERE disposition <> 'APPLIED') AS payment_review,
        (SELECT count(*) FROM resources WHERE enabled) AS fleet_enabled,
        (SELECT count(*) FROM resources WHERE NOT enabled) AS fleet_disabled,
        (SELECT count(*) FROM outbox_events WHERE completed_at IS NULL AND failed_at IS NULL AND due_at <= now()) AS outbox_due,
        (SELECT count(*) FROM outbox_events WHERE failed_at IS NOT NULL) AS outbox_failed
    `);
    return Object.fromEntries(Object.entries(rows[0]).map(([key, value]) => [key, Number(value)]));
  }

  @Get('metrics')
  async metrics(@Headers('cookie') cookie: string | undefined) {
    await this.staff(cookie);
    const daySeries = `WITH days AS (
      SELECT generate_series((now() AT TIME ZONE 'Asia/Dhaka')::date - 13,
        (now() AT TIME ZONE 'Asia/Dhaka')::date, interval '1 day')::date AS day
    )`;
    const moneySources = `(SELECT amount_paisa, recorded_at AS at FROM payment_collections WHERE disposition = 'APPLIED'
      UNION ALL SELECT amount_paisa, created_at FROM demo_collections)`;
    const [series, revenue, totals] = await Promise.all([
      this.database.pool.query<{ day: string; created: string; cancelled: string }>(`
        ${daySeries}
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day, count(b.id) AS created,
          count(b.id) FILTER (WHERE b.status = 'CANCELLED') AS cancelled
        FROM days d LEFT JOIN bookings b ON (b.created_at AT TIME ZONE 'Asia/Dhaka')::date = d.day
        GROUP BY d.day ORDER BY d.day
      `),
      this.database.pool.query<{ day: string; paisa: string }>(`
        ${daySeries}, money AS (${moneySources})
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COALESCE(sum(m.amount_paisa), 0)::text AS paisa
        FROM days d LEFT JOIN money m ON (m.at AT TIME ZONE 'Asia/Dhaka')::date = d.day
        GROUP BY d.day ORDER BY d.day
      `),
      this.database.pool.query<Record<string, string | null>>(`
        SELECT
          (SELECT count(*) FROM bookings WHERE created_at >= now() - interval '7 days') AS created7d,
          (SELECT count(*) FROM bookings WHERE created_at >= now() - interval '14 days'
            AND created_at < now() - interval '7 days') AS "createdPrior7d",
          (SELECT count(*) FROM bookings WHERE created_at >= now() - interval '7 days'
            AND status = 'CANCELLED') AS cancelled7d,
          (SELECT count(*) FROM bookings WHERE created_at >= now() - interval '14 days'
            AND created_at < now() - interval '7 days' AND status = 'CANCELLED') AS "cancelledPrior7d",
          (SELECT COALESCE(sum(amount_paisa), 0)::text FROM ${moneySources} m
            WHERE m.at >= now() - interval '30 days') AS collected30d,
          (SELECT COALESCE(sum(amount_paisa), 0)::text FROM ${moneySources} m
            WHERE m.at >= now() - interval '60 days' AND m.at < now() - interval '30 days') AS "collectedPrior30d",
          (SELECT COALESCE(round(avg((quote.snapshot->>'totalPaisa')::numeric)), 0)::bigint::text
            FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id
            WHERE booking.created_at >= now() - interval '30 days') AS "avgFare30d",
          (SELECT count(*) FROM payment_obligations obligation
            JOIN bookings booking ON booking.id = obligation.booking_id
            WHERE booking.created_at >= now() - interval '30 days') AS obligations30d,
          (SELECT count(*) FROM payment_obligations obligation
            JOIN bookings booking ON booking.id = obligation.booking_id
            JOIN payment_collections collection ON collection.obligation_id = obligation.id
              AND collection.disposition = 'APPLIED'
            WHERE booking.created_at >= now() - interval '30 days') AS "obligationsPaid30d",
          (SELECT COALESCE(sum(EXTRACT(EPOCH FROM (LEAST(upper(reservation.occupied_window), now())
            - GREATEST(lower(reservation.occupied_window), now() - interval '7 days'))) / 3600), 0)
            FROM resource_reservations reservation
            JOIN bookings booking ON booking.id = reservation.booking_id
            WHERE reservation.active AND reservation.resource_type = 'vehicle'
              AND reservation.occupied_window && tstzrange(now() - interval '7 days', now(), '[)')
              AND booking.status <> 'CANCELLED') AS "vehicleHours7d",
          (SELECT count(*) FROM resources WHERE enabled AND kind = 'vehicle') AS "vehiclesEnabled",
          (SELECT count(*) FROM resources WHERE kind = 'vehicle') AS "vehiclesTotal",
          (SELECT count(*) FROM bookings WHERE status = 'HELD' AND expires_at > now()
            AND expires_at <= now() + interval '1 hour') AS "expiringHolds",
          (SELECT count(*) FROM bookings WHERE status = 'HELD' AND expires_at > now()) AS "activeHolds",
          (SELECT count(*) FROM bookings live JOIN quotes quote ON quote.id = live.quote_id
            WHERE live.status IN ('HELD', 'CONFIRMED', 'IN_PROGRESS')
              AND quote.pickup_at >= now() AND quote.pickup_at < now() + interval '24 hours') AS "pickupsNext24h"
      `),
    ]);
    const t = totals.rows[0];
    const vehiclesEnabled = Number(t.vehiclesEnabled);
    const obligations30d = Number(t.obligations30d);
    const obligationsPaid30d = Number(t.obligationsPaid30d);
    return {
      series: series.rows.map(row => ({ day: row.day, created: Number(row.created), cancelled: Number(row.cancelled) })),
      revenue: revenue.rows.map(row => ({ day: row.day, paisa: row.paisa })),
      totals: {
        created7d: Number(t.created7d), createdPrior7d: Number(t.createdPrior7d),
        cancelled7d: Number(t.cancelled7d), cancelledPrior7d: Number(t.cancelledPrior7d),
        collected30d: t.collected30d ?? '0', collectedPrior30d: t.collectedPrior30d ?? '0',
        avgFare30d: t.avgFare30d ?? '0',
        checkoutCompletionPct: obligations30d > 0 ? Math.round(obligationsPaid30d / obligations30d * 100) : null,
        utilizationPct: vehiclesEnabled > 0
          ? Math.min(100, Math.round(Number(t.vehicleHours7d ?? 0) / (vehiclesEnabled * 24 * 7) * 100)) : 0,
        vehiclesEnabled, vehiclesTotal: Number(t.vehiclesTotal),
        expiringHolds: Number(t.expiringHolds), activeHolds: Number(t.activeHolds),
        pickupsNext24h: Number(t.pickupsNext24h),
      },
    };
  }

  @Get('bookings')
  async bookings(@Headers('cookie') cookie: string | undefined,
    @Query('status') status?: string, @Query('q') q?: string, @Query('before') before?: string) {
    await this.staff(cookie);
    if (status !== undefined && !bookingStatuses.includes(status)) throw new BadRequestException('INVALID_STATUS_FILTER');
    const search = q && q.length >= 2 && q.length <= 40 ? q.trim() : null;
    const cursor = await cursorKey<{ pickup_at: Date }>(this.database.pool, before,
      'SELECT quote.pickup_at FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id WHERE booking.id = $1');
    const { rows } = await this.database.pool.query(`
      ${opsBookingRead}
      WHERE ($1::text IS NULL OR ($1 = 'EXPIRED' AND booking.status = 'HELD' AND booking.expires_at <= now())
          OR ($1 <> 'EXPIRED' AND booking.status = $1))
        AND ($2::text IS NULL OR 'BC-' || booking.booking_number::text = $2
          OR booking.booking_number::text = $2 OR customer.phone ILIKE '%' || $2 || '%')
        AND ($3::timestamptz IS NULL OR (quote.pickup_at, booking.id) < ($3::timestamptz, $4::uuid))
      ORDER BY quote.pickup_at DESC, booking.id DESC LIMIT 25
    `, [status ?? null, search, cursor?.pickup_at ?? null, before ?? null]);
    return rows;
  }

  @Get('bookings/:id')
  async booking(@Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const [booking, reservations, obligations, collections, demo] = await Promise.all([
      this.database.pool.query(`${opsBookingRead} WHERE booking.id = $1`, [id]),
      this.database.pool.query(`
        SELECT reservation.resource_type, reservation.resource_id, reservation.occupied_window,
          resource.vehicle_class, resource.enabled
        FROM resource_reservations reservation
        LEFT JOIN resources resource ON resource.kind = reservation.resource_type AND resource.id = reservation.resource_id
        WHERE reservation.booking_id = $1 AND reservation.active
        ORDER BY reservation.resource_type, reservation.resource_id
      `, [id]),
      this.database.pool.query(`
        SELECT obligation.id, obligation.purpose, obligation.amount_paisa::text AS amount_paisa, obligation.currency,
          attempt.id AS attempt_id, attempt.provider, attempt.transaction_ref AS "transactionRef", attempt.checkout_url,
          attempt.created_at AS attempt_created_at, attempt.next_check_at AS "nextCheckAt",
          attempt.last_notification_at AS "lastNotificationAt", attempt.reconcile_until AS "reconcileUntil"
        FROM payment_obligations obligation
        LEFT JOIN payment_attempts attempt ON attempt.obligation_id = obligation.id
        WHERE obligation.booking_id = $1
      `, [id]),
      this.database.pool.query(`
        SELECT collection.disposition, collection.provider, collection.amount_paisa::text AS amount_paisa,
          collection.currency, collection.validation_id, collection.bank_transaction_id,
          collection.recorded_at AS "recordedAt"
        FROM payment_collections collection JOIN payment_obligations obligation ON obligation.id = collection.obligation_id
        WHERE obligation.booking_id = $1 ORDER BY collection.recorded_at DESC
      `, [id]),
      this.database.pool.query(`
        SELECT demo.amount_paisa::text AS amount_paisa, demo.created_at AS "createdAt",
          refund.amount_paisa::text AS refunded_paisa, refund.created_at AS "refundedAt"
        FROM demo_collections demo LEFT JOIN demo_refunds refund ON refund.booking_id = demo.booking_id
        WHERE demo.booking_id = $1
      `, [id]),
    ]);
    if (!booking.rows[0]) throw new NotFoundException();
    return {
      ...booking.rows[0], reservations: reservations.rows, obligations: obligations.rows,
      collections: collections.rows, demoPayment: demo.rows[0] ?? null,
    };
  }

  @Post('bookings/:id/cancellation')
  async cancel(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string) {
    this.requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM bookings WHERE id = $1 FOR UPDATE', [id]);
      const { rows } = await client.query<{ id: string; prior_status: string }>(`
        WITH eligible AS (
          SELECT booking.id, booking.status FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id
          WHERE booking.id = $1
            AND (booking.status = 'HELD'
              OR ($2::boolean AND booking.status = 'CONFIRMED' AND quote.cancellation_at >= now()
                AND EXISTS (SELECT 1 FROM demo_collections WHERE booking_id = booking.id)
                AND NOT EXISTS (SELECT 1 FROM payment_obligations WHERE booking_id = booking.id)))
          FOR UPDATE OF booking
        ), cancelled AS (
          UPDATE bookings SET status = 'CANCELLED' FROM eligible
          WHERE bookings.id = eligible.id RETURNING bookings.id
        ), released AS (
          UPDATE resource_reservations SET active = false FROM cancelled
          WHERE booking_id = cancelled.id AND active
        ), refunded AS (
          INSERT INTO demo_refunds (booking_id, amount_paisa)
          SELECT booking_id, amount_paisa FROM demo_collections JOIN cancelled ON cancelled.id = booking_id
          ON CONFLICT (booking_id) DO NOTHING
        )
        SELECT cancelled.id, eligible.status AS prior_status FROM cancelled JOIN eligible ON eligible.id = cancelled.id
      `, [id, localDemo && !this.payments.enabled]);
      const cancelled = rows[0];
      if (cancelled) {
        await recordAudit(client, staff, 'booking.cancelled', 'booking', cancelled.id, { priorStatus: cancelled.prior_status });
      }
      await client.query('COMMIT');
      if (cancelled) return { id: cancelled.id, status: 'CANCELLED' };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    const existing = await this.database.pool.query(`${opsBookingRead} WHERE booking.id = $1`, [id]);
    if (existing.rows[0]?.status === 'CANCELLED') return { id, status: 'CANCELLED' };
    throw new ConflictException('CANCELLATION_UNAVAILABLE');
  }

  @Get('inquiries')
  async inquiries(@Headers('cookie') cookie: string | undefined,
    @Query('status') status?: string, @Query('before') before?: string) {
    await this.staff(cookie);
    if (status !== undefined && !['PENDING', 'CLOSED'].includes(status)) throw new BadRequestException('INVALID_STATUS_FILTER');
    const cursor = await cursorKey<{ created_at: Date }>(this.database.pool, before,
      'SELECT created_at FROM customer_inquiries WHERE id = $1');
    const { rows } = await this.database.pool.query(`
      SELECT inquiry.id, inquiry.kind, inquiry.subject, inquiry.organization, inquiry.message, inquiry.status,
        inquiry.created_at AS "createdAt", customer.phone AS customer_phone, customer.full_name AS customer_name
      FROM customer_inquiries inquiry JOIN customers customer ON customer.id = inquiry.customer_id
      WHERE ($1::text IS NULL OR inquiry.status = $1)
        AND ($2::timestamptz IS NULL OR (inquiry.created_at, inquiry.id) < ($2::timestamptz, $3::uuid))
      ORDER BY inquiry.created_at DESC, inquiry.id DESC LIMIT 25
    `, [status ?? null, cursor?.created_at ?? null, before ?? null]);
    return rows;
  }

  @Post('inquiries/:id/closure')
  async closeInquiry(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string) {
    this.requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query<{ id: string }>(
      "UPDATE customer_inquiries SET status = 'CLOSED' WHERE id = $1 AND status <> 'CLOSED' RETURNING id", [id]);
    if (!rows[0]) {
      const existing = await this.database.pool.query<{ status: string }>('SELECT status FROM customer_inquiries WHERE id = $1', [id]);
      if (!existing.rows[0]) throw new NotFoundException();
      return { id, status: existing.rows[0].status };
    }
    await recordAudit(this.database.pool, staff, 'inquiry.closed', 'customer_inquiry', id);
    return { id, status: 'CLOSED' };
  }

  @Get('fleet')
  async fleet(@Headers('cookie') cookie: string | undefined) {
    await this.staff(cookie);
    const { rows } = await this.database.pool.query(`
      SELECT resource.id, resource.kind, resource.branch, resource.vehicle_class AS "vehicleClass",
        resource.eligible_until AS "eligibleUntil", resource.enabled,
        count(reservation.id) FILTER (WHERE reservation.occupied_window @> now()) AS "busyNow",
        count(reservation.id) FILTER (WHERE lower(reservation.occupied_window) > now()) AS "upcoming"
      FROM resources resource
      LEFT JOIN resource_reservations reservation ON reservation.resource_type = resource.kind
        AND reservation.resource_id = resource.id AND reservation.active
      GROUP BY resource.id
      ORDER BY resource.enabled DESC, resource.kind, resource.vehicle_class NULLS LAST, resource.id
    `);
    return rows;
  }

  @Post('fleet')
  async addFleet(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    this.requireSameOrigin(origin);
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
    this.requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const enabled = input?.enabled;
    const eligibleUntil = input?.eligibleUntil === undefined ? undefined : this.eligibleUntil(input.eligibleUntil);
    if (enabled !== undefined && typeof enabled !== 'boolean') throw new BadRequestException('INVALID_FLEET_INPUT');
    if (enabled === undefined && eligibleUntil === undefined) throw new BadRequestException('INVALID_FLEET_INPUT');
    const { rows } = await this.database.pool.query(`
      UPDATE resources SET enabled = COALESCE($2, enabled), eligible_until = COALESCE($3::timestamptz, eligible_until)
      WHERE id = $1 RETURNING id, kind, branch, vehicle_class, eligible_until, enabled
    `, [id, typeof enabled === 'boolean' ? enabled : null, eligibleUntil ?? null]);
    if (!rows[0]) throw new NotFoundException();
    await recordAudit(this.database.pool, staff, 'fleet.updated', 'resource', id,
      { enabled: rows[0].enabled, eligibleUntil: rows[0].eligible_until });
    return rows[0];
  }

  private eligibleUntil(input: unknown): string {
    if (input === 'infinity') return input;
    if (typeof input === 'string' && /^\d{4}-\d\d-\d\d$/.test(input)) return input + 'T00:00:00Z';
    throw new BadRequestException('INVALID_FLEET_INPUT');
  }

  @Get('rates')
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
    this.requireSameOrigin(origin);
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
    this.requireSameOrigin(origin);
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
    this.requireSameOrigin(origin);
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

  @Get('payments')
  async paymentOverview(@Headers('cookie') cookie: string | undefined) {
    await this.staff(cookie);
    const [review, applied, attempts] = await Promise.all([
      this.database.pool.query(`
        SELECT collection.id, collection.disposition, collection.provider, collection.amount_paisa::text AS "amountPaisa",
          collection.currency, collection.recorded_at AS "recordedAt", obligation.purpose,
          attempt.transaction_ref AS "transactionRef", booking.id AS booking_id,
          'BC-' || booking.booking_number AS booking_code, booking.status AS booking_status
        FROM payment_collections collection
        JOIN payment_obligations obligation ON obligation.id = collection.obligation_id
        JOIN payment_attempts attempt ON attempt.id = collection.attempt_id
        JOIN bookings booking ON booking.id = obligation.booking_id
        WHERE collection.disposition <> 'APPLIED'
        ORDER BY collection.recorded_at DESC LIMIT 25
      `),
      this.database.pool.query(`
        SELECT collection.disposition, collection.provider, collection.amount_paisa::text AS "amountPaisa",
          collection.currency, collection.recorded_at AS "recordedAt", obligation.purpose,
          booking.id AS booking_id, 'BC-' || booking.booking_number AS booking_code
        FROM payment_collections collection
        JOIN payment_obligations obligation ON obligation.id = collection.obligation_id
        JOIN bookings booking ON booking.id = obligation.booking_id
        WHERE collection.disposition = 'APPLIED'
        ORDER BY collection.recorded_at DESC LIMIT 25
      `),
      this.database.pool.query(`
        SELECT attempt.id, attempt.provider, attempt.transaction_ref AS "transactionRef", attempt.checkout_url,
          attempt.created_at AS "createdAt", attempt.next_check_at AS "nextCheckAt",
          attempt.last_notification_at AS "lastNotificationAt", attempt.reconcile_until AS "reconcileUntil",
          attempt.open_after AS "openAfter", booking.id AS booking_id,
          'BC-' || booking.booking_number AS booking_code, booking.status AS booking_status
        FROM payment_attempts attempt
        JOIN payment_obligations obligation ON obligation.id = attempt.obligation_id
        JOIN bookings booking ON booking.id = obligation.booking_id
        ORDER BY attempt.created_at DESC LIMIT 25
      `),
    ]);
    return { review: review.rows, applied: applied.rows, attempts: attempts.rows };
  }

  @Get('customers')
  async customers(@Headers('cookie') cookie: string | undefined, @Query('q') q?: string) {
    await this.staff(cookie);
    const search = q && q.length >= 2 && q.length <= 40 ? q.trim() : null;
    const { rows } = await this.database.pool.query(`
      SELECT customer.id, customer.phone, customer.full_name AS "fullName", customer.email,
        customer.verified_by AS "verifiedBy",
        count(DISTINCT booking.id) AS "bookings",
        max(quote.pickup_at) AS "lastPickup"
      FROM customers customer
      LEFT JOIN bookings booking ON booking.customer_id = customer.id
      LEFT JOIN quotes quote ON quote.id = booking.quote_id
      WHERE ($1::text IS NULL OR customer.phone ILIKE '%' || $1 || '%'
        OR customer.full_name ILIKE '%' || $1 || '%')
      GROUP BY customer.id
      ORDER BY max(quote.pickup_at) DESC NULLS LAST, customer.id
      LIMIT 50
    `, [search]);
    return rows;
  }

  @Get('customers/:id')
  async customer(@Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    await this.staff(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const [profiles, addresses, bookings] = await Promise.all([
      this.database.pool.query(`
        SELECT customer.id, customer.phone, customer.full_name AS "fullName", customer.email,
          customer.verified_by AS "verifiedBy", customer.profile_required AS "profileRequired"
        FROM customers customer WHERE customer.id = $1
      `, [id]),
      this.database.pool.query(`
        SELECT id, label, address, pin, created_at AS "createdAt"
        FROM saved_addresses WHERE customer_id = $1 ORDER BY created_at, id
      `, [id]),
      this.database.pool.query(`${opsBookingRead} WHERE booking.customer_id = $1
        ORDER BY quote.pickup_at DESC, booking.id DESC LIMIT 25`, [id]),
    ]);
    if (!profiles.rows[0]) throw new NotFoundException();
    return { ...profiles.rows[0], addresses: addresses.rows, bookings: bookings.rows };
  }

  @Get('outbox')
  async outbox(@Headers('cookie') cookie: string | undefined, @Query('state') state?: string) {
    await this.staff(cookie);
    if (state !== undefined && !['pending', 'failed', 'completed'].includes(state)) throw new BadRequestException('INVALID_STATE_FILTER');
    const { rows } = await this.database.pool.query(`
      SELECT event.id, event.event_key AS "eventKey", event.event_type AS "eventType", event.payload,
        event.due_at AS "dueAt", event.lease_until AS "leaseUntil", event.attempts,
        event.completed_at AS "completedAt", event.failed_at AS "failedAt"
      FROM outbox_events event
      WHERE ($1::text IS NULL OR ($1 = 'pending' AND event.completed_at IS NULL AND event.failed_at IS NULL)
        OR ($1 = 'failed' AND event.failed_at IS NOT NULL) OR ($1 = 'completed' AND event.completed_at IS NOT NULL))
      ORDER BY event.due_at DESC, event.id DESC LIMIT 50
    `, [state ?? null]);
    return rows;
  }

  @Get('audit')
  async audit(@Headers('cookie') cookie: string | undefined, @Query('entity') entity?: string) {
    await this.staff(cookie);
    if (entity !== undefined && !slug.test(entity)) throw new BadRequestException('INVALID_ENTITY_FILTER');
    const { rows } = await this.database.pool.query(`
      SELECT event.id, event.actor_email AS "actorEmail", event.action, event.entity,
        event.entity_id AS "entityId", event.detail, event.created_at AS "createdAt"
      FROM audit_events event
      WHERE ($1::text IS NULL OR event.entity = $1)
      ORDER BY event.created_at DESC, event.id DESC LIMIT 50
    `, [entity ?? null]);
    return rows;
  }

  @Get('staff')
  async staffList(@Headers('cookie') cookie: string | undefined) {
    const staff = await this.staff(cookie);
    this.staffAuth.requireAdmin(staff);
    const { rows } = await this.database.pool.query(`
      SELECT staff.id, staff.email, staff.full_name AS "fullName", staff.role, staff.enabled,
        staff.created_at AS "createdAt",
        (SELECT count(*) FROM staff_sessions session
          WHERE session.staff_id = staff.id AND session.expires_at > now()) AS "activeSessions"
      FROM staff_users staff ORDER BY staff.created_at, staff.id
    `);
    return rows;
  }

  @Post('staff')
  async addStaff(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    this.requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    this.staffAuth.requireAdmin(staff);
    const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
    const fullName = typeof input?.fullName === 'string' ? input.fullName.trim() : '';
    const password = input?.password;
    const role = input?.role;
    if (!isValidStaffEmail(email) || fullName.length < 2 || fullName.length > 100 ||
        !/\p{L}/u.test(fullName) || /[\x00-\x1f\x7f]/.test(fullName) ||
        typeof password !== 'string' || password.length < 10 || password.length > 200 ||
        (role !== 'ADMIN' && role !== 'STAFF')) {
      throw new BadRequestException('INVALID_STAFF_INPUT');
    }
    const hash = await hashPassword(password);
    try {
      const { rows } = await this.database.pool.query<{ id: string; email: string; role: string }>(`
        INSERT INTO staff_users (email, full_name, password_hash, role)
        VALUES ($1, $2, $3, $4) RETURNING id, email, role
      `, [email, fullName, hash, role]);
      await recordAudit(this.database.pool, staff, 'staff.created', 'staff_user', rows[0].id, { email, role });
      return rows[0];
    } catch (error) {
      throw conflict(error, 'STAFF_EMAIL_EXISTS');
    }
  }

  @Post('staff/:id/state')
  async staffState(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    this.requireSameOrigin(origin);
    const staff = await this.staff(cookie);
    this.staffAuth.requireAdmin(staff);
    if (!uuid.test(id)) throw new NotFoundException();
    const enabled = input?.enabled;
    if (typeof enabled !== 'boolean') throw new BadRequestException('INVALID_STAFF_INPUT');
    if (!enabled && id === staff.id) throw new ConflictException('STAFF_SELF_DISABLE');
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{ id: string; email: string; enabled: boolean }>(
        'UPDATE staff_users SET enabled = $2 WHERE id = $1 RETURNING id, email, enabled', [id, enabled]);
      if (!rows[0]) throw new NotFoundException();
      if (!enabled) await client.query('DELETE FROM staff_sessions WHERE staff_id = $1', [id]);
      await recordAudit(client, staff, 'staff.updated', 'staff_user', id, { enabled });
      await client.query('COMMIT');
      return rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
