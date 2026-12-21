import type { Pool, PoolClient } from 'pg';

/** Offers a booking's already-reserved driver resource to that driver; called from reserveQuote's own transaction. */
export async function offerAssignment(client: Pool | PoolClient, bookingId: string, driverResourceId: string): Promise<void> {
  await client.query(
    "INSERT INTO assignments (booking_id, resource_id, state) VALUES ($1, $2, 'OFFERED')",
    [bookingId, driverResourceId],
  );
}

export async function acceptAssignment(pool: Pool, driverResourceId: string, bookingId: string): Promise<void> {
  const { rows } = await pool.query(
    "UPDATE assignments SET state = 'ACCEPTED', responded_at = now() WHERE booking_id = $1 AND resource_id = $2 AND state = 'OFFERED' RETURNING id",
    [bookingId, driverResourceId],
  );
  if (!rows[0]) throw new Error('ASSIGNMENT_NOT_FOUND');
}

/** A driver can decline before or after accepting (e.g. a breakdown); dispatch must then substitute. */
export async function declineAssignment(pool: Pool, driverResourceId: string, bookingId: string): Promise<void> {
  const { rows } = await pool.query(`
    UPDATE assignments SET state = 'DECLINED', responded_at = now()
    WHERE booking_id = $1 AND resource_id = $2 AND state IN ('OFFERED', 'ACCEPTED') RETURNING id
  `, [bookingId, driverResourceId]);
  if (!rows[0]) throw new Error('ASSIGNMENT_NOT_FOUND');
}

/**
 * Assigns a booking to a specific driver, or auto-picks one if none is given, atomically
 * releasing the previous driver reservation (if any) and offering a fresh assignment.
 * Mirrors reservations.ts's own resource-selection and locking pattern.
 */
