import 'reflect-metadata';
import { createServer } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { Database } from './database.js';
import { JobScheduler } from './jobs.js';
import { logger } from './logger.js';
import { MessagingService } from './messaging/messaging.service.js';
import { Payments } from './payments.js';
import { expireHolds } from './reservations.js';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const database = app.get(Database);
  const payments = app.get(Payments);
  const messaging = app.get(MessagingService);
  const scheduler = app.get(JobScheduler);
  // Abandoned holds are also expired lazily on the next booking attempt for the same resource
  // (reservations.ts), but this sweep reclaims capacity even when no one else ever asks for it.
  scheduler.every('hold-expiry-sweep', Number(process.env.HOLD_SWEEP_INTERVAL_MS ?? 15_000), () => expireHolds(database.pool));
  scheduler.every('outbox-delivery', Number(process.env.OUTBOX_DELIVERY_INTERVAL_MS ?? 10_000), () => messaging.deliverDueNotifications());
  if (payments.enabled) {
    // Was previously the HTTP API process's own in-process setInterval, duplicating this work
    // on every API replica instead of owning it here like every other recurring job.
    scheduler.every('payment-reconciliation', Number(process.env.PAYMENT_RECONCILE_INTERVAL_MS ?? 5_000), () => payments.reconcileBatch());
    scheduler.every('refund-processing', Number(process.env.REFUND_PROCESSING_INTERVAL_MS ?? 5_000), () => payments.processRefundBatch());
  }
  // A standalone application context has no open handle of its own, so without one the process
  // would exit immediately once bootstrap() resolves and there is nothing queued. A listening
  // liveness server both doubles as that handle and gives the container orchestrator something
  // to actually probe (it only answers once the scheduler above is registered, so "listening"
  // already implies the jobs are running) -- readiness here would just duplicate it, since a
  // worker with no HTTP traffic of its own has no "accepting requests but unready" state to report.
  const health = createServer((request, response) => {
    if (request.url === '/health') response.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"ok"}');
    else response.writeHead(404).end();
  });
  health.listen(Number(process.env.WORKER_HEALTH_PORT ?? 4001), process.env.HOST ?? '127.0.0.1');
  // Shutdown is handled explicitly below instead of via enableShutdownHooks(), which would
  // register its own competing SIGTERM/SIGINT listener and double-close the app.
  const shutdown = () => {
    health.close();
    void app.close().then(() => process.exit(0), () => process.exit(1));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void bootstrap().catch(error => {
  logger.error({ error }, 'bCarz worker failed to start');
  process.exitCode = 1;
});
