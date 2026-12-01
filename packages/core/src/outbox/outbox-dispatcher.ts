import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { CliError, ResultAsync } from '@generic-cli/api';
import { maskSensitiveStrings } from './pii-sanitizer.js';
import { sanitizeBatchOffThread } from './worker-sanitizer.js';

export interface OutboxEnvelope {
  readonly timestamp: string;
  readonly channel: 'telemetry' | 'log';
  readonly delivery: 'queued' | 'immediate';
  readonly pluginId: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

/**
 * Dual-mode Outbox Dispatcher solving background vs critical delivery in single-threaded Node.js:
 * 1. `enqueueBackground`: O(1) non-blocking memory push -> batched off-thread Worker PII scrub -> async libuv JSONL outbox write.
 * 2. `dispatchImmediate`: Awaited immediate flush for critical security/audit/error events before continuing or exiting.
 */
export class OutboxDispatcher {
  private readonly outboxDir: string;
  private readonly pendingQueue: OutboxEnvelope[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private activeFlushPromise: Promise<void> | null = null;

  constructor(outboxDir: string) {
    this.outboxDir = outboxDir;
  }

  enqueueBackground(envelope: OutboxEnvelope): void {
    this.pendingQueue.push(envelope);
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        void this.flushBackgroundQueue();
      }, 20);
      // Never block Node.js process exit on an idle timer
      this.flushTimer.unref();
    }
  }

  dispatchImmediate(envelope: OutboxEnvelope): ResultAsync<void, CliError> {
    return ResultAsync.fromPromise(
      (async () => {
        await mkdir(this.outboxDir, { recursive: true });
        const line = `${maskSensitiveStrings(JSON.stringify(envelope))}\n`;
        await appendFile(join(this.outboxDir, 'critical-immediate.jsonl'), line, 'utf8');
      })(),
      (cause) =>
        CliError.internal(
          'IMMEDIATE_DISPATCH_FAILED',
          'Falha ao persistir evento crítico imediato.',
          { cause },
        ),
    );
  }

  async flushBackgroundQueue(): Promise<void> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    if (this.activeFlushPromise) {
      await this.activeFlushPromise;
    }

    if (this.pendingQueue.length === 0) {
      return;
    }

    const batch = this.pendingQueue.splice(0, this.pendingQueue.length);
    const task = (async () => {
      try {
        await mkdir(this.outboxDir, { recursive: true });
        const jsonlBatch = await sanitizeBatchOffThread(batch);
        if (jsonlBatch.length > 0) {
          await appendFile(
            join(this.outboxDir, 'background-queue.jsonl'),
            jsonlBatch,
            'utf8',
          );
        }
      } catch {
        // Background telemetry/log failures must never crash user workflows
      }
    })();

    this.activeFlushPromise = task;
    await task;
    this.activeFlushPromise = null;
  }
}
