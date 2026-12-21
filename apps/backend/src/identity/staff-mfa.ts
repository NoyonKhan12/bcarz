import { createHash, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { generateTotpSecret, totpUri, verifyTotp } from './totp.js';

const recoveryCodeHash = (code: string) => createHash('sha256').update(code).digest('hex');

function generateRecoveryCodes(count = 8): string[] {
  return Array.from({ length: count }, () => randomBytes(5).toString('hex'));
}

export async function mfaStatus(pool: Pool, staffId: string): Promise<'NONE' | 'PENDING' | 'ACTIVE'> {
  const { rows: [row] } = await pool.query<{ confirmed_at: Date | null }>(
    'SELECT confirmed_at FROM staff_mfa WHERE staff_id = $1', [staffId],
  );
  if (!row) return 'NONE';
  return row.confirmed_at ? 'ACTIVE' : 'PENDING';
}

/** Starts (or restarts) enrollment, returning the secret, its otpauth URI, and one-time recovery codes. */
export async function enrollMfa(pool: Pool, staffId: string, accountEmail: string) {
  const secret = generateTotpSecret();
  const recoveryCodes = generateRecoveryCodes();
  await pool.query(`
    INSERT INTO staff_mfa (staff_id, secret, recovery_code_hashes, confirmed_at)
    VALUES ($1, $2, $3, NULL)
    ON CONFLICT (staff_id) DO UPDATE SET secret = $2, recovery_code_hashes = $3, confirmed_at = NULL
  `, [staffId, secret, recoveryCodes.map(recoveryCodeHash)]);
  return { secret, otpauthUri: totpUri(secret, accountEmail), recoveryCodes };
}

/** Activates a pending enrollment once the staff member proves they configured their authenticator app. */
export async function confirmMfa(pool: Pool, staffId: string, code: string): Promise<boolean> {
  const { rows: [row] } = await pool.query<{ secret: string }>(
    'SELECT secret FROM staff_mfa WHERE staff_id = $1 AND confirmed_at IS NULL', [staffId],
  );
  if (!row || !verifyTotp(row.secret, code)) return false;
  await pool.query('UPDATE staff_mfa SET confirmed_at = now() WHERE staff_id = $1', [staffId]);
  return true;
}

export async function disableMfa(pool: Pool, staffId: string): Promise<void> {
  await pool.query('DELETE FROM staff_mfa WHERE staff_id = $1', [staffId]);
}

/** Issues a short-lived, single-use challenge once a password check has passed for an MFA-enabled account. */
export async function createMfaChallenge(pool: Pool, staffId: string): Promise<string> {
  const token = randomBytes(32).toString('hex');
  await pool.query(
    `INSERT INTO staff_mfa_challenges (token_hash, staff_id, expires_at) VALUES ($1, $2, now() + interval '5 minutes')`,
    [recoveryCodeHash(token), staffId],
  );
  return token;
}

/**
 * Verifies a login-time MFA challenge with either a TOTP code or a single-use recovery code.
 * The challenge is always consumed (deleted) once matched, win or lose, to prevent replay.
 */
export async function verifyMfaChallenge(pool: Pool, challengeToken: string, code: string): Promise<string | undefined> {
  const { rows: [challenge] } = await pool.query<{ staff_id: string }>(
    'DELETE FROM staff_mfa_challenges WHERE token_hash = $1 AND expires_at > now() RETURNING staff_id',
    [recoveryCodeHash(challengeToken)],
  );
  if (!challenge) return undefined;
  const { rows: [mfa] } = await pool.query<{ secret: string; recovery_code_hashes: string[] }>(
    'SELECT secret, recovery_code_hashes FROM staff_mfa WHERE staff_id = $1 AND confirmed_at IS NOT NULL', [challenge.staff_id],
  );
  if (!mfa) return undefined;
  if (verifyTotp(mfa.secret, code)) return challenge.staff_id;
  const hash = recoveryCodeHash(code.trim().toLowerCase());
  if (!mfa.recovery_code_hashes.includes(hash)) return undefined;
  await pool.query(
    'UPDATE staff_mfa SET recovery_code_hashes = array_remove(recovery_code_hashes, $2) WHERE staff_id = $1',
    [challenge.staff_id, hash],
  );
  return challenge.staff_id;
}
