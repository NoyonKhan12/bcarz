import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { logger } from './logger.js';

@Injectable()
export class Database implements OnApplicationShutdown {
  readonly pool: Pool;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is required');
    this.pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 3000, statement_timeout: 3000 });
    this.pool.on('error', error => logger.error({ error }, 'idle PostgreSQL connection failed'));
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }
}