export async function substituteDriver(pool: Pool, bookingId: string, requestedDriverId?: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM bookings WHERE id = $1 FOR UPDATE', [bookingId]);
    const { rows: [current] } = await client.query<{ id: string; resource_id: string; occupied_window: string }>(`
      SELECT id, resource_id, occupied_window::text FROM resource_reservations
      WHERE booking_id = $1 AND resource_type = 'driver' AND active FOR UPDATE
    `, [bookingId]);
    if (!current) throw new Error('NO_ACTIVE_DRIVER_RESERVATION');

    let driverId: string;
    if (requestedDriverId) {
      const { rows: [available] } = await client.query<{ id: string }>(`
        SELECT resource.id FROM resources resource
        WHERE resource.kind = 'driver' AND resource.id = $2 AND resource.enabled
          AND resource.eligible_until >= upper($1::tstzrange)
          AND NOT EXISTS (
            SELECT 1 FROM resource_reservations reservation
            WHERE reservation.active AND reservation.resource_type = 'driver'
              AND reservation.resource_id = resource.id AND reservation.occupied_window && $1::tstzrange
          )
        FOR UPDATE OF resource
      `, [current.occupied_window, requestedDriverId]);
      if (!available) throw new Error('DRIVER_UNAVAILABLE');
      driverId = available.id;
    } else {
      const { rows: [picked] } = await client.query<{ id: string }>(`
        SELECT resource.id FROM resources resource
        WHERE resource.kind = 'driver' AND resource.branch = 'dhaka' AND resource.enabled AND resource.id <> $2
          AND resource.eligible_until >= upper($1::tstzrange)
          AND NOT EXISTS (
            SELECT 1 FROM resource_reservations reservation
            WHERE reservation.active AND reservation.resource_type = 'driver'
              AND reservation.resource_id = resource.id AND reservation.occupied_window && $1::tstzrange
          )
        ORDER BY resource.id LIMIT 1 FOR UPDATE OF resource SKIP LOCKED
      `, [current.occupied_window, current.resource_id]);
      if (!picked) throw new Error('NO_SUBSTITUTE_AVAILABLE');
      driverId = picked.id;
    }

    await client.query('UPDATE resource_reservations SET active = false WHERE id = $1', [current.id]);
    await client.query(
      "INSERT INTO resource_reservations (resource_type, resource_id, booking_id, occupied_window) VALUES ('driver', $1, $2, $3::tstzrange)",
      [driverId, bookingId, current.occupied_window],
    );
    await client.query(
      "UPDATE assignments SET state = 'RELEASED', responded_at = now() WHERE booking_id = $1 AND state IN ('OFFERED', 'ACCEPTED', 'DECLINED')",
      [bookingId],
    );
    await client.query("INSERT INTO assignments (booking_id, resource_id, state) VALUES ($1, $2, 'OFFERED')", [bookingId, driverId]);
    await client.query('COMMIT');
    return { driverResourceId: driverId, previousDriverResourceId: current.resource_id };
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

type TripEventInput = {
  eventType: 'ARRIVED' | 'STARTED' | 'ENDED' | 'INCIDENT';
  clientEventId: string;
  odometer?: number;
  notes?: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH';
};

/** Only the driver holding the current accepted assignment may record events for a booking. */
export async function recordTripEvent(pool: Pool, driverResourceId: string, bookingId: string, input: TripEventInput): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [assignment] } = await client.query(
      "SELECT 1 FROM assignments WHERE booking_id = $1 AND resource_id = $2 AND state = 'ACCEPTED' FOR UPDATE",
      [bookingId, driverResourceId],
    );
    if (!assignment) throw new Error('NOT_ASSIGNED');
    await client.query(`
      INSERT INTO trip_events (booking_id, resource_id, event_type, client_event_id, odometer, notes, severity)
      VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (booking_id, client_event_id) DO NOTHING
    `, [bookingId, driverResourceId, input.eventType, input.clientEventId, input.odometer ?? null, input.notes ?? null, input.severity ?? null]);
    if (input.eventType === 'STARTED') {
      await client.query("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = $1 AND status = 'CONFIRMED'", [bookingId]);
    } else if (input.eventType === 'ENDED') {
      const { rowCount } = await client.query("UPDATE bookings SET status = 'COMPLETED' WHERE id = $1 AND status = 'IN_PROGRESS'", [bookingId]);
      // Record-keeping only for pilot scope: this creates the BALANCE obligation so finance/ops
      // can see what remains due, without yet building the customer-facing online balance payment.
      if (rowCount) {
        await client.query(`
          INSERT INTO payment_obligations (booking_id, purpose, amount_paisa, currency)
          SELECT booking.id, 'BALANCE',
            round((quote.snapshot->>'totalPaisa')::numeric) - COALESCE(advance.collected, 0), 'BDT'
          FROM bookings booking JOIN quotes quote ON quote.id = booking.quote_id
          LEFT JOIN LATERAL (
            SELECT sum(collection.amount_paisa) AS collected FROM payment_obligations obligation
            JOIN payment_collections collection ON collection.obligation_id = obligation.id AND collection.disposition = 'APPLIED'
            WHERE obligation.booking_id = booking.id AND obligation.purpose = 'ADVANCE'
          ) advance ON true
          WHERE booking.id = $1
            AND round((quote.snapshot->>'totalPaisa')::numeric) - COALESCE(advance.collected, 0) > 0
          ON CONFLICT (booking_id, purpose) DO NOTHING
        `, [bookingId]);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Marks a reported incident resolved; rejects a non-incident event or one already resolved. */
export async function resolveIncident(pool: Pool, bookingId: string, tripEventId: string, staffId: string): Promise<void> {
  const { rows } = await pool.query(`
    UPDATE trip_events SET resolved_at = now(), resolved_by = $3
    WHERE id = $2 AND booking_id = $1 AND event_type = 'INCIDENT' AND resolved_at IS NULL
    RETURNING id
  `, [bookingId, tripEventId, staffId]);
  if (!rows[0]) throw new Error('INCIDENT_NOT_FOUND');
}

export async function driverJobs(pool: Pool, driverResourceId: string) {
  const { rows } = await pool.query(`
    SELECT booking.id, 'BC-' || booking.booking_number AS "bookingCode",
      CASE WHEN booking.status = 'HELD' AND booking.expires_at <= now() THEN 'EXPIRED' ELSE booking.status END AS status,
      quote.pickup_at AS "pickupAt", quote.snapshot->'pickupLocation' AS "pickupLocation",
      quote.snapshot->'dropoffLocation' AS "dropoffLocation", rate.service, rate.vehicle_class AS "vehicleClass",
      assignment.id AS "assignmentId", assignment.state AS "assignmentState"
    FROM assignments assignment
    JOIN bookings booking ON booking.id = assignment.booking_id
    JOIN quotes quote ON quote.id = booking.quote_id
    JOIN service_rates rate ON rate.id = quote.rate_id
    WHERE assignment.resource_id = $1 AND assignment.state IN ('OFFERED', 'ACCEPTED')
      AND booking.status NOT IN ('CANCELLED', 'EXPIRED')
    ORDER BY quote.pickup_at
  `, [driverResourceId]);
  return rows;
}
