import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createTestApp, cookieValue } from './support/http.js';
import { insertQuote, insertRoute, testPhone, testPool } from './support/fixtures.js';

const ORIGIN = process.env.PUBLIC_ORIGIN!;
const pool = testPool();
let app: INestApplication;

before(async () => { app = await createTestApp(); });
after(async () => { await app.close(); await pool.end(); });

async function signedInCookie() {
  const phone = testPhone();
  const challenge = await request(app.getHttpServer()).post('/v1/auth/phone/challenges').set('Origin', ORIGIN).send({ phone });
  const verify = await request(app.getHttpServer())
    .post('/v1/auth/phone/verification').set('Origin', ORIGIN).send({ phone, code: challenge.body.demoCode });
  const sessionToken = cookieValue(verify.headers, 'bcarz_session');
  const cookie = `bcarz_session=${sessionToken}`;
  await request(app.getHttpServer()).post('/v1/auth/profile').set('Origin', ORIGIN).set('Cookie', cookie).send({ fullName: 'Test Customer' });
  return { cookie, phone };
}

test('replays the original quote for a repeated idempotency key with the same body', async () => {
  // 'district-dhaka'/'district-gazipur' are real map-zone ids (districtMapZones), required for
  // checkout.ts quote()'s tripLocation validation to accept the pickup/dropoff addresses.
  const route = await insertRoute(pool, { service: 'interdistrict', pickupZone: 'district-dhaka', destinationZone: 'district-gazipur' });
  const { cookie } = await signedInCookie();
  const body = {
    service: route.service, pickup: route.pickupZone, destination: route.destinationZone, vehicleClass: route.vehicleClass,
    at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    pickupLocation: { address: 'Gulshan 1, Dhaka' }, dropoffLocation: { address: 'Gazipur Chowrasta' },
    idempotencyKey: randomUUID(),
  };

  const first = await request(app.getHttpServer()).post('/v1/quotes').set('Origin', ORIGIN).set('Cookie', cookie).send(body);
  assert.equal(first.status, 201);

  const replay = await request(app.getHttpServer()).post('/v1/quotes').set('Origin', ORIGIN).set('Cookie', cookie).send(body);
  assert.equal(replay.status, 201);
  assert.equal(replay.body.id, first.body.id);

  const { rows } = await pool.query('SELECT count(*) AS count FROM quotes WHERE id = $1', [first.body.id]);
  assert.equal(rows[0].count, '1');
});

test('rejects a reused idempotency key sent with a different body', async () => {
  const route = await insertRoute(pool, { service: 'interdistrict', pickupZone: 'district-dhaka', destinationZone: 'district-gazipur' });
  const { cookie } = await signedInCookie();
  const key = randomUUID();
  const base = {
    service: route.service, pickup: route.pickupZone, destination: route.destinationZone, vehicleClass: route.vehicleClass,
    at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    pickupLocation: { address: 'Gulshan 1, Dhaka' }, dropoffLocation: { address: 'Gazipur Chowrasta' },
  };

  const first = await request(app.getHttpServer()).post('/v1/quotes').set('Origin', ORIGIN).set('Cookie', cookie)
    .send({ ...base, idempotencyKey: key });
  assert.equal(first.status, 201);

  const conflicting = await request(app.getHttpServer()).post('/v1/quotes').set('Origin', ORIGIN).set('Cookie', cookie)
    .send({ ...base, dropoffLocation: { address: 'A different drop-off address' }, idempotencyKey: key });
  assert.equal(conflicting.status, 409);
});

test('replays the original booking for a repeated idempotency key with the same body', async () => {
  const route = await insertRoute(pool);
  const { cookie, phone } = await signedInCookie();
  const { rows: [customer] } = await pool.query<{ id: string }>('SELECT id FROM customers WHERE phone = $1', [phone]);
  const quoteId = await insertQuote(pool, customer!.id, route.rateId);
  const key = randomUUID();

  const first = await request(app.getHttpServer()).post('/v1/bookings').set('Origin', ORIGIN).set('Cookie', cookie)
    .send({ quoteId, idempotencyKey: key });
  assert.equal(first.status, 201);
  assert.equal(first.body.status, 'HELD');

  const replay = await request(app.getHttpServer()).post('/v1/bookings').set('Origin', ORIGIN).set('Cookie', cookie)
    .send({ quoteId, idempotencyKey: key });
  assert.equal(replay.status, 201);
  assert.equal(replay.body.id, first.body.id);

  const { rows } = await pool.query('SELECT count(*) AS count FROM bookings WHERE quote_id = $1', [quoteId]);
  assert.equal(rows[0].count, '1');
});

test('rejects a reused booking idempotency key sent with a different quote', async () => {
  const route = await insertRoute(pool);
  const { cookie, phone } = await signedInCookie();
  const { rows: [customer] } = await pool.query<{ id: string }>('SELECT id FROM customers WHERE phone = $1', [phone]);
  const firstQuoteId = await insertQuote(pool, customer!.id, route.rateId);
  const secondQuoteId = await insertQuote(pool, customer!.id, route.rateId);
  const key = randomUUID();

  const first = await request(app.getHttpServer()).post('/v1/bookings').set('Origin', ORIGIN).set('Cookie', cookie)
    .send({ quoteId: firstQuoteId, idempotencyKey: key });
  assert.equal(first.status, 201);

  const conflicting = await request(app.getHttpServer()).post('/v1/bookings').set('Origin', ORIGIN).set('Cookie', cookie)
    .send({ quoteId: secondQuoteId, idempotencyKey: key });
  assert.equal(conflicting.status, 409);
});
