import { Global, Module } from '@nestjs/common';
import { Database } from './database.js';
import { Payments } from './payments.js';
import { SslcommerzGateway, sslcommerzConfig } from './sslcommerz.js';

/** Global so every feature module shares one connection pool and one Payments instance. */
@Global()
@Module({
  providers: [Database, {
    provide: Payments,
    inject: [Database],
    useFactory: (database: Database) => {
      const config = sslcommerzConfig();
      return new Payments(database.pool, config && new SslcommerzGateway(config));
    },
  }],
  exports: [Database, Payments],
})
export class DatabaseModule {}
