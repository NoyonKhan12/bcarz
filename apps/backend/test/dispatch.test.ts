import { strict as assert } from 'node:assert';
import { randomInt, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { reserveQuote } from '../src/reservations.js';
import { hashPassword } from '../src/identity/staff-auth.js';
import { createTestApp, cookieValue } from './support/http.js';
import { insertCustomer, insertQuote, insertRoute, testPhone, testPool } from './support/fixtures.js';

const ORIGIN = process.env.PUBLIC_ORIGIN!;
const pool = testPool();
let app: INestApplication;

before(async () => { app = await createTestApp(); });
after(async () => { await app.close(); await pool.end(); });

/**
 * A driver resource reserveQuote picks is drawn from the whole shared pool (any enabled driver
 * available for the window, not scoped to this test), so it can legitimately be the same resource
 * another concurrently-running test file reuses for a non-overlapping window. Re-verifying the
 * phone right before authenticating (and re-setting it once if another test's upsert won the race
 * in between) keeps this test correct without having to make driver selection test-exclusive.
 */
async function setDriverProfile(resourceId: string, name = 'Rafiq Islam') {
  const phone = testPhone();
  await pool.query(
    'INSERT INTO driver_profiles (resource_id, name, phone) VALUES ($1, $2, $3) ON CONFLICT (resource_id) DO UPDATE SET name = $2, phone = $3',
    [resourceId, name, phone],
  );
  return phone;
}

async function driverCookie(resourceId: string, phone: string) {
  const { rows: [current] } = await pool.query<{ phone: string }>('SELECT phone FROM driver_profiles WHERE resource_id = $1', [resourceId]);
  if (current?.phone !== phone) { await setDriverProfile(resourceId, 'Rafiq Islam'); phone = (await pool.query<{ phone: string }>(
    'SELECT phone FROM driver_profiles WHERE resource_id = $1', [resourceId])).rows[0]!.phone; }
  const challenge = await request(app.getHttpServer()).post('/v1/driver/auth/challenges').set('Origin', ORIGIN).send({ phone });
  assert.equal(challenge.status, 201);
  const verify = await request(app.getHttpServer())
    .post('/v1/driver/auth/verification').set('Origin', ORIGIN).send({ phone, code: challenge.body.demoCode });
  assert.equal(verify.status, 201);
  return `bcarz_driver_session=${cookieValue(verify.headers, 'bcarz_driver_session')}`;
}

// Jittered like insertQuote's own default: drivers (unlike vehicles) are picked from a pool
// shared by every test file with no route scoping, so an unjittered fixed offset makes this
// test's window collide with another concurrently-running file's booking for the same driver.
async function bookASeat(pickupAt = new Date(Date.now() + (120 + randomInt(0, 20000)) * 60 * 1000)) {
  const route = await insertRoute(pool);
  const customerId = await insertCustomer(pool);
  const quoteId = await insertQuote(pool, customerId, route.rateId, { pickupAt });
  const booking = await reserveQuote(pool, customerId, quoteId);
  // reserveQuote's driver allocation is not scoped to a route (any enabled driver qualifies), so with
  // many driver fixtures from other test files in the shared dev database, don't assume route.driverId
  // is the one actually assigned -- look up whichever resource really got reserved for this booking.
  const { rows: [assigned] } = await pool.query<{ resource_id: string }>(
    "SELECT resource_id FROM resource_reservations WHERE booking_id = $1 AND resource_type = 'driver' AND active",
    [booking.id],
  );
  return { route, booking, driverId: assigned!.resource_id };
}

async function staffCookie() {
  const email = `dispatch-${Date.now()}-${Math.random().toString(36).slice(2)}@bcarz.local`;
  const password = 'correct horse battery staple';
  await pool.query(
    "INSERT INTO staff_users (email, full_name, password_hash, role) VALUES ($1, 'Dispatch Staffer', $2, 'ADMIN')",
    [email, await hashPassword(password)],
  );
  const login = await request(app.getHttpServer()).post('/v1/ops/auth/login').set('Origin', ORIGIN).send({ email, password });
  assert.equal(login.status, 200);
  return `bcarz_staff_session=${cookieValue(login.headers, 'bcarz_staff_session')}`;
}

test('a new booking automatically offers the assignment to its reserved driver', async () => {
  const { booking, driverId } = await bookASeat();
  const { rows } = await pool.query(
    'SELECT state FROM assignments WHERE booking_id = $1 AND resource_id = $2', [booking.id, driverId],
  );
  assert.equal(rows[0]!.state, 'OFFERED');
});

test('a driver can sign in, see their offered job, accept it, and run the trip through to completion', async () => {
  const { booking, driverId } = await bookASeat();
  const phone = await setDriverProfile(driverId);
  const cookie = await driverCookie(driverId, phone);

  const jobs = await request(app.getHttpServer()).get('/v1/driver/jobs').set('Cookie', cookie);
  assert.equal(jobs.status, 200);
  assert.ok(jobs.body.some((job: { id: string }) => job.id === booking.id));

  const accept = await request(app.getHttpServer())
    .post(`/v1/driver/jobs/${booking.id}/events`).set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'ACCEPT' });
  assert.equal(accept.status, 201);

  // STARTED only moves a CONFIRMED booking to IN_PROGRESS -- this booking is still HELD (unpaid),
  // so confirm it directly here to exercise the real state transition.
  await pool.query("UPDATE bookings SET status = 'CONFIRMED' WHERE id = $1", [booking.id]);

  const arrived = await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`)
    .set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'ARRIVED', clientEventId: randomUUID() });
  assert.equal(arrived.status, 201);

  const started = await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`)
    .set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'STARTED', clientEventId: randomUUID(), odometer: 10234 });
  assert.equal(started.status, 201);
  const { rows: [inProgress] } = await pool.query<{ status: string }>('SELECT status FROM bookings WHERE id = $1', [booking.id]);
  assert.equal(inProgress!.status, 'IN_PROGRESS');

  const ended = await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`)
    .set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'ENDED', clientEventId: randomUUID(), odometer: 10260 });
  assert.equal(ended.status, 201);
  const { rows: [completed] } = await pool.query<{ status: string }>('SELECT status FROM bookings WHERE id = $1', [booking.id]);
  assert.equal(completed!.status, 'COMPLETED');

  const staff = await staffCookie();
  const history = await request(app.getHttpServer()).get(`/v1/ops/bookings/${booking.id}/trip-events`).set('Cookie', staff);
  assert.equal(history.status, 200);
  assert.equal(history.body.length, 3);
  assert.deepEqual(history.body.map((event: { eventType: string }) => event.eventType), ['ARRIVED', 'STARTED', 'ENDED']);
});

test('retrying the same trip event with the same clientEventId does not record it twice', async () => {
  const { booking, driverId } = await bookASeat();
  const phone = await setDriverProfile(driverId);
  const cookie = await driverCookie(driverId, phone);
  await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`).set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'ACCEPT' });

  const clientEventId = randomUUID();
  await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`)
    .set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'ARRIVED', clientEventId });
  await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`)
    .set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'ARRIVED', clientEventId });

  const { rows } = await pool.query('SELECT count(*) AS count FROM trip_events WHERE booking_id = $1 AND client_event_id = $2',
    [booking.id, clientEventId]);
  assert.equal(rows[0]!.count, '1');
});

