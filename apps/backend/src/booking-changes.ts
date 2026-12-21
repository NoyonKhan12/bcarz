import type { Pool } from 'pg';

type RouteSignature = { service: string; pickup_zone: string; destination_zone: string; vehicle_class: string };

/**
 * Proposes a reschedule: the customer must already hold a fresh quote (via POST /v1/quotes) for
 * the same route and vehicle class as their existing booking, just a different pickup window.
 */
export async function proposeBookingChange(pool: Pool, customerId: string, bookingId: string, quoteId: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [booking] } = await client.query<RouteSignature>(`
      SELECT rate.service, rate.pickup_zone, rate.destination_zone, rate.vehicle_class
      FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id JOIN service_rates rate ON rate.id = quote.rate_id
      WHERE booking.id = $1 AND booking.customer_id = $2 AND booking.status IN ('HELD', 'CONFIRMED')
      FOR UPDATE OF booking
    `, [bookingId, customerId]);
    if (!booking) throw new Error('BOOKING_NOT_FOUND');

    const { rows: [quote] } = await client.query<RouteSignature & { valid: boolean; expires_at: Date }>(`
      SELECT rate.service, rate.pickup_zone, rate.destination_zone, rate.vehicle_class,
        quote.expires_at, quote.expires_at > now() AND quote.pickup_at > now() AS valid
      FROM quotes quote JOIN service_rates rate ON rate.id = quote.rate_id
      WHERE quote.id = $1 AND quote.customer_id = $2
      FOR UPDATE OF quote
    `, [quoteId, customerId]);
    if (!quote) throw new Error('QUOTE_NOT_FOUND');
    if (!quote.valid) throw new Error('QUOTE_EXPIRED');
    if (quote.service !== booking.service || quote.pickup_zone !== booking.pickup_zone ||
        quote.destination_zone !== booking.destination_zone || quote.vehicle_class !== booking.vehicle_class) {
      throw new Error('ROUTE_MISMATCH');
    }

    const { rows: [change] } = await client.query<{ id: string; expires_at: Date }>(`
      INSERT INTO booking_changes (booking_id, quote_id, customer_id, expires_at)
      VALUES ($1, $2, $3, $4) RETURNING id, expires_at
    `, [bookingId, quoteId, customerId, quote.expires_at]);
    await client.query('COMMIT');
    return change;
  } catch (error) {
    await client.query('ROLLBACK');
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      throw new Error('CHANGE_PENDING', { cause: error });
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Accepts a proposed reschedule: atomically releases the old reservation window for each
 * resource assigned to the booking and reserves the same resource for the new window.
 */
export async function acceptBookingChange(pool: Pool, customerId: string, bookingId: string, changeId: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [change] } = await client.query<{ quote_id: string; valid: boolean }>(`
      SELECT quote_id, expires_at > now() AS valid FROM booking_changes
      WHERE id = $1 AND booking_id = $2 AND customer_id = $3 AND status = 'PROPOSED'
      FOR UPDATE
    `, [changeId, bookingId, customerId]);
    if (!change) throw new Error('CHANGE_NOT_FOUND');
    if (!change.valid) {
      await client.query("UPDATE booking_changes SET status = 'EXPIRED' WHERE id = $1", [changeId]);
      await client.query('COMMIT');
      throw new Error('CHANGE_EXPIRED');
    }

    await client.query('SELECT id FROM bookings WHERE id = $1 FOR UPDATE', [bookingId]);
    const { rows: [quote] } = await client.query<{ occupied_window: string; pickup_at: Date; valid: boolean }>(`
      SELECT occupied_window::text, pickup_at, expires_at > now() AND pickup_at > now() AS valid FROM quotes WHERE id = $1
    `, [change.quote_id]);
    if (!quote.valid) throw new Error('QUOTE_EXPIRED');

    const { rows: resources } = await client.query<{ resource_type: string; resource_id: string }>(
      'SELECT resource_type, resource_id FROM resource_reservations WHERE booking_id = $1 AND active', [bookingId],
    );
    for (const resource of resources) {
      await client.query(
        'UPDATE resource_reservations SET active = false WHERE booking_id = $1 AND resource_type = $2 AND resource_id = $3 AND active',
        [bookingId, resource.resource_type, resource.resource_id],
      );
      await client.query(`
        INSERT INTO resource_reservations (resource_type, resource_id, booking_id, occupied_window)
        VALUES ($1, $2, $3, $4::tstzrange)
      `, [resource.resource_type, resource.resource_id, bookingId, quote.occupied_window]);
    }
    // Matches reserveQuote's original hold-expiry formula: a still-HELD booking gets a fresh
    // countdown against the new pickup time; for an already-CONFIRMED booking this column is
    // inert (expireHolds only ever looks at HELD rows), so recomputing it here is harmless.
    await client.query(
      "UPDATE bookings SET quote_id = $2, expires_at = LEAST(now() + interval '10 minutes', $3::timestamptz) WHERE id = $1",
      [bookingId, change.quote_id, quote.pickup_at],
    );
    await client.query("UPDATE booking_changes SET status = 'ACCEPTED' WHERE id = $1", [changeId]);
    await client.query('COMMIT');
    return { id: bookingId };
  } catch (error) {
    await client.query('ROLLBACK');
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23P01') {
      throw new Error('AVAILABILITY_CHANGED', { cause: error });
    }
    throw error;
  } finally {
    client.release();
  }
}
