import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { Database } from './database.js';
import { JobScheduler } from './jobs.js';
import { expireHolds } from './reservations.js';
import { deliverOutboxBatch } from './messaging/outbox.js';
import { sendOutboxEvent } from './messaging/notifications.js';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const database = app.get(Database);
  const scheduler = app.get(JobScheduler);
  // Abandoned holds are also expired lazily on the next booking attempt for the same resource
  // (reservations.ts), but this sweep reclaims capacity even when no one else ever asks for it.
  scheduler.every('hold-expiry-sweep', Number(process.env.HOLD_SWEEP_INTERVAL_MS ?? 15_000), () => expireHolds(database.pool));
  scheduler.every('outbox-delivery', Number(process.env.OUTBOX_DELIVERY_INTERVAL_MS ?? 10_000), () => deliverOutboxBatch(database.pool, event => sendOutboxEvent(database.pool, event)));
  // Shutdown is handled explicitly below instead of via enableShutdownHooks(), which would
  // register its own competing SIGTERM/SIGINT listener and double-close the app.
  // A standalone application context has no open handle of its own, so without this the
  // process would exit immediately once bootstrap() resolves and there is nothing queued.
  const keepAlive = setInterval(() => {}, 60_000);
  const shutdown = () => {
    clearInterval(keepAlive);
    void app.close().then(() => process.exit(0), () => process.exit(1));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void bootstrap().catch(() => {
  console.error('bCarz worker failed to start');
  process.exitCode = 1;
});
