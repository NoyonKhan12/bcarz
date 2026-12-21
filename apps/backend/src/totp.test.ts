import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { base32Encode, generateTotpSecret, totpAt, totpUri, verifyTotp } from './identity/totp.ts';

// RFC 6238 Appendix B, SHA1 test vector at Unix time 59: the 8-digit TOTP is 94287082.
// Our implementation truncates to 6 digits, which (since 10^6 divides 10^8) is just the last 6 digits.
const rfcSecret = base32Encode(Buffer.from('12345678901234567890', 'ascii'));

test('matches the RFC 6238 SHA1 test vector truncated to 6 digits', () => {
  assert.equal(totpAt(rfcSecret, 59_000), '287082');
});

test('verifies a code within the drift window and rejects it outside that window', () => {
  assert.equal(verifyTotp(rfcSecret, '287082', 59_000), true);
  assert.equal(verifyTotp(rfcSecret, '287082', 59_000 + 30_000), true);
  assert.equal(verifyTotp(rfcSecret, '287082', 59_000 + 90_000), false);
  assert.equal(verifyTotp(rfcSecret, '000000', 59_000), false);
  assert.equal(verifyTotp(rfcSecret, 'abcdef', 59_000), false);
});

test('generates a usable random secret and a well-formed otpauth URI', () => {
  const secret = generateTotpSecret();
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.notEqual(secret, generateTotpSecret());
  const uri = totpUri(secret, 'ops@bcarz.local');
  assert.match(uri, /^otpauth:\/\/totp\/bCarz%3Aops%40bcarz\.local\?/);
  assert.ok(uri.includes(`secret=${secret}`));
  assert.ok(uri.includes('algorithm=SHA1'));
});
