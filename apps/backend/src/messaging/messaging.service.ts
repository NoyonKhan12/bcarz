import type { Database } from '../database.js';
import { deliverOutboxBatch } from './outbox.js';
import { sendOutboxEvent } from './notifications.js';

/** Plain class (constructed via a factory, like Payments) so it stays directly testable without Nest. */
export class MessagingService {
  constructor(private readonly database: Database) {}

  deliverDueNotifications(): Promise<void> {
    return deliverOutboxBatch(this.database.pool, event => sendOutboxEvent(this.database.pool, event));
  }
}
