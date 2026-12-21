import { createHash } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import type { Pool } from 'pg';

export const idempotencyKeyPattern = /^[A-Za-z0-9_-]{1,100}$/;

/**
 * Keys a write command by (actor, operation, client-supplied key), storing a request hash and
 * replaying the original response on retry. A placeholder row is claimed atomically before the
 * handler runs, so two concurrent requests with the same key cannot both execute it.
 */
export async function withIdempotency<T>(
  pool: Pool, actorId: string, operation: string, key: string, requestBody: unknown, handler: () => Promise<T>,
): Promise<T> {
  const requestHash = createHash('sha256').update(JSON.stringify(requestBody ?? null)).digest('hex');
  const claim = await pool.query(`
    INSERT INTO idempotency_records (actor_id, operation, idempotency_key, request_hash, response_status, response_body)
    VALUES ($1, $2, $3, $4, 0, 'null'::jsonb)
    ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING
    RETURNING actor_id
  `, [actorId, operation, key, requestHash]);

  if (!claim.rowCount) {
    const { rows: [existing] } = await pool.query<{ request_hash: string; response_status: number; response_body: T }>(`
      SELECT request_hash, response_status, response_body FROM idempotency_records
      WHERE actor_id = $1 AND operation = $2 AND idempotency_key = $3
    `, [actorId, operation, key]);
    if (!existing || existing.request_hash !== requestHash) throw new ConflictException('IDEMPOTENCY_KEY_REUSED');
    if (existing.response_status === 0) throw new ConflictException('REQUEST_IN_PROGRESS');
    return existing.response_body;
  }

  try {
    const body = await handler();
    await pool.query(`
      UPDATE idempotency_records SET response_status = 1, response_body = $4::jsonb
      WHERE actor_id = $1 AND operation = $2 AND idempotency_key = $3
    `, [actorId, operation, key, JSON.stringify(body)]);
    return body;
  } catch (error) {
    await pool.query(
      'DELETE FROM idempotency_records WHERE actor_id = $1 AND operation = $2 AND idempotency_key = $3 AND response_status = 0',
      [actorId, operation, key],
    );
    throw error;
  }
}
