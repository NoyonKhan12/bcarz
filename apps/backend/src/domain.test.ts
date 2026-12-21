import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { normalizePhone, splitFare } from './domain.ts';

test('normalizes local, international, and Bangla phone numbers', () => {
  for (const phone of ['01712345678', '+8801712345678', '8801712345678', '০১৭ ১২৩৪৫৬৭৮']) {
    assert.equal(normalizePhone(phone), '+8801712345678');
  }
  assert.throws(() => normalizePhone('0171234567'), /INVALID_PHONE/);
});

test('splits BDT fares in exact integer paisa', () => {
  assert.deepEqual(splitFare(500000n, 3000), { total: '500000', advance: '150000', balance: '350000' });
  assert.deepEqual(splitFare(5n, 5000), { total: '5', advance: '3', balance: '2' });
  assert.equal(splitFare(9007199254740993n, 10000).balance, '0');
  assert.throws(() => splitFare(1n, 10001), /INVALID_FARE/);
});