test('a driver cannot act on a job that is not theirs', async () => {
  const { booking } = await bookASeat();
  const otherRoute = await insertRoute(pool);
  const otherPhone = await setDriverProfile(otherRoute.driverId, 'Other Driver');
  const otherCookie = await driverCookie(otherRoute.driverId, otherPhone);

  const response = await request(app.getHttpServer())
    .post(`/v1/driver/jobs/${booking.id}/events`).set('Origin', ORIGIN).set('Cookie', otherCookie).send({ action: 'ACCEPT' });
  assert.equal(response.status, 401);
});

test('a decline frees the booking for dispatcher substitution to a different driver', async () => {
  const { booking, driverId } = await bookASeat();
  const phone = await setDriverProfile(driverId);
  const cookie = await driverCookie(driverId, phone);

  const decline = await request(app.getHttpServer())
    .post(`/v1/driver/jobs/${booking.id}/events`).set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'DECLINE' });
  assert.equal(decline.status, 201);

  const { rows: [declined] } = await pool.query('SELECT state FROM assignments WHERE booking_id = $1 AND resource_id = $2',
    [booking.id, driverId]);
  assert.equal(declined!.state, 'DECLINED');

  // A fresh driver resource for the same branch is available to substitute in.
  const { rows: [newDriver] } = await pool.query<{ id: string }>(
    "INSERT INTO resources (kind, branch, eligible_until) VALUES ('driver', 'dhaka', now() + interval '1 year') RETURNING id",
  );
  await setDriverProfile(newDriver!.id, 'Substitute Driver');
  const staff = await staffCookie();

  const substituted = await request(app.getHttpServer())
    .post(`/v1/ops/bookings/${booking.id}/assignments`).set('Origin', ORIGIN).set('Cookie', staff)
    .send({ resourceId: newDriver!.id });
  assert.equal(substituted.status, 201);
  assert.equal(substituted.body.driverResourceId, newDriver!.id);

  const history = await request(app.getHttpServer()).get(`/v1/ops/bookings/${booking.id}/assignments`).set('Cookie', staff);
  assert.equal(history.status, 200);
  assert.equal(history.body[0].state, 'OFFERED');
  assert.equal(history.body[0].resourceId, newDriver!.id);
  assert.equal(history.body.find((row: { resourceId: string }) => row.resourceId === driverId).state, 'RELEASED');

  const { rows: activeDriverReservation } = await pool.query(
    "SELECT resource_id FROM resource_reservations WHERE booking_id = $1 AND resource_type = 'driver' AND active", [booking.id],
  );
  assert.equal(activeDriverReservation.length, 1);
  assert.equal(activeDriverReservation[0]!.resource_id, newDriver!.id);
});

