import type { Pool, PoolClient } from 'pg';
import { offerAssignment } from './dispatch/assignment.js';

export async function expireHolds(client: Pool | PoolClient) {
  await client.query(`
    WITH due AS (
      SELECT id FROM bookings WHERE status = 'HELD' AND expires_at <= now()
      ORDER BY expires_at, id LIMIT 100 FOR UPDATE SKIP LOCKED
    ), expired AS (
      UPDATE bookings SET status = 'EXPIRED' FROM due
      WHERE bookings.id = due.id RETURNING bookings.id
    )
    UPDATE resource_reservations SET active = false FROM expired
    WHERE booking_id = expired.id AND active
  `);
}

export async function reserveQuote(pool: Pool, customerId: string, quoteId: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const quote = await client.query<{ occupied_window: string; vehicle_class: string; valid: boolean }>(`
      SELECT quote.occupied_window::text, rate.vehicle_class,
        quote.expires_at > now() AND quote.pickup_at > now() AS valid
      FROM quotes quote JOIN service_rates rate ON rate.id = quote.rate_id
      WHERE quote.id = $1 AND quote.customer_id = $2 FOR UPDATE OF quote
    `, [quoteId, customerId]);
    const selected = quote.rows[0];
    if (!selected) throw new Error('QUOTE_NOT_FOUND');
    const existing = await client.query<{ id: string; status: string; expires_at: Date; booking_code: string }>(
      `SELECT id, CASE WHEN status = 'HELD' AND expires_at <= now() THEN 'EXPIRED' ELSE status END AS status,
        expires_at, 'BC-' || booking_number AS booking_code FROM bookings WHERE quote_id = $1`, [quoteId],
    );
    if (existing.rows[0]) {
      await client.query('COMMIT');
      return existing.rows[0];
    }
    if (!selected.valid) throw new Error('QUOTE_EXPIRED');
    await expireHolds(client);

    const allocated = [];
    for (const kind of ['driver', 'vehicle']) {
      const { rows } = await client.query<{ id: string }>(`
        SELECT resource.id FROM resources resource
        WHERE resource.kind = $1 AND resource.branch = 'dhaka' AND resource.enabled
          AND ($1 = 'driver' OR resource.vehicle_class = $2)
          AND resource.eligible_until >= upper($3::tstzrange)
          AND NOT EXISTS (
            SELECT 1 FROM resource_reservations reservation
            WHERE reservation.active AND reservation.resource_type = resource.kind
              AND reservation.resource_id = resource.id AND reservation.occupied_window && $3::tstzrange
          )
        ORDER BY resource.id LIMIT 1 FOR UPDATE OF resource SKIP LOCKED
      `, [kind, selected.vehicle_class, selected.occupied_window]);
      if (!rows[0]) throw new Error('AVAILABILITY_CHANGED');
      allocated.push({ kind, id: rows[0].id });
    }
    const { rows } = await client.query<{ id: string; status: string; expires_at: Date; booking_code: string }>(`
      INSERT INTO bookings (customer_id, quote_id, status, expires_at)
      SELECT $1, $2, 'HELD', LEAST(now() + interval '10 minutes', pickup_at) FROM quotes WHERE id = $2
      RETURNING id, status, expires_at, 'BC-' || booking_number AS booking_code
    `, [customerId, quoteId]);
    for (const resource of allocated) {
      await client.query(`
        INSERT INTO resource_reservations (resource_type, resource_id, booking_id, occupied_window)
        VALUES ($1, $2, $3, $4::tstzrange)
      `, [resource.kind, resource.id, rows[0].id, selected.occupied_window]);
      if (resource.kind === 'driver') await offerAssignment(client, rows[0].id, resource.id);
    }
    await client.query('COMMIT');
    return rows[0];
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
