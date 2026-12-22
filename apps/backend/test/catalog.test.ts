import { strict as assert } from 'node:assert';
import { after, before, test } from 'node:test';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { hashPassword } from '../src/identity/staff-auth.js';
import { reserveQuote } from '../src/reservations.js';
import { createTestApp, cookieValue } from './support/http.js';
import { insertCustomer, insertQuote, insertRoute, testPool } from './support/fixtures.js';

const ORIGIN = process.env.PUBLIC_ORIGIN!;
const pool = testPool();
let app: INestApplication;
let staffCookie: string;

before(async () => {
  app = await createTestApp();
  const email = `catalog-${Date.now()}@bcarz.local`;
  const password = 'correct horse battery staple';
  await pool.query(
    `INSERT INTO staff_users (email, full_name, password_hash, role) VALUES ($1, 'Catalog Admin', $2, 'ADMIN')`,
    [email, await hashPassword(password)],
  );
  const login = await request(app.getHttpServer()).post('/v1/ops/auth/login').set('Origin', ORIGIN).send({ email, password });
  staffCookie = `bcarz_staff_session=${cookieValue(login.headers, 'bcarz_staff_session')}`;
});
after(async () => { await app.close(); await pool.end(); });

test('sets a driver profile and it appears on the fleet list and a booking assignment', async () => {
  // reserveQuote's driver allocation is not scoped to a route (any enabled driver qualifies), so with
  // many driver fixtures from other test files in the shared dev database, don't assume route.driverId
  // is the one actually assigned — look up whichever resource really got reserved for this booking.
  const route = await insertRoute(pool);
  const customerId = await insertCustomer(pool);
  const quoteId = await insertQuote(pool, customerId, route.rateId);
  const booking = await reserveQuote(pool, customerId, quoteId);
  const { rows: [assigned] } = await pool.query<{ resource_id: string }>(
    `SELECT resource_id FROM resource_reservations WHERE booking_id = $1 AND resource_type = 'driver' AND active`,
    [booking.id],
  );

  const setProfile = await request(app.getHttpServer())
    .post(`/v1/ops/fleet/${assigned.resource_id}/driver-profile`).set('Origin', ORIGIN).set('Cookie', staffCookie)
    .send({ name: 'Rafiq Islam', phone: '01712345678', photoKey: 'https://example.com/rafiq.jpg' });
  assert.equal(setProfile.status, 201);
  assert.equal(setProfile.body.phone, '+8801712345678');
  assert.equal(setProfile.body.photoKey, 'https://example.com/rafiq.jpg');

  const fleet = await request(app.getHttpServer()).get('/v1/ops/fleet').set('Cookie', staffCookie);
  const driverRow = fleet.body.find((row: { id: string }) => row.id === assigned.resource_id);
  assert.equal(driverRow.driverName, 'Rafiq Islam');
  assert.equal(driverRow.driverPhotoKey, 'https://example.com/rafiq.jpg');

  const { rows: [assignment] } = await pool.query<{ name: string; phone: string }>(`
    SELECT driver.name, driver.phone FROM resource_reservations reservation
    JOIN driver_profiles driver ON driver.resource_id = reservation.resource_id
    WHERE reservation.booking_id = $1 AND reservation.resource_type = 'driver'
  `, [booking.id]);
  assert.equal(assignment.name, 'Rafiq Islam');
});

test('rejects a driver profile on a resource that is actually a vehicle', async () => {
  const route = await insertRoute(pool);
  const response = await request(app.getHttpServer())
    .post(`/v1/ops/fleet/${route.vehicleId}/driver-profile`).set('Origin', ORIGIN).set('Cookie', staffCookie)
    .send({ name: 'Rafiq Islam', phone: '01712345678' });
  assert.equal(response.status, 404);
});

test('schedules a maintenance window that blocks the vehicle for that time but not outside it', async () => {
  const route = await insertRoute(pool);
  const pickupAt = new Date(Date.now() + 6 * 60 * 60 * 1000);

  const maintenanceStart = new Date(pickupAt.getTime() - 30 * 60 * 1000).toISOString();
  const maintenanceEnd = new Date(pickupAt.getTime() + 30 * 60 * 1000).toISOString();
  const scheduled = await request(app.getHttpServer())
    .post(`/v1/ops/fleet/${route.vehicleId}/maintenance`).set('Origin', ORIGIN).set('Cookie', staffCookie)
    .send({ startAt: maintenanceStart, endAt: maintenanceEnd, reason: 'Scheduled service' });
  assert.equal(scheduled.status, 201);

  const customerDuring = await insertCustomer(pool);
  const quoteDuring = await insertQuote(pool, customerDuring, route.rateId, { pickupAt });
  await assert.rejects(reserveQuote(pool, customerDuring, quoteDuring), /AVAILABILITY_CHANGED/);

  const outsidePickup = new Date(pickupAt.getTime() + 3 * 60 * 60 * 1000);
  const customerAfter = await insertCustomer(pool);
  const quoteAfter = await insertQuote(pool, customerAfter, route.rateId, { pickupAt: outsidePickup });
  const booking = await reserveQuote(pool, customerAfter, quoteAfter);
  assert.equal(booking.status, 'HELD');

  const list = await request(app.getHttpServer()).get(`/v1/ops/fleet/${route.vehicleId}/maintenance`).set('Cookie', staffCookie);
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].reason, 'Scheduled service');

  const release = await request(app.getHttpServer())
    .post(`/v1/ops/fleet/maintenance/${list.body[0].id}/release`).set('Origin', ORIGIN).set('Cookie', staffCookie).send({});
  assert.equal(release.status, 201);

  const customerNowFree = await insertCustomer(pool);
  const quoteNowFree = await insertQuote(pool, customerNowFree, route.rateId, { pickupAt });
  const freedBooking = await reserveQuote(pool, customerNowFree, quoteNowFree);
  assert.equal(freedBooking.status, 'HELD');
});
