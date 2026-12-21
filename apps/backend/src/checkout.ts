import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException,
  Get, Header, Headers, HttpCode, HttpException, NotFoundException, Param, Post, Query, Res,
} from '@nestjs/common';
import { Database } from './database.js';
import { retiredBookingVehicleClass, splitFare } from './domain.js';
import { reserveQuote } from './reservations.js';
import { acceptBookingChange, proposeBookingChange } from './booking-changes.js';
import { checkRateLimit } from './rate-limit.js';
import { idempotencyKeyPattern, withIdempotency } from './idempotency.js';
import { reverseGeocode } from './reverse-geocoding.js';
import { airportDetails, airportDirectory, bookingZones, cityRegion, cityRegions, districtRegions, isAirportTransfer, mapZones, tripLocation } from './trip-locations.js';
import { districtIds, districts } from './district-locations.js';
import { PaymentError, Payments } from './payments.js';
import { CustomerIdentity } from './identity/customer-identity.js';
import { requireSameOrigin } from './identity/same-origin.js';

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

@Controller()
export class CheckoutController {
  constructor(private readonly database: Database, private readonly payments: Payments, private readonly identity: CustomerIdentity) {}

  @Get('bookings')
  @Header('Cache-Control', 'no-store')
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

  @Post('customer-inquiries')
  @Header('Cache-Control', 'no-store')
  async inquiry(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    if (!(await checkRateLimit(this.database.pool, 'inquiry', customerId, 10, 300))) throw new HttpException('INQUIRY_RATE_LIMIT', 429);
    const kind = input?.kind;
    const subject = typeof input?.subject === 'string' ? input.subject.trim() : '';
    const organization = typeof input?.organization === 'string' ? input.organization.trim() : '';
    const message = typeof input?.message === 'string' ? input.message.trim() : '';
    const key = input?.requestKey;
    if ((kind !== 'support' && kind !== 'business') || typeof key !== 'string' || !uuid.test(key) ||
        subject.length < 2 || subject.length > 120 || message.length < 10 || message.length > 2000 ||
        (kind === 'business' && (organization.length < 2 || organization.length > 120))) {
      throw new BadRequestException('INVALID_INQUIRY');
    }
    const parameters = [customerId, key, kind, subject, kind === 'business' ? organization : null, message];
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId]);
      const existing = await client.query<{ id: string; matches: boolean }>(`
        SELECT id, kind = $3 AND subject = $4 AND organization IS NOT DISTINCT FROM $5::text AND message = $6 AS matches
        FROM customer_inquiries WHERE customer_id = $1 AND request_key = $2
      `, parameters);
      if (existing.rows[0]) {
        if (!existing.rows[0].matches) throw new ConflictException('INQUIRY_REQUEST_CONFLICT');
        await client.query('COMMIT');
        return { id: existing.rows[0].id };
      }
      const recent = await client.query(`
        SELECT 1 FROM customer_inquiries WHERE customer_id = $1 AND created_at >= now() - interval '1 hour'
        OFFSET 4 LIMIT 1
      `, [customerId]);
      if (recent.rowCount) throw new HttpException('INQUIRY_RATE_LIMIT', 429);
      const { rows } = await client.query<{ id: string }>(`
        INSERT INTO customer_inquiries (customer_id, request_key, kind, subject, organization, message)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING id
      `, parameters);
      await client.query('COMMIT');
      return { id: rows[0].id };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  @Get('saved-addresses')
  @Header('Cache-Control', 'no-store')
  async savedAddresses(@Headers('cookie') cookie: string | undefined) {
    const customerId = await this.identity.customer(cookie);
    const { rows } = await this.database.pool.query(
      'SELECT id, label, address, pin FROM saved_addresses WHERE customer_id = $1 ORDER BY created_at, id', [customerId],
    );
    return rows;
  }

  @Post('saved-addresses')
  @Header('Cache-Control', 'no-store')
  async saveAddress(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    const label = typeof input?.label === 'string' ? input.label.trim() : '';
    const location = tripLocation(input, 'bangladesh');
    if (label.length < 2 || label.length > 60 || /[\u0000-\u001f\u007f]/.test(label) ||
        !location || location.address.length > 120) throw new BadRequestException('INVALID_SAVED_ADDRESS');

    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId]);
      const existing = await client.query(
        'SELECT id, label, address, pin FROM saved_addresses WHERE customer_id = $1 AND label = $2',
        [customerId, label],
      );
      if (existing.rows[0]) throw new ConflictException('SAVED_ADDRESS_LABEL_EXISTS');
      const limit = await client.query('SELECT 1 FROM saved_addresses WHERE customer_id = $1 OFFSET 19 LIMIT 1', [customerId]);
      if (limit.rowCount) throw new ConflictException('SAVED_ADDRESS_LIMIT');
      const { rows } = await client.query(`
        INSERT INTO saved_addresses (customer_id, label, address, pin) VALUES ($1, $2, $3, $4::jsonb)
        RETURNING id, label, address, pin
      `, [customerId, label, location.address, location.pin ? JSON.stringify(location.pin) : null]);
      await client.query('COMMIT');
      return rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  @Delete('saved-addresses/:id')
  @Header('Cache-Control', 'no-store')
  async deleteAddress(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rowCount } = await this.database.pool.query('DELETE FROM saved_addresses WHERE id = $1 AND customer_id = $2', [id, customerId]);
    if (!rowCount) throw new NotFoundException();
    return { deleted: true };
  }


  @Get('booking-catalog')
  @Header('Cache-Control', 'public, max-age=60')
  async catalog() {
    const { rows } = await this.database.pool.query<{
      service: string; pickup: string; destination: string; vehicleClasses: string[]; minimumReturnMinutes: Record<string, number>;
    }>(`
      SELECT service, pickup_zone AS pickup, destination_zone AS destination,
        array_agg(vehicle_class ORDER BY total_paisa, vehicle_class) AS "vehicleClasses",
        jsonb_object_agg(vehicle_class, duration_minutes) AS "minimumReturnMinutes"
      FROM service_rates
      WHERE published AND vehicle_class <> $3 AND (
        (pickup_zone = ANY($1::text[]) AND destination_zone = ANY($1::text[]))
        OR (service IN ('airport', 'interdistrict', 'return')
          AND pickup_zone = ANY($2::text[]) AND destination_zone = ANY($2::text[]))
      )
      GROUP BY service, pickup_zone, destination_zone
      ORDER BY service, pickup_zone, destination_zone
    `, [Object.keys(bookingZones), [...Object.keys(bookingZones), ...districtIds], retiredBookingVehicleClass]);
    return rows.filter(route => route.service !== 'airport' || isAirportTransfer(route.pickup, route.destination))
      .map(route => ({ ...route, pickupAirport: airportDetails(route.pickup), destinationAirport: airportDetails(route.destination) }));
  }

  @Post('map/address')
  @Header('Cache-Control', 'no-store')
  async mapAddress(@Headers('origin') origin: string | undefined, @Body() input: Input) {
    requireSameOrigin(origin);
    const { lat, lng, zone, locale } = input ?? {};
    if (typeof zone !== 'string' || (locale !== 'en' && locale !== 'bn') ||
        typeof lat !== 'number' || typeof lng !== 'number' ||
        !tripLocation({ address: 'Map point', pin: { lat, lng } }, zone)) {
      throw new BadRequestException('INVALID_MAP_POINT');
    }
    return reverseGeocode({ lat, lng }, locale);
  }

  @Get('city-regions')
  @Header('Cache-Control', 'public, max-age=300')
  cityRegions() {
    return cityRegions;
  }

  @Get('districts')
  @Header('Cache-Control', 'public, max-age=3600')
  districts() {
    return districts;
  }

  @Get('airports')
  @Header('Cache-Control', 'public, max-age=3600')
  airports() {
    return airportDirectory;
  }

  @Get('districts/:district/regions')
  @Header('Cache-Control', 'public, max-age=3600')
  districtRegions(@Param('district') district: string) {
    const regions = districtRegions(district);
    if (!regions) throw new NotFoundException('UNKNOWN_DISTRICT');
    return regions;
  }

  @Get('booking-zones')
  @Header('Cache-Control', 'public, max-age=300')
  zones() {
    return mapZones;
  }

  @Post('quotes')
  async quote(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    if (!(await checkRateLimit(this.database.pool, 'quote', customerId, 30, 300))) throw new HttpException('QUOTE_RATE_LIMIT', 429);
    const idempotencyKey = input?.idempotencyKey;
    if (typeof idempotencyKey !== 'string' || !idempotencyKeyPattern.test(idempotencyKey)) {
      throw new BadRequestException('INVALID_IDEMPOTENCY_KEY');
    }
    const { service, pickup, destination, vehicleClass, at, returnAt, pickupLocation, dropoffLocation, pickupRegion, dropoffRegion } = input ?? {};
    if (![service, pickup, destination, vehicleClass].every(value => typeof value === 'string' && slug.test(value)) ||
        typeof at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(at) ||
        !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== at || Date.parse(at) <= Date.now()) {
      throw new BadRequestException('INVALID_QUOTE');
    }
    if (vehicleClass === retiredBookingVehicleClass) throw new NotFoundException('RATE_UNAVAILABLE');
    if (service === 'return') {
      if (typeof returnAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(returnAt) ||
          !Number.isFinite(Date.parse(returnAt)) || new Date(returnAt).toISOString() !== returnAt ||
          Date.parse(returnAt) - Date.parse(at) > 24 * 60 * 60 * 1000 || Date.parse(returnAt) <= Date.parse(at)) {
        throw new BadRequestException('INVALID_RETURN_TIME');
      }
    } else if (returnAt !== undefined) {
      throw new BadRequestException('INVALID_RETURN_TIME');
    }
    if (service === 'airport' && !isAirportTransfer(String(pickup), String(destination))) {
      throw new BadRequestException('INVALID_AIRPORT_ROUTE');
    }
    const fromRegion = service === 'city' ? cityRegion(pickupRegion) : undefined;
    const toRegion = service === 'city' ? cityRegion(dropoffRegion) : undefined;
    if (service === 'city' && (!fromRegion || !toRegion || fromRegion.zone !== pickup || toRegion.zone !== destination)) {
      throw new BadRequestException('INVALID_CITY_REGION');
    }
    const pickupDistrict = districts.find(district => district.id === (pickup === 'savar' ? 'dhaka' : pickup));
    const dropoffDistrict = districts.find(district => district.id === (destination === 'savar' ? 'dhaka' : destination));
    const usesDistrictRegions = (service === 'interdistrict' || service === 'airport' || service === 'return') &&
      (pickupRegion !== undefined || dropoffRegion !== undefined);
    const pickupArea = usesDistrictRegions && pickupDistrict
      ? districtRegions(pickupDistrict.id)?.find(region => region.id === pickupRegion) : undefined;
    const dropoffArea = usesDistrictRegions && dropoffDistrict
      ? districtRegions(dropoffDistrict.id)?.find(region => region.id === dropoffRegion) : undefined;
    if (usesDistrictRegions && ((pickupDistrict && !pickupArea) || (dropoffDistrict && !dropoffArea) ||
        (!pickupDistrict && pickupRegion !== undefined) || (!dropoffDistrict && dropoffRegion !== undefined) ||
        (pickup === 'savar' && cityRegion(pickupRegion)?.zone !== 'savar') ||
        (destination === 'savar' && cityRegion(dropoffRegion)?.zone !== 'savar'))) {
      throw new BadRequestException('INVALID_DISTRICT_REGION');
    }
    const pickupStop = tripLocation(pickupLocation, fromRegion?.mapZone ??
      (pickupArea && pickup !== 'savar' ? pickupDistrict?.mapZone : undefined) ?? String(pickup));
    const dropoffStop = tripLocation(dropoffLocation, toRegion?.mapZone ??
      (dropoffArea && destination !== 'savar' ? dropoffDistrict?.mapZone : undefined) ?? String(destination));
    if (!pickupStop || !dropoffStop) throw new BadRequestException('INVALID_TRIP_LOCATION');

    const selectedPickupRegion = fromRegion ?? pickupArea;
    const selectedDropoffRegion = toRegion ?? dropoffArea;
    return withIdempotency(this.database.pool, customerId, 'quote', idempotencyKey, input, async () => {
      const { rows } = await this.database.pool.query<{
        id: string; expires_at: Date; cancellation_at: Date;
        snapshot: { totalPaisa: string; advanceBps: number; rateVersion: number };
      }>(`
        INSERT INTO quotes (customer_id, rate_id, occupied_window, pickup_at, expires_at, cancellation_at, snapshot)
        SELECT $1, id, tstzrange($6::timestamptz,
          COALESCE($9::timestamptz, $6::timestamptz) + make_interval(mins => duration_minutes + turnaround_minutes), '[)'),
          $6, LEAST(now() + interval '15 minutes', $6::timestamptz),
          $6::timestamptz - make_interval(mins => cancellation_minutes),
          jsonb_build_object('totalPaisa', total_paisa::text, 'advanceBps', advance_bps, 'rateVersion', version,
            'pickupLocation', $7::jsonb, 'dropoffLocation', $8::jsonb, 'returnAt', $9::timestamptz)
        FROM service_rates WHERE published AND service = $2 AND pickup_zone = $3
          AND destination_zone = $4 AND vehicle_class = $5
          AND ($9::timestamptz IS NULL OR $9::timestamptz >= $6::timestamptz + make_interval(mins => duration_minutes))
        RETURNING id, expires_at, cancellation_at, snapshot
      `, [customerId, service, pickup, destination, vehicleClass, at,
        JSON.stringify(selectedPickupRegion ? { ...pickupStop, region: selectedPickupRegion.id,
          regionName: { en: selectedPickupRegion.en, bn: selectedPickupRegion.bn } } : pickupStop),
        JSON.stringify(selectedDropoffRegion ? { ...dropoffStop, region: selectedDropoffRegion.id,
          regionName: { en: selectedDropoffRegion.en, bn: selectedDropoffRegion.bn } } : dropoffStop), returnAt ?? null]);
      const quote = rows[0];
      if (!quote && service === 'return') {
        throw new BadRequestException('RETURN_TIME_OR_RATE_UNAVAILABLE');
      }
      if (!quote) throw new NotFoundException('RATE_UNAVAILABLE');
      return { id: quote.id, expiresAt: quote.expires_at, cancellationAt: quote.cancellation_at,
        farePaisa: splitFare(BigInt(quote.snapshot.totalPaisa), quote.snapshot.advanceBps) };
    });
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
    } catch {
      // A database outage must not strand the customer on the provider's return request.
      console.warn('Payment return could not schedule a reconciliation');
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
