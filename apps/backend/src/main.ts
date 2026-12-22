import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { pinoHttp } from 'pino-http';
import { AppModule } from './app.module.js';
import { logger } from './logger.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('v1');
  // Correlates every request's access log (and anything logged via req.log inside a handler) with
  // an x-request-id: reused from the incoming header if the caller (or a proxy) already set one,
  // otherwise generated here, and always echoed back on the response.
  app.use(pinoHttp({
    logger,
    genReqId: (request, response) => {
      const id = request.headers['x-request-id']?.toString() || randomUUID();
      response.setHeader('x-request-id', id);
      return id;
    },
    customAttributeKeys: { reqId: 'requestId' },
    autoLogging: { ignore: request => request.url === '/v1/health' || request.url === '/v1/ready' },
  }));
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 4000), process.env.HOST ?? '127.0.0.1');
}

void bootstrap().catch(error => {
  logger.error({ error }, 'bCarz API failed to start');
  process.exitCode = 1;
});
