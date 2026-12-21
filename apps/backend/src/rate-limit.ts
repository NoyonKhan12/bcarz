import type { Pool } from 'pg';

/**
 * A generic, DB-backed sliding-window request counter shared by any endpoint that needs
 * cheap per-identity throttling (safe across multiple API replicas, unlike an in-memory counter).
 * Returns true if the request is within the limit, false if it should be rejected.
 */
export async function checkRateLimit(pool: Pool, scope: string, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { rowCount } = await pool.query(`
    INSERT INTO request_throttles (scope, key, window_count, window_at) VALUES ($1, $2, 1, now())
    ON CONFLICT (scope, key) DO UPDATE SET
      window_count = CASE WHEN request_throttles.window_at <= now() - ($4 || ' seconds')::interval
        THEN 1 ELSE request_throttles.window_count + 1 END,
      window_at = CASE WHEN request_throttles.window_at <= now() - ($4 || ' seconds')::interval
        THEN now() ELSE request_throttles.window_at END
    WHERE request_throttles.window_at <= now() - ($4 || ' seconds')::interval OR request_throttles.window_count < $3
  `, [scope, key, limit, windowSeconds]);
  return !!rowCount;
}