test('ops staff can resolve a reported incident, and only once', async () => {
  const { booking, driverId } = await bookASeat();
  const phone = await setDriverProfile(driverId);
  const cookie = await driverCookie(driverId, phone);
  await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`).set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'ACCEPT' });

  const incident = await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`)
    .set('Origin', ORIGIN).set('Cookie', cookie)
    .send({ action: 'INCIDENT', clientEventId: randomUUID(), severity: 'HIGH', notes: 'Flat tyre' });
  assert.equal(incident.status, 201);

  const staff = await staffCookie();
  const { rows: [tripEvent] } = await pool.query<{ id: string }>(
    "SELECT id FROM trip_events WHERE booking_id = $1 AND event_type = 'INCIDENT'", [booking.id],
  );

  const resolve = await request(app.getHttpServer())
    .post(`/v1/ops/bookings/${booking.id}/trip-events/${tripEvent!.id}/resolution`).set('Origin', ORIGIN).set('Cookie', staff).send({});
  assert.equal(resolve.status, 201);

  const listed = await request(app.getHttpServer()).get(`/v1/ops/bookings/${booking.id}/trip-events`).set('Cookie', staff);
  const resolved = listed.body.find((row: { id: string }) => row.id === tripEvent!.id);
  assert.ok(resolved.resolvedAt);

  const again = await request(app.getHttpServer())
    .post(`/v1/ops/bookings/${booking.id}/trip-events/${tripEvent!.id}/resolution`).set('Origin', ORIGIN).set('Cookie', staff).send({});
  assert.equal(again.status, 404);
});

test('rejects resolving a non-incident trip event', async () => {
  const { booking, driverId } = await bookASeat();
  const phone = await setDriverProfile(driverId);
  const cookie = await driverCookie(driverId, phone);
  await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`).set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'ACCEPT' });
  await request(app.getHttpServer()).post(`/v1/driver/jobs/${booking.id}/events`)
    .set('Origin', ORIGIN).set('Cookie', cookie).send({ action: 'ARRIVED', clientEventId: randomUUID() });

  const staff = await staffCookie();
  const { rows: [tripEvent] } = await pool.query<{ id: string }>(
    "SELECT id FROM trip_events WHERE booking_id = $1 AND event_type = 'ARRIVED'", [booking.id],
  );
  const resolve = await request(app.getHttpServer())
    .post(`/v1/ops/bookings/${booking.id}/trip-events/${tripEvent!.id}/resolution`).set('Origin', ORIGIN).set('Cookie', staff).send({});
  assert.equal(resolve.status, 404);
});
