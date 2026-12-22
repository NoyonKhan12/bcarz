import { Module } from '@nestjs/common';
import { Database } from '../database.js';
import { MessagingService } from './messaging.service.js';

@Module({
  providers: [{ provide: MessagingService, inject: [Database], useFactory: (database: Database) => new MessagingService(database) }],
  exports: [MessagingService],
})
export class MessagingModule {}
