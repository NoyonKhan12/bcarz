import { randomInt } from 'node:crypto';
import { Pool } from 'pg';

export function testPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required to run integration tests');
  return new Pool({ connectionString, max: 5 });
}

export function testPhone(): string {
  const first = randomInt(3, 10);
  const rest = Array.from({ length: 8 }, () => randomInt(0, 10)).join('');
  return `+8801${first}${rest}`;
}

export async function insertCustomer(pool: Pool, phone = testPhone()): Promise<string> {
  const { rows: [row] } = await pool.query<{ id: string }>(
    `INSERT INTO customers (phone, verified_by) VALUES ($1, 'demo') RETURNING id`, [phone],
  );
  return row.id;
}

export async function insertRoute(pool: Pool, overrides: Partial<{
  service: string; pickupZone: string; destinationZone: string; vehicleClass: string;
  totalPaisa: bigint; advanceBps: number; durationMinutes: number; turnaroundMinutes: number; cancellationMinutes: number;
}> = {}) {
  const suffix = randomInt(1_000_000, 0x7fffffff).toString(36);
  const service = overrides.service ?? 'interdistrict';
  const pickupZone = overrides.pickupZone ?? `test-pickup-${suffix}`;
  const destinationZone = overrides.destinationZone ?? `test-destination-${suffix}`;
  const vehicleClass = overrides.vehicleClass ?? `test-sedan-${suffix}`;
  const { rows: [rate] } = await pool.query<{ id: string }>(`
    INSERT INTO service_rates (service, pickup_zone, destination_zone, vehicle_class, version,
      total_paisa, advance_bps, duration_minutes, turnaround_minutes, cancellation_minutes, published)
    VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8,$9,true) RETURNING id
  `, [service, pickupZone, destinationZone, vehicleClass,
    overrides.totalPaisa ?? 500000n, overrides.advanceBps ?? 3000,
    overrides.durationMinutes ?? 60, overrides.turnaroundMinutes ?? 15, overrides.cancellationMinutes ?? 60]);
  const { rows: [vehicle] } = await pool.query<{ id: string }>(`
    INSERT INTO resources (kind, branch, vehicle_class, eligible_until, enabled)
    VALUES ('vehicle', 'dhaka', $1, now() + interval '1 year', true) RETURNING id
  `, [vehicleClass]);
  const { rows: [driver] } = await pool.query<{ id: string }>(`
    INSERT INTO resources (kind, branch, vehicle_class, eligible_until, enabled)
    VALUES ('driver', 'dhaka', NULL, now() + interval '1 year', true) RETURNING id
  `);
  return { rateId: rate.id, vehicleId: vehicle.id, driverId: driver.id, service, pickupZone, destinationZone, vehicleClass };
}

export async function insertQuote(pool: Pool, customerId: string, rateId: string, overrides: Partial<{
  pickupAt: Date; expiresAt: Date;
}> = {}): Promise<string> {
  // Jittered rather than a fixed "+1 hour" so two unrelated tests in different files running
  // concurrently don't land on near-identical windows and race for the same driver resource
  // (reserveQuote's driver pick isn't scoped to a route, so any enabled driver is a candidate).
  // The window is wide (days, not hours) because every test run accumulates more driver rows
  // in the shared resources table without ever cleaning them up, so a narrower range still
  // collides often enough in practice once enough tests have run against the same database.
  const pickupAt = overrides.pickupAt ?? new Date(Date.now() + (120 + randomInt(0, 20000)) * 60 * 1000);
  const expiresAt = overrides.expiresAt ?? new Date(Date.now() + 15 * 60 * 1000);
  const { rows: [quote] } = await pool.query<{ id: string }>(`
    INSERT INTO quotes (customer_id, rate_id, occupied_window, pickup_at, expires_at, cancellation_at, snapshot)
    SELECT $1, $2,
      tstzrange($3::timestamptz, $3::timestamptz + make_interval(mins => duration_minutes + turnaround_minutes), '[)'),
      $3, $4, $3::timestamptz - make_interval(mins => cancellation_minutes),
      jsonb_build_object('totalPaisa', total_paisa::text, 'advanceBps', advance_bps, 'rateVersion', version)
    FROM service_rates WHERE id = $2
    RETURNING id
  `, [customerId, rateId, pickupAt.toISOString(), expiresAt.toISOString()]);
  return quote.id;
}
