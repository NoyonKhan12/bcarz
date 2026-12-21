import { strict as assert } from 'node:assert';
import { after, before, test } from 'node:test';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { hashPassword } from '../src/identity/staff-auth.js';
import { totpAt } from '../src/identity/totp.js';
import { createTestApp, cookieValue } from './support/http.js';
import { testPool } from './support/fixtures.js';

const ORIGIN = process.env.PUBLIC_ORIGIN!;
const pool = testPool();
let app: INestApplication;

before(async () => { app = await createTestApp(); });
after(async () => { await app.close(); await pool.end(); });

async function createStaff(role: 'ADMIN' | 'STAFF' = 'STAFF') {
  const email = `staff-${Date.now()}-${Math.random().toString(36).slice(2)}@bcarz.local`;
  const password = 'correct horse battery staple';
  await pool.query(
    `INSERT INTO staff_users (email, full_name, password_hash, role) VALUES ($1, 'Test Staffer', $2, $3)`,
    [email, await hashPassword(password), role],
  );
  return { email, password };
}

async function login(email: string, password: string) {
  return request(app.getHttpServer()).post('/v1/ops/auth/login').set('Origin', ORIGIN).send({ email, password });
}

test('a staff member can enroll TOTP MFA, confirm it, and log in with a code', async () => {
  const { email, password } = await createStaff();
  const first = await login(email, password);
  assert.equal(first.status, 200);
  const sessionCookie = `bcarz_staff_session=${cookieValue(first.headers, 'bcarz_staff_session')}`;

  const enroll = await request(app.getHttpServer())
    .post('/v1/ops/auth/mfa/enroll').set('Origin', ORIGIN).set('Cookie', sessionCookie).send({});
  assert.equal(enroll.status, 201);
  const { secret, recoveryCodes } = enroll.body;
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.equal(recoveryCodes.length, 8);

  const confirm = await request(app.getHttpServer())
    .post('/v1/ops/auth/mfa/confirm').set('Origin', ORIGIN).set('Cookie', sessionCookie).send({ code: totpAt(secret, Date.now()) });
  assert.equal(confirm.status, 201);
  assert.equal(confirm.body.confirmed, true);

  const second = await login(email, password);
  assert.equal(second.status, 200);
  assert.equal(second.body.mfaRequired, true);
  assert.ok(second.body.challengeToken);
  assert.equal(cookieValue(second.headers, 'bcarz_staff_session'), undefined);

  const verified = await request(app.getHttpServer())
    .post('/v1/ops/auth/mfa/verification').set('Origin', ORIGIN)
    .send({ challengeToken: second.body.challengeToken, code: totpAt(secret, Date.now()) });
  assert.equal(verified.status, 200);
  assert.equal(verified.body.email, email);
  const mfaSessionCookie = `bcarz_staff_session=${cookieValue(verified.headers, 'bcarz_staff_session')}`;

  const session = await request(app.getHttpServer()).get('/v1/ops/auth/session').set('Cookie', mfaSessionCookie);
  assert.equal(session.body.mfaStatus, 'ACTIVE');
});

test('a single-use recovery code completes login and cannot be reused', async () => {
  const { email, password } = await createStaff();
  const loggedIn = await login(email, password);
  const sessionCookie = `bcarz_staff_session=${cookieValue(loggedIn.headers, 'bcarz_staff_session')}`;
  const enroll = await request(app.getHttpServer())
    .post('/v1/ops/auth/mfa/enroll').set('Origin', ORIGIN).set('Cookie', sessionCookie).send({});
  const recoveryCode = enroll.body.recoveryCodes[0];
  await request(app.getHttpServer())
    .post('/v1/ops/auth/mfa/confirm').set('Origin', ORIGIN).set('Cookie', sessionCookie)
    .send({ code: totpAt(enroll.body.secret, Date.now()) });

  const challenge = (await login(email, password)).body.challengeToken;
  const firstUse = await request(app.getHttpServer())
    .post('/v1/ops/auth/mfa/verification').set('Origin', ORIGIN).send({ challengeToken: challenge, code: recoveryCode });
  assert.equal(firstUse.status, 200);

  const secondChallenge = (await login(email, password)).body.challengeToken;
  const reuse = await request(app.getHttpServer())
    .post('/v1/ops/auth/mfa/verification').set('Origin', ORIGIN).send({ challengeToken: secondChallenge, code: recoveryCode });
  assert.equal(reuse.status, 401);
});

test('locks an account out after repeated failed logins, even with the correct password', async () => {
  const { email, password } = await createStaff();
  for (let attempt = 0; attempt < 4; attempt++) {
    const failed = await login(email, 'wrong password');
    assert.equal(failed.status, 401);
  }
  const lockingFailure = await login(email, 'wrong password');
  assert.equal(lockingFailure.status, 401);

  const lockedOut = await login(email, password);
  assert.equal(lockedOut.status, 401);
});
