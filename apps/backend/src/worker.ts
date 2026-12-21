import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  // Shutdown is handled explicitly below instead of via enableShutdownHooks(), which would
  // register its own competing SIGTERM/SIGINT listener and double-close the app.
  // A standalone application context has no open handle of its own, so without this the
  // process would exit immediately once bootstrap() resolves and there is nothing queued.
  const keepAlive = setInterval(() => {}, 60_000);
  const shutdown = () => {
    clearInterval(keepAlive);
    void app.close().then(() => process.exit(0), () => process.exit(1));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void bootstrap().catch(() => {
  console.error('bCarz worker failed to start');
  process.exitCode = 1;
});
