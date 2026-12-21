import { strict as assert } from 'node:assert';
import { after, afterEach, beforeEach, test } from 'node:test';
import { deliverOutboxBatch } from '../src/messaging/outbox.js';
import { sendOutboxEvent } from '../src/messaging/notifications.js';
import { reserveQuote } from '../src/reservations.js';
import { insertCustomer, insertQuote, insertRoute, testPhone, testPool } from './support/fixtures.js';

const pool = testPool();
after(() => pool.end());

// deliverOutboxBatch claims up to 10 due events at a time with no test scoping, so a single call
// here can also sweep up (and, via the fetch mock below, "deliver") unrelated events another
// concurrently-running test file enqueued against the same shared database. Every assertion below
// is scoped to request bodies containing this test's own phone/email rather than raw call counts,
// so that collateral traffic from someone else's event doesn't produce a false pass or failure.
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
let calls: { url: string; body: string }[] = [];

beforeEach(() => {
  calls = [];
  process.env.TWILIO_ACCOUNT_SID = 'test-account-sid';
  process.env.TWILIO_SMS_FROM = '+8801700000000';
  process.env.TWILIO_API_KEY = 'test-key';
  process.env.TWILIO_API_SECRET = 'test-secret';
  process.env.RESEND_API_KEY = 'test-resend-key';
  process.env.AUTH_EMAIL_FROM = 'noreply@bcarz.local';
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
});

function mockFetch(statusFor: (url: string) => number) {
  globalThis.fetch = (async (url: string | URL, init?: { body?: BodyInit | null }) => {
    const href = String(url);
    calls.push({ url: href, body: init?.body == null ? '' : String(init.body) });
    return new Response('{}', { status: statusFor(href) });
  }) as typeof fetch;
}

function callsMentioning(needle: string) {
  // The Twilio body is application/x-www-form-urlencoded (URLSearchParams encodes "+" as "%2B"),
  // while the Resend body is plain JSON -- decode either way before matching.
  return calls.filter(call => decodeURIComponent(call.body).includes(needle));
}

async function insertConfirmedBooking(customerId: string) {
  const route = await insertRoute(pool);
  const quoteId = await insertQuote(pool, customerId, route.rateId);
  const booking = await reserveQuote(pool, customerId, quoteId);
  await pool.query("UPDATE bookings SET status = 'CONFIRMED' WHERE id = $1", [booking.id]);
  return booking.id as string;
}

async function enqueueBookingConfirmed(bookingId: string) {
  const { rows: [event] } = await pool.query<{ id: string }>(`
    INSERT INTO outbox_events (event_key, event_type, payload)
    VALUES ($1, 'booking.confirmed', jsonb_build_object('bookingId', $2::text)) RETURNING id
  `, [`messaging-test:${bookingId}`, bookingId]);
  return event.id;
}

test('sends an SMS (and no email) for a customer with no email on file', async () => {
  const phone = testPhone();
  const customerId = await insertCustomer(pool, phone);
  const bookingId = await insertConfirmedBooking(customerId);
  const eventId = await enqueueBookingConfirmed(bookingId);
  mockFetch(() => 200);

  await deliverOutboxBatch(pool, event => sendOutboxEvent(pool, event));

  const mine = callsMentioning(phone);
  assert.equal(mine.length, 1);
  assert.match(mine[0]!.url, /api\.twilio\.com/);
  const { rows: [state] } = await pool.query<{ completed_at: Date | null }>(
    'SELECT completed_at FROM outbox_events WHERE id = $1', [eventId],
  );
  assert.ok(state!.completed_at);
});

test('sends both SMS and email for a customer with an email on file', async () => {
  const phone = testPhone();
  const customerId = await insertCustomer(pool, phone);
  const email = `messaging-${customerId}@example.com`;
  await pool.query('UPDATE customers SET email = $2 WHERE id = $1', [customerId, email]);
  const bookingId = await insertConfirmedBooking(customerId);
  const eventId = await enqueueBookingConfirmed(bookingId);
  mockFetch(() => 200);

  await deliverOutboxBatch(pool, event => sendOutboxEvent(pool, event));

  const smsCalls = callsMentioning(phone);
  const emailCalls = callsMentioning(email);
  assert.equal(smsCalls.length, 1);
  assert.match(smsCalls[0]!.url, /api\.twilio\.com/);
  assert.equal(emailCalls.length, 1);
  assert.match(emailCalls[0]!.url, /api\.resend\.com/);
  const { rows: [state] } = await pool.query<{ completed_at: Date | null }>(
    'SELECT completed_at FROM outbox_events WHERE id = $1', [eventId],
  );
  assert.ok(state!.completed_at);
});

test('a failed email does not block completion or re-trigger the SMS', async () => {
  const phone = testPhone();
  const customerId = await insertCustomer(pool, phone);
  const email = `messaging-${customerId}@example.com`;
  await pool.query('UPDATE customers SET email = $2 WHERE id = $1', [customerId, email]);
  const bookingId = await insertConfirmedBooking(customerId);
  const eventId = await enqueueBookingConfirmed(bookingId);
  mockFetch(href => /resend\.com/.test(href) ? 500 : 200);

  await deliverOutboxBatch(pool, event => sendOutboxEvent(pool, event));

  assert.equal(callsMentioning(phone).length, 1);
  assert.equal(callsMentioning(email).length, 1);
  const { rows: [state] } = await pool.query<{ completed_at: Date | null; attempts: number }>(
    'SELECT completed_at, attempts FROM outbox_events WHERE id = $1', [eventId],
  );
  assert.ok(state!.completed_at);
  assert.equal(state!.attempts, 1);
});

test('a failed SMS leaves the event pending for retry with backoff, not completed', async () => {
  const phone = testPhone();
  const customerId = await insertCustomer(pool, phone);
  const bookingId = await insertConfirmedBooking(customerId);
  const eventId = await enqueueBookingConfirmed(bookingId);
  mockFetch(() => 500);

  await deliverOutboxBatch(pool, event => sendOutboxEvent(pool, event));

  assert.equal(callsMentioning(phone).length, 1);
  const { rows: [state] } = await pool.query<{ completed_at: Date | null; due_at: Date; attempts: number }>(
    'SELECT completed_at, due_at, attempts FROM outbox_events WHERE id = $1', [eventId],
  );
  assert.equal(state!.completed_at, null);
  assert.equal(state!.attempts, 1);
  assert.ok(state!.due_at.getTime() > Date.now());
});
