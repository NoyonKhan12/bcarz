import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { promisify } from 'node:util';
import { UnauthorizedException } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';

type ScryptFn = (password: string, salt: Buffer, keylen: number, options: ScryptOptions) => Promise<Buffer>;
const scrypt = promisify(scryptCallback) as unknown as ScryptFn;
const parameters = { N: 16384, r: 8, p: 1, keyLength: 64 } as const;
const emailPattern = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export type StaffRole = 'ADMIN' | 'STAFF';
export type StaffIdentity = { id: string; email: string; fullName: string; role: StaffRole };

/** A hash of an unpredictable password, used to equalise failed lookups. */
export const absentHash = await hashPassword(randomBytes(32).toString('base64'));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, parameters.keyLength, parameters);
  return `scrypt$${parameters.N}$${parameters.r}$${parameters.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [n, r, p, salt, expected] = parts.slice(1);
  const cost = { N: Number(n), r: Number(r), p: Number(p) };
  if (!Number.isInteger(cost.N) || !Number.isInteger(cost.r) || !Number.isInteger(cost.p) ||
      cost.N < 16384 || cost.N > 4194304 || cost.r < 8 || cost.r > 64 || cost.p < 1 || cost.p > 8) return false;
  const saltKey = Buffer.from(salt, 'base64');
  const expectedKey = Buffer.from(expected, 'base64');
  if (saltKey.length < 8 || expectedKey.length < 32) return false;
  const actual = await scrypt(password.normalize('NFKC'), saltKey, expectedKey.length, cost);
  return actual.length === expectedKey.length && timingSafeEqual(actual, expectedKey);
}

export function isValidStaffEmail(email: string): boolean {
  return email.length >= 3 && email.length <= 254 && emailPattern.test(email);
}

export function staffEmail(input: unknown): string {
  const email = typeof input === 'string' ? input.trim().toLowerCase() : '';
  if (!isValidStaffEmail(email)) throw new UnauthorizedException('INVALID_CREDENTIALS');
  return email;
}

/** Reads the staff session token out of the request Cookie header. */
export function staffTokenFrom(cookie: string | undefined) {
  return cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('bcarz_staff_session='))?.slice(20);
}

export function sessionTokenHash(token: string): string {
  return tokenHash(token);
}

export async function recordAudit(pool: Pool | PoolClient, actor: StaffIdentity, action: string, entity: string,
  entityId: string | null, detail: Record<string, unknown> = {}) {
  await pool.query(
    `INSERT INTO audit_events (actor_id, actor_email, action, entity, entity_id, detail)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [actor.id, actor.email, action, entity, entityId, JSON.stringify(detail)],
  );
}
