import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException,
  Get, Header, Headers, HttpCode, HttpException, NotFoundException, Param, Post, Query, Res,
} from '@nestjs/common';
import { ApiQuery } from '@nestjs/swagger';
import { Database } from '../database.js';
import { logger } from '../logger.js';
import { reserveQuote } from '../reservations.js';
import { acceptBookingChange, proposeBookingChange } from '../booking-changes.js';
import { checkRateLimit } from '../rate-limit.js';
import { idempotencyKeyPattern, withIdempotency } from '../idempotency.js';
import { PaymentError, Payments } from '../payments.js';
import { CustomerIdentity } from '../identity/customer-identity.js';
import { requireSameOrigin } from '../identity/same-origin.js';

type Input = Record<string, unknown>;

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const slug = /^[a-z0-9-]{1,48}$/;

const bookingRead = `
  SELECT booking.id, 'BC-' || booking.booking_number AS booking_code,
    CASE WHEN booking.status = 'HELD' AND booking.expires_at <= now()
    THEN 'EXPIRED' ELSE booking.status END AS status,
    booking.expires_at, quote.pickup_at, quote.cancellation_at, rate.service, rate.vehicle_class,
    rate.pickup_zone, rate.destination_zone, quote.snapshot->'pickupLocation' AS pickup_location,
    quote.snapshot->'dropoffLocation' AS dropoff_location, quote.snapshot->>'returnAt' AS return_at,
    quote.snapshot->>'totalPaisa' AS total_paisa,
    round((quote.snapshot->>'totalPaisa')::numeric * (quote.snapshot->>'advanceBps')::numeric / 10000)::bigint::text AS advance_paisa,
    collection.amount_paisa::text AS paid_paisa, collection.recorded_at AS paid_at,
    EXISTS (SELECT 1 FROM payment_collections exception
      WHERE exception.obligation_id = advance.id AND exception.disposition <> 'APPLIED') AS payment_review,
    COALESCE(demo_refund.amount_paisa, real_refund.amount)::text AS refunded_paisa,
    COALESCE(demo_refund.created_at, real_refund.at) AS refunded_at
  FROM bookings booking
  JOIN quotes quote ON quote.id = booking.quote_id
  JOIN service_rates rate ON rate.id = quote.rate_id
  LEFT JOIN payment_obligations advance ON advance.booking_id = booking.id AND advance.purpose = 'ADVANCE'
  LEFT JOIN payment_collections collection ON collection.obligation_id = advance.id AND collection.disposition = 'APPLIED'
  LEFT JOIN demo_refunds demo_refund ON demo_refund.booking_id = booking.id
  LEFT JOIN LATERAL (
    SELECT sum(r.amount_paisa) AS amount, max(r.updated_at) AS at FROM refunds r
    WHERE r.collection_id = collection.id AND r.state = 'COMPLETED'
  ) real_refund ON true
`;

/** A customer's booking lifecycle: hold, read, reschedule, assignment, payment, cancellation. */
@Controller()
export class BookingController {
  constructor(private readonly database: Database, private readonly payments: Payments, private readonly identity: CustomerIdentity) {}

  @Get('bookings')
  @Header('Cache-Control', 'no-store')
  @ApiQuery({ name: 'before', required: false })
  async bookings(@Headers('cookie') cookie: string | undefined, @Query('before') before?: string) {
    const customer = await this.identity.customer(cookie);
    if (before !== undefined && (typeof before !== 'string' || !uuid.test(before))) {
      throw new BadRequestException('INVALID_BOOKING_CURSOR');
    }
    const { rows } = await this.database.pool.query(`
      ${bookingRead}
      WHERE booking.customer_id = $1 AND ($2::uuid IS NULL OR (booking.expires_at, booking.id) < (
        SELECT cursor.expires_at, cursor.id FROM bookings cursor
        WHERE cursor.id = $2 AND cursor.customer_id = $1
      ))
      ORDER BY booking.expires_at DESC, booking.id DESC LIMIT 25
    `, [customer, before ?? null]);
    return rows;
  }

  @Post('bookings')
  async hold(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const customer = await this.identity.customer(cookie);
    if (!(await checkRateLimit(this.database.pool, 'booking', customer, 20, 300))) throw new HttpException('BOOKING_RATE_LIMIT', 429);
    if (typeof input?.quoteId !== 'string' || !uuid.test(input.quoteId)) throw new BadRequestException('INVALID_QUOTE');
    const idempotencyKey = input?.idempotencyKey;
    if (typeof idempotencyKey !== 'string' || !idempotencyKeyPattern.test(idempotencyKey)) {
      throw new BadRequestException('INVALID_IDEMPOTENCY_KEY');
    }
    const quoteId = input.quoteId;
    return withIdempotency(this.database.pool, customer, 'booking', idempotencyKey, input, async () => {
      try { return await reserveQuote(this.database.pool, customer, quoteId); }
      catch (error) {
        if (error instanceof Error && error.message === 'QUOTE_NOT_FOUND') throw new NotFoundException(error.message);
        if (error instanceof Error && ['AVAILABILITY_CHANGED', 'QUOTE_EXPIRED'].includes(error.message)) {
          throw new ConflictException(error.message);
        }
        throw error;
      }
    });
  }

