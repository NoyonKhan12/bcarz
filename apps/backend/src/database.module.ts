import { Global, Module } from '@nestjs/common';
import { Database } from './database.js';

/** Global so every feature module shares one connection pool without re-declaring the provider. */
@Global()
@Module({
  providers: [Database],
  exports: [Database],
})
export class DatabaseModule {}
