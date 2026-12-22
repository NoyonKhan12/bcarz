import 'reflect-metadata';
import { mkdir, writeFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

/**
 * Builds the OpenAPI document straight from the live Nest route metadata (no live DB access
 * needed -- Database's pg.Pool only connects lazily) and writes it to contracts/openapi.json.
 * Run via `npm run generate:openapi`; CI re-runs this and diffs the result so a controller
 * can't change shape without the checked-in contract being regenerated alongside it.
 */
async function main() {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('v1');
  const config = new DocumentBuilder()
    .setTitle('bCarz API')
    .setDescription('Booking, dispatch, billing, and ops console API for bCarz.')
    .setVersion('1.0')
    .addCookieAuth('bcarz_session', { type: 'apiKey', in: 'cookie' }, 'customerSession')
    .addCookieAuth('bcarz_staff_session', { type: 'apiKey', in: 'cookie' }, 'staffSession')
    .addCookieAuth('bcarz_driver_session', { type: 'apiKey', in: 'cookie' }, 'driverSession')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  const outFile = new URL('../../../contracts/openapi.json', import.meta.url);
  await mkdir(new URL('.', outFile), { recursive: true });
  await writeFile(outFile, JSON.stringify(document, null, 2) + '\n');
  await app.close();
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