  @Get('bookings/:id')
  @Header('Cache-Control', 'no-store')
  async booking(@Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    const customer = await this.identity.customer(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query(`
      ${bookingRead}
      WHERE booking.id = $1 AND booking.customer_id = $2
    `, [id, customer]);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  @Post('bookings/:id/changes')
  async proposeChange(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    if (typeof input?.quoteId !== 'string' || !uuid.test(input.quoteId)) throw new BadRequestException('INVALID_QUOTE');
    try {
      return await proposeBookingChange(this.database.pool, customerId, id, input.quoteId);
    } catch (error) {
      if (error instanceof Error && error.message === 'BOOKING_NOT_FOUND') throw new NotFoundException(error.message);
      if (error instanceof Error && error.message === 'QUOTE_NOT_FOUND') throw new NotFoundException(error.message);
      if (error instanceof Error && ['QUOTE_EXPIRED', 'ROUTE_MISMATCH', 'CHANGE_PENDING'].includes(error.message)) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  @Post('bookings/:id/changes/:changeId/acceptance')
  async acceptChange(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Param('changeId') changeId: string) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    if (!uuid.test(id) || !uuid.test(changeId)) throw new NotFoundException();
    try {
      await acceptBookingChange(this.database.pool, customerId, id, changeId);
    } catch (error) {
      if (error instanceof Error && error.message === 'CHANGE_NOT_FOUND') throw new NotFoundException(error.message);
      if (error instanceof Error && ['CHANGE_EXPIRED', 'QUOTE_EXPIRED', 'AVAILABILITY_CHANGED'].includes(error.message)) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
    const { rows } = await this.database.pool.query(`${bookingRead} WHERE booking.id = $1 AND booking.customer_id = $2`, [id, customerId]);
    return rows[0];
  }

  @Get('bookings/:id/assignment')
  @Header('Cache-Control', 'no-store')
  async assignment(@Headers('cookie') cookie: string | undefined, @Param('id') id: string) {
    const customer = await this.identity.customer(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query<{
      kind: 'driver' | 'vehicle'; vehicle_class: string | null;
      driver_name: string | null; driver_name_bn: string | null; driver_phone: string | null;
      vehicle_model: string | null; vehicle_plate: string | null; assignment_state: string | null;
    }>(`
      SELECT resource.kind, resource.vehicle_class,
        driver.name AS driver_name, driver.name_bn AS driver_name_bn, driver.phone AS driver_phone,
        vehicle.model AS vehicle_model, vehicle.plate AS vehicle_plate,
        (SELECT assignment.state FROM assignments assignment
          WHERE assignment.booking_id = reservation.booking_id AND assignment.resource_id = resource.id
          ORDER BY assignment.offered_at DESC LIMIT 1) AS assignment_state
      FROM resource_reservations reservation
      JOIN bookings booking ON booking.id = reservation.booking_id
      JOIN resources resource ON resource.kind = reservation.resource_type AND resource.id = reservation.resource_id
      LEFT JOIN driver_profiles driver ON driver.resource_id = resource.id
      LEFT JOIN vehicle_profiles vehicle ON vehicle.resource_id = resource.id
      WHERE reservation.booking_id = $1 AND reservation.active AND booking.customer_id = $2
      ORDER BY resource.kind
    `, [id, customer]);
    if (!rows.length) throw new NotFoundException();
    const driver = rows.find(row => row.kind === 'driver');
    const vehicle = rows.find(row => row.kind === 'vehicle');
    return {
      driver: driver && driver.driver_name
        ? { name: driver.driver_name, name_bn: driver.driver_name_bn, phone: driver.driver_phone, status: driver.assignment_state }
        : null,
      vehicle: vehicle && (vehicle.vehicle_model || vehicle.vehicle_plate)
        ? { model: vehicle.vehicle_model, plate: vehicle.vehicle_plate, vehicle_class: vehicle.vehicle_class }
        : null,
    };
  }

  @Post('bookings/:id/payment-attempts')
  @Header('Cache-Control', 'no-store')
  async openPayment(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    requireSameOrigin(origin);
    const customer = await this.identity.authenticatedCustomer(cookie);
    if (customer.profile_required) throw new ForbiddenException('PROFILE_REQUIRED');
    if (!uuid.test(id)) throw new NotFoundException();
    const method = input?.method;
    if (method !== undefined && (typeof method !== 'string' || !slug.test(method))) {
      throw new BadRequestException('INVALID_PAYMENT_METHOD');
    }
    try {
      const checkout = await this.payments.open(id, customer, input?.email);
      if (method !== undefined && method !== 'hosted') {
        const choice = checkout.methods.find(option => option.id === method);
        if (!choice) throw new PaymentError(409, 'PAYMENT_METHOD_UNAVAILABLE');
        return { checkoutUrl: choice.url };
      }
      return { checkoutUrl: checkout.checkoutUrl, methods: checkout.methods.map(({ id, label, category }) => ({ id, label, category })) };
    }
    catch (error) {
      if (error instanceof PaymentError) throw new HttpException(error.message, error.status);
      throw error;
    }
  }

  @Post('webhooks/sslcommerz')
  @HttpCode(200)
  async paymentNotification(@Body() input: Input) {
    await this.payments.notify('sslcommerz', input?.tran_id, input?.val_id);
    return { received: true };
  }

  @Post('payments/sslcommerz/return')
  @Header('Cache-Control', 'no-store')
  async paymentReturn(@Body() input: Input, @Res() response: { redirect(status: number, url: string): void }) {
    const url = new URL('/payment-return', process.env.PUBLIC_ORIGIN ?? 'http://localhost:3300');
    try {
      const bookingId = await this.payments.notify('sslcommerz', input?.tran_id, input?.val_id);
      if (bookingId) url.searchParams.set('payment', bookingId);
    } catch (error) {
      // A database outage must not strand the customer on the provider's return request.
      logger.warn({ error }, 'payment return could not schedule a reconciliation');
    }
    response.redirect(303, url.href);
  }

  @Post('bookings/:id/cancellations')
  async cancel(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string) {
    requireSameOrigin(origin);
    const customer = await this.identity.customer(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM bookings WHERE id = $1 AND customer_id = $2 FOR UPDATE', [id, customer]);
      const { rows } = await client.query(`
        WITH eligible AS (
          SELECT booking.id FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id
          WHERE booking.id = $1 AND booking.customer_id = $2
            AND ((booking.status = 'HELD' AND booking.expires_at > now())
              OR ($3::boolean AND booking.status = 'CONFIRMED' AND quote.cancellation_at >= now()
                AND EXISTS (SELECT 1 FROM demo_collections WHERE booking_id = booking.id)
                AND NOT EXISTS (SELECT 1 FROM payment_obligations WHERE booking_id = booking.id)))
          FOR UPDATE OF booking
        ), cancelled AS (
          UPDATE bookings SET status = 'CANCELLED' FROM eligible
          WHERE bookings.id = eligible.id RETURNING bookings.id, bookings.status
        ), released AS (
          UPDATE resource_reservations SET active = false FROM cancelled
          WHERE booking_id = cancelled.id AND active
        ), refunded AS (
          INSERT INTO demo_refunds (booking_id, amount_paisa)
          SELECT booking_id, amount_paisa FROM demo_collections JOIN cancelled ON cancelled.id = booking_id
          ON CONFLICT (booking_id) DO NOTHING
        )
        SELECT id, status FROM cancelled
      `, [id, customer, this.identity.demoEnabled() && !this.payments.enabled]);
      await client.query('COMMIT');
      if (rows[0]) return rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    const existing = await this.booking(cookie, id);
    if (existing.status === 'CANCELLED') return existing;
    throw new ConflictException('CANCELLATION_UNAVAILABLE');
  }

  @Post('bookings/:id/demo-payment')
  async demoPayment(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string) {
    this.identity.requireDemo();
    if (this.payments.enabled) throw new NotFoundException();
    requireSameOrigin(origin);
    const customer = await this.identity.customer(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rows } = await this.database.pool.query(`
      WITH held AS (
        SELECT booking.id,
          round((quote.snapshot->>'totalPaisa')::numeric * (quote.snapshot->>'advanceBps')::numeric / 10000)::bigint AS amount
        FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id
        WHERE booking.id = $1 AND booking.customer_id = $2
          AND booking.status = 'HELD' AND booking.expires_at > now()
          AND (SELECT count(*) FROM resource_reservations WHERE booking_id = booking.id AND active) = 2
          AND NOT EXISTS (SELECT 1 FROM payment_obligations WHERE booking_id = booking.id)
        FOR UPDATE OF booking
      ), collection AS (
        INSERT INTO demo_collections (booking_id, amount_paisa)
        SELECT id, amount FROM held ON CONFLICT (booking_id) DO NOTHING RETURNING booking_id
      )
      UPDATE bookings SET status = 'CONFIRMED' FROM collection
      WHERE bookings.id = collection.booking_id RETURNING bookings.id, bookings.status
    `, [id, customer]);
    if (rows[0]) return rows[0];
    const existing = await this.booking(cookie, id);
    if (existing.status === 'CONFIRMED') return existing;
    throw new ConflictException('PAYMENT_UNAVAILABLE');
  }
}
