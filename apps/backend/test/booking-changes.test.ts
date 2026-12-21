import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { reserveQuote } from '../src/reservations.js';
import { acceptBookingChange, proposeBookingChange } from '../src/booking-changes.js';
import { insertCustomer, insertQuote, insertRoute, testPool } from './support/fixtures.js';

const pool = testPool();
after(() => pool.end());

test('proposes and accepts a reschedule, moving the same resources to the new window', async () => {
  const route = await insertRoute(pool);
  const customerId = await insertCustomer(pool);
  const originalPickup = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const originalQuoteId = await insertQuote(pool, customerId, route.rateId, { pickupAt: originalPickup });
  const booking = await reserveQuote(pool, customerId, originalQuoteId);

  const newPickup = new Date(Date.now() + 5 * 60 * 60 * 1000);
  const newQuoteId = await insertQuote(pool, customerId, route.rateId, { pickupAt: newPickup });

  const change = await proposeBookingChange(pool, customerId, booking.id as string, newQuoteId);
  assert.ok(change.id);

  await acceptBookingChange(pool, customerId, booking.id as string, change.id);

  const { rows: [updatedBooking] } = await pool.query<{ quote_id: string }>(
    'SELECT quote_id FROM bookings WHERE id = $1', [booking.id],
  );
  assert.equal(updatedBooking!.quote_id, newQuoteId);

  const { rows: reservations } = await pool.query<{ resource_id: string; lower: Date }>(
    'SELECT resource_id, lower(occupied_window) AS lower FROM resource_reservations WHERE booking_id = $1 AND active',
    [booking.id],
  );
  assert.equal(reservations.length, 2);
  for (const reservation of reservations) {
    assert.ok(Math.abs(reservation.lower.getTime() - newPickup.getTime()) < 1000);
  }

  const { rows: oldActive } = await pool.query(
    'SELECT 1 FROM resource_reservations WHERE booking_id = $1 AND active AND occupied_window @> $2::timestamptz',
    [booking.id, originalPickup.toISOString()],
  );
  assert.equal(oldActive.length, 0);
});

test('rejects a proposal whose quote is for a different route', async () => {
  const route = await insertRoute(pool);
  const otherRoute = await insertRoute(pool);
  const customerId = await insertCustomer(pool);
  const originalQuoteId = await insertQuote(pool, customerId, route.rateId);
  const booking = await reserveQuote(pool, customerId, originalQuoteId);
  const mismatchedQuoteId = await insertQuote(pool, customerId, otherRoute.rateId);

  await assert.rejects(proposeBookingChange(pool, customerId, booking.id as string, mismatchedQuoteId), /ROUTE_MISMATCH/);
});

test('rejects a second proposal while one is already pending', async () => {
  const route = await insertRoute(pool);
  const customerId = await insertCustomer(pool);
  const originalQuoteId = await insertQuote(pool, customerId, route.rateId);
  const booking = await reserveQuote(pool, customerId, originalQuoteId);
  const firstNewQuoteId = await insertQuote(pool, customerId, route.rateId, { pickupAt: new Date(Date.now() + 3 * 60 * 60 * 1000) });
  const secondNewQuoteId = await insertQuote(pool, customerId, route.rateId, { pickupAt: new Date(Date.now() + 4 * 60 * 60 * 1000) });

  await proposeBookingChange(pool, customerId, booking.id as string, firstNewQuoteId);
  await assert.rejects(proposeBookingChange(pool, customerId, booking.id as string, secondNewQuoteId), /CHANGE_PENDING/);
});

test('rejects acceptance when the new window conflicts with another booking for the same resource', async () => {
  const route = await insertRoute(pool);
  const customerId = await insertCustomer(pool);
  const originalPickup = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const originalQuoteId = await insertQuote(pool, customerId, route.rateId, { pickupAt: originalPickup });
  const booking = await reserveQuote(pool, customerId, originalQuoteId);

  // Someone else books the route's only vehicle/driver for the exact window we reschedule into.
  const conflictPickup = new Date(Date.now() + 5 * 60 * 60 * 1000);
  const otherCustomerId = await insertCustomer(pool);
  const conflictQuoteId = await insertQuote(pool, otherCustomerId, route.rateId, { pickupAt: conflictPickup });
  await reserveQuote(pool, otherCustomerId, conflictQuoteId);

  const newQuoteId = await insertQuote(pool, customerId, route.rateId, { pickupAt: conflictPickup });
  const change = await proposeBookingChange(pool, customerId, booking.id as string, newQuoteId);

  await assert.rejects(acceptBookingChange(pool, customerId, booking.id as string, change.id), /AVAILABILITY_CHANGED/);
});
