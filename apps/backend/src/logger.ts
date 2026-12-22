import { pino } from 'pino';

/**
 * Shared structured logger for both the HTTP API (wrapped per-request by pino-http in main.ts,
 * which also attaches the x-request-id correlation id) and the standalone worker process, which
 * has no request to correlate against and just logs directly with this instance.
 */
export const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
