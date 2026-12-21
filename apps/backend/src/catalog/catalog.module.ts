import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { CatalogController } from './fleet-rates.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [CatalogController],
})
export class CatalogModule {}
