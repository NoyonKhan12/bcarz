import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { hashPassword, isValidStaffEmail, staffTokenFrom, verifyPassword } from './identity/staff-auth.ts';

test('hashes passwords into versioned scrypt records and verifies them', async () => {
  const stored = await hashPassword('correct horse battery staple');
  const parts = stored.split('$');
  assert.equal(parts[0], 'scrypt');
  assert.deepEqual(parts.slice(1, 4), ['16384', '8', '1']);
  assert.ok(Buffer.from(parts[4], 'base64').length >= 8);
  assert.equal(await verifyPassword('correct horse battery staple', stored), true);
  assert.equal(await verifyPassword('correct horse battery staple ', stored), false);
  assert.equal(await verifyPassword('', stored), false);
});

test('accepts equivalent Unicode spellings of the same password', async () => {
  const stored = await hashPassword('কাফে-password-1A');
  assert.equal(await verifyPassword('কাফে-password-1A', stored), true);
});

test('rejects stored hashes outside the accepted scrypt envelope', async () => {
  const salt = Buffer.alloc(16, 7).toString('base64');
  const key = Buffer.alloc(64, 9).toString('base64');
  assert.equal(await verifyPassword('anything', await hashPassword('x')), false);
  assert.equal(await verifyPassword('anything', `scrypt$1024$8$1$${salt}$${key}`), false);
  assert.equal(await verifyPassword('anything', `scrypt$8388608$8$1$${salt}$${key}`), false);
  assert.equal(await verifyPassword('anything', `scrypt$16384$2$1$${salt}$${key}`), false);
  assert.equal(await verifyPassword('anything', `scrypt$16384$8$1$${Buffer.alloc(4).toString('base64')}$${key}`), false);
  assert.equal(await verifyPassword('anything', `scrypt$16384$8$1$${salt}$${Buffer.alloc(8).toString('base64')}`), false);
  assert.equal(await verifyPassword('anything', `bcrypt$16384$8$1$${salt}$${key}`), false);
  assert.equal(await verifyPassword('anything', 'garbage'), false);
});

test('validates staff email addresses', () => {
  assert.equal(isValidStaffEmail('ops@bcarz.local'), true);
  assert.equal(isValidStaffEmail('a'.repeat(60) + '@bcarz.com.bd'), true);
  assert.equal(isValidStaffEmail('ops@'), false);
  assert.equal(isValidStaffEmail('@bcarz.local'), false);
  assert.equal(isValidStaffEmail('ops bcarz.local'), false);
  assert.equal(isValidStaffEmail('a'.repeat(250) + '@bcarz.local'), false);
});

test('reads the staff session token from the request cookie header', () => {
  const token = 'a'.repeat(64);
  assert.equal(staffTokenFrom(`other=1; bcarz_staff_session=${token}`), token);
  assert.equal(staffTokenFrom(`bcarz_staff_session=${token}`), token);
  assert.equal(staffTokenFrom('bcarz_session=zzz'), undefined);
  assert.equal(staffTokenFrom(undefined), undefined);
});
