import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { reserveQuote } from '../src/reservations.js';
import { insertCustomer, insertQuote, insertRoute, testPool } from './support/fixtures.js';

// Regression test: NestFactory.createApplicationContext() alone has no open handle, so a
// standalone worker with no jobs registered yet would otherwise exit immediately on boot
// instead of staying resident like a long-running process manager expects.
test('the worker process stays resident and shuts down cleanly on SIGTERM', async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to run integration tests');
  const workerPath = fileURLToPath(new URL('../src/worker.js', import.meta.url));
  const child = spawn(process.execPath, [workerPath], { env: process.env, stdio: 'pipe' });

  let exitCode: number | null | undefined;
  child.on('exit', code => { exitCode = code; });

  await new Promise(resolve => setTimeout(resolve, 1500));
  assert.equal(exitCode, undefined, 'the worker process exited before being signalled to stop');

  const closed = new Promise<number | null>(resolve => child.on('exit', code => resolve(code)));
  child.kill('SIGTERM');
  assert.equal(await closed, 0);
});

test('the worker actually runs the hold-expiry sweep job it registers', async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to run integration tests');
  const pool = testPool();
  try {
    const route = await insertRoute(pool);
    const customerId = await insertCustomer(pool);
    const quoteId = await insertQuote(pool, customerId, route.rateId, { pickupAt: new Date(Date.now() + 60 * 60 * 1000) });
    const booking = await reserveQuote(pool, customerId, quoteId);
    await pool.query("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = $1", [booking.id]);

    const workerPath = fileURLToPath(new URL('../src/worker.js', import.meta.url));
    const child = spawn(process.execPath, [workerPath], {
      env: { ...process.env, HOLD_SWEEP_INTERVAL_MS: '150' }, stdio: 'pipe',
    });
    try {
      await new Promise(resolve => setTimeout(resolve, 1000));
      const { rows: [swept] } = await pool.query<{ status: string }>('SELECT status FROM bookings WHERE id = $1', [booking.id]);
      assert.equal(swept!.status, 'EXPIRED');
    } finally {
      child.kill('SIGTERM');
    }
  } finally {
    await pool.end();
  }
});
