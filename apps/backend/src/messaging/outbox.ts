import type { Pool } from 'pg';
import { logger } from '../logger.js';

export type OutboxEvent = { id: string; event_type: string; payload: Record<string, unknown>; attempts: number };
export type OutboxSender = (event: OutboxEvent) => Promise<void>;

/**
 * Claims due outbox events with a short lease (so multiple replicas can't double-send the same
 * event), attempts delivery, and backs off exponentially on failure, capping at a terminal
 * failure after enough attempts so staff can see stuck work via the existing outbox_failed count.
 */
export async function deliverOutboxBatch(pool: Pool, send: OutboxSender): Promise<void> {
  const { rows } = await pool.query<OutboxEvent>(`
    UPDATE outbox_events SET lease_until = now() + interval '2 minutes', attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM outbox_events
      WHERE completed_at IS NULL AND failed_at IS NULL AND due_at <= now() AND (lease_until IS NULL OR lease_until <= now())
      ORDER BY due_at LIMIT 10 FOR UPDATE SKIP LOCKED
    )
    RETURNING id, event_type, payload, attempts
  `);
  await Promise.allSettled(rows.map(async event => {
    try {
      await send(event);
      await pool.query('UPDATE outbox_events SET completed_at = now() WHERE id = $1', [event.id]);
    } catch (error) {
      const terminal = event.attempts >= 8;
      await pool.query(`
        UPDATE outbox_events SET due_at = now() + (least(power(2, attempts), 60) * interval '1 minute'),
          failed_at = CASE WHEN $2 THEN now() ELSE NULL END
        WHERE id = $1
      `, [event.id, terminal]);
      if (terminal) logger.error({ eventId: event.id, error }, 'outbox event permanently failed');
    }
  }));
}
