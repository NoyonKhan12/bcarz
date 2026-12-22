import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { logger } from './logger.js';

type JobHandler = () => Promise<void>;

/**
 * Runs recurring background jobs (hold sweeps, outbox delivery, reconciliation).
 * Shared by the HTTP API process and the standalone worker process so either
 * can own a job, or both can run it redundantly behind the job's own locking.
 */
@Injectable()
export class JobScheduler implements OnApplicationShutdown {
  private readonly timers: NodeJS.Timeout[] = [];

  every(name: string, intervalMs: number, handler: JobHandler): void {
    const run = async () => {
      try {
        await handler();
      } catch (error) {
        logger.error({ job: name, error }, 'recurring job failed');
      }
    };
    void run();
    this.timers.push(setInterval(run, intervalMs));
  }

  onApplicationShutdown(): void {
    for (const timer of this.timers) clearInterval(timer);
    this.timers.length = 0;
  }
}
