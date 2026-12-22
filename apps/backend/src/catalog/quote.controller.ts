import {
  BadRequestException, Body, Controller, Get, Header, Headers, HttpException, NotFoundException, Param, Post,
} from '@nestjs/common';
import { Database } from '../database.js';
import { retiredBookingVehicleClass, splitFare } from '../domain.js';
import { checkRateLimit } from '../rate-limit.js';
import { idempotencyKeyPattern, withIdempotency } from '../idempotency.js';
import { reverseGeocode } from '../reverse-geocoding.js';
import {
  airportDetails, airportDirectory, bookingZones, cityRegion, cityRegions, districtRegions,
  isAirportTransfer, mapZones, tripLocation,
} from '../trip-locations.js';
import { districtIds, districts } from '../district-locations.js';
import { CustomerIdentity } from '../identity/customer-identity.js';
import { requireSameOrigin } from '../identity/same-origin.js';

type Input = Record<string, unknown>;

const slug = /^[a-z0-9-]{1,48}$/;

/** Public reference-data reads and quote creation -- the "catalog + pricing" half of checkout.ts. */
@Controller()
export class QuoteController {
  constructor(private readonly database: Database, private readonly identity: CustomerIdentity) {}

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
}
