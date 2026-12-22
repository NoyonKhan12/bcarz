import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import { Database } from './database.js';

/** Liveness (process is up) and readiness (process can reach its database) probes. No auth: these
 * are infrastructure endpoints for a load balancer or orchestrator, not application data. */
@Controller()
export class HealthController {
  constructor(private readonly database: Database) {}

  @Get('health')
  @Header('Cache-Control', 'no-store')
  health() {
    return { status: 'ok' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready() {
    try {
      await this.database.pool.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException('DATABASE_UNAVAILABLE');
    }
    return { status: 'ok' };
  }
}
