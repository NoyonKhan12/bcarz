import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { expireHolds, reserveQuote } from '../src/reservations.js';
import { insertCustomer, insertQuote, insertRoute, testPool } from './support/fixtures.js';

const pool = testPool();
after(() => pool.end());

test('reserves a vehicle and driver for a valid quote, and is idempotent on retry', async () => {
  const route = await insertRoute(pool);
  const customerId = await insertCustomer(pool);
  const quoteId = await insertQuote(pool, customerId, route.rateId);

  const first = await reserveQuote(pool, customerId, quoteId);
  assert.equal(first.status, 'HELD');

  const second = await reserveQuote(pool, customerId, quoteId);
  assert.equal(second.id, first.id);

  const { rows } = await pool.query<{ resource_id: string }>(
    'SELECT resource_id FROM resource_reservations WHERE booking_id = $1 AND active', [first.id],
  );
  assert.equal(rows.length, 2);
});

test('rejects reservation for an expired quote', async () => {
  const route = await insertRoute(pool);
  const customerId = await insertCustomer(pool);
  const quoteId = await insertQuote(pool, customerId, route.rateId, { expiresAt: new Date(Date.now() - 1000) });
  await assert.rejects(reserveQuote(pool, customerId, quoteId), /QUOTE_EXPIRED/);
});

test('allows only one of two concurrent holds to win the last vehicle', async () => {
  const route = await insertRoute(pool);
  const pickupAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const customerA = await insertCustomer(pool);
  const customerB = await insertCustomer(pool);
  const quoteA = await insertQuote(pool, customerA, route.rateId, { pickupAt });
  const quoteB = await insertQuote(pool, customerB, route.rateId, { pickupAt });

  const results = await Promise.allSettled([
    reserveQuote(pool, customerA, quoteA),
    reserveQuote(pool, customerB, quoteB),
  ]);

  const fulfilled = results.filter(result => result.status === 'fulfilled');
  const rejected = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.match(String(rejected[0]!.reason instanceof Error ? rejected[0]!.reason.message : rejected[0]!.reason),
    /AVAILABILITY_CHANGED/);

  const { rows } = await pool.query<{ count: string }>(`
    SELECT count(*) FROM resource_reservations
    WHERE resource_type = 'vehicle' AND resource_id = $1 AND active
  `, [route.vehicleId]);
  assert.equal(rows[0]!.count, '1');
});

test('expireHolds releases an abandoned hold and its resource reservations', async () => {
  const route = await insertRoute(pool);
  const customerId = await insertCustomer(pool);
  const quoteId = await insertQuote(pool, customerId, route.rateId, { pickupAt: new Date(Date.now() + 60 * 60 * 1000) });
  const booking = await reserveQuote(pool, customerId, quoteId);
  await pool.query("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = $1", [booking.id]);

  // worker.test.ts spawns a real worker process running its own concurrent expireHolds sweep
  // (FOR UPDATE SKIP LOCKED) against the same shared table, so a single call here can race it and
  // skip this row rather than expire it. Poll briefly rather than assuming one call is deterministic
  // -- expireHolds is explicitly designed to be safe (and redundant) under concurrent execution.
  let status: string | undefined;
  for (let attempt = 0; attempt < 20 && status !== 'EXPIRED'; attempt++) {
    await expireHolds(pool);
    const { rows: [current] } = await pool.query<{ status: string }>('SELECT status FROM bookings WHERE id = $1', [booking.id]);
    status = current!.status;
    if (status !== 'EXPIRED') await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(status, 'EXPIRED');
  const { rows: active } = await pool.query('SELECT 1 FROM resource_reservations WHERE booking_id = $1 AND active', [booking.id]);
  assert.equal(active.length, 0);
});
