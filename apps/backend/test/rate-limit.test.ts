import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { checkRateLimit } from '../src/rate-limit.js';
import { testPool } from './support/fixtures.js';

const pool = testPool();
after(() => pool.end());

test('allows up to the limit within the window, then rejects, then resets once the window passes', async () => {
  const scope = 'test-scope';
  const key = randomUUID();

  assert.equal(await checkRateLimit(pool, scope, key, 2, 3600), true);
  assert.equal(await checkRateLimit(pool, scope, key, 2, 3600), true);
  assert.equal(await checkRateLimit(pool, scope, key, 2, 3600), false);
  assert.equal(await checkRateLimit(pool, scope, key, 2, 3600), false);

  // Simulate the window having elapsed instead of waiting for it in real time.
  await pool.query('UPDATE request_throttles SET window_at = now() - interval \'2 hours\' WHERE scope = $1 AND key = $2', [scope, key]);
  assert.equal(await checkRateLimit(pool, scope, key, 2, 3600), true);
});

test('tracks separate scopes and keys independently', async () => {
  const keyA = randomUUID();
  const keyB = randomUUID();
  assert.equal(await checkRateLimit(pool, 'scope-a', keyA, 1, 3600), true);
  assert.equal(await checkRateLimit(pool, 'scope-a', keyA, 1, 3600), false);
  assert.equal(await checkRateLimit(pool, 'scope-b', keyA, 1, 3600), true);
  assert.equal(await checkRateLimit(pool, 'scope-a', keyB, 1, 3600), true);
});
