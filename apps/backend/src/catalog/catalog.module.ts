import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { CatalogController } from './fleet-rates.controller.js';
import { QuoteController } from './quote.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [CatalogController, QuoteController],
})
export class CatalogModule {}
