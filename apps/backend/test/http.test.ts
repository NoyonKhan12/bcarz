import { strict as assert } from 'node:assert';
import { after, before, test } from 'node:test';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { hashPassword } from '../src/identity/staff-auth.js';
import { createTestApp, cookieValue } from './support/http.js';
import { insertRoute, insertQuote, testPhone, testPool } from './support/fixtures.js';

const ORIGIN = process.env.PUBLIC_ORIGIN!;
const pool = testPool();
let app: INestApplication;

before(async () => { app = await createTestApp(); });
after(async () => { await app.close(); await pool.end(); });

test('rejects a state-changing request whose Origin does not match PUBLIC_ORIGIN', async () => {
  const response = await request(app.getHttpServer())
    .post('/v1/customer-inquiries')
    .set('Origin', 'https://evil.example')
    .send({});
  assert.equal(response.status, 403);
});

test('rejects staff login for a disabled account', async () => {
  const email = `disabled-${Date.now()}@bcarz.local`;
  const hash = await hashPassword('correct horse battery staple');
  await pool.query(
    `INSERT INTO staff_users (email, full_name, password_hash, role, enabled)
     VALUES ($1, 'Disabled Staffer', $2, 'STAFF', false)`,
    [email, hash],
  );
  const response = await request(app.getHttpServer())
    .post('/v1/ops/auth/login')
    .set('Origin', ORIGIN)
    .send({ email, password: 'correct horse battery staple' });
  assert.equal(response.status, 401);
});

test('a customer can verify, complete their profile, hold a booking, and cancel it', async () => {
  const route = await insertRoute(pool);
  const phone = testPhone();

  const challenge = await request(app.getHttpServer())
    .post('/v1/auth/phone/challenges').set('Origin', ORIGIN).send({ phone });
  assert.equal(challenge.status, 201);
  const demoCode = challenge.body.demoCode;
  assert.match(demoCode, /^\d{6}$/);

  const verify = await request(app.getHttpServer())
    .post('/v1/auth/phone/verification').set('Origin', ORIGIN).send({ phone, code: demoCode });
  assert.equal(verify.status, 201);
  assert.equal(verify.body.profileRequired, true);
  const sessionToken = cookieValue(verify.headers, 'bcarz_session');
  assert.ok(sessionToken);
  const cookie = `bcarz_session=${sessionToken}`;

  const profile = await request(app.getHttpServer())
    .post('/v1/auth/profile').set('Origin', ORIGIN).set('Cookie', cookie).send({ fullName: 'Test Customer' });
  assert.equal(profile.status, 201);
  assert.equal(profile.body.profileRequired, false);

  const { rows: [customer] } = await pool.query<{ id: string }>('SELECT id FROM customers WHERE phone = $1', [phone]);
  const quoteId = await insertQuote(pool, customer!.id, route.rateId);

  const hold = await request(app.getHttpServer())
    .post('/v1/bookings').set('Origin', ORIGIN).set('Cookie', cookie).send({ quoteId });
  assert.equal(hold.status, 201);
  assert.equal(hold.body.status, 'HELD');

  const cancel = await request(app.getHttpServer())
    .post(`/v1/bookings/${hold.body.id}/cancellations`).set('Origin', ORIGIN).set('Cookie', cookie).send({});
  assert.equal(cancel.status, 201);
  assert.equal(cancel.body.status, 'CANCELLED');
});
