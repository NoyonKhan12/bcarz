import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Regression test: NestFactory.createApplicationContext() alone has no open handle, so a
// standalone worker with no jobs registered yet would otherwise exit immediately on boot
// instead of staying resident like a long-running process manager expects.
test('the worker process stays resident and shuts down cleanly on SIGTERM', async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to run integration tests');
  const workerPath = fileURLToPath(new URL('../src/worker.js', import.meta.url));
  const child = spawn(process.execPath, [workerPath], { env: process.env, stdio: 'pipe' });

  let exitCode: number | null | undefined;
  child.on('exit', code => { exitCode = code; });

  await new Promise(resolve => setTimeout(resolve, 1500));
  assert.equal(exitCode, undefined, 'the worker process exited before being signalled to stop');

  const closed = new Promise<number | null>(resolve => child.on('exit', code => resolve(code)));
  child.kill('SIGTERM');
  assert.equal(await closed, 0);
});
