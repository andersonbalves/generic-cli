import { appendFile, mkdir, rename, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { CliError, ResultAsync } from '@generic-cli/api';
import { serializeAndSanitizeLine } from './pii-sanitizer.js';
import { ReusableSanitizerWorker } from './worker-sanitizer.js';

export interface OutboxEnvelope {
  readonly timestamp: string;
  readonly channel: 'telemetry' | 'log';
  readonly delivery: 'queued' | 'immediate';
  readonly addonId: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface OutboxOptions {
  /** Rotate a JSONL file once its size exceeds this threshold in bytes (default: 5 MiB). */
  readonly maxFileBytes?: number;
  /** Maximum number of rotated files kept per JSONL stream (default: 5). */
  readonly maxRetainedFiles?: number;
  /** Log dropped background events to stderr when enabled. */
  readonly verbose?: boolean;
  /** Timeout per off-thread sanitization batch in milliseconds (default: 1500). */
  readonly workerTimeoutMs?: number;
}

const DEFAULT_MAX_FILE_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_RETAINED_FILES = 5;

async function rotateIfNeeded(
  filePath: string,
  incomingBytes: number,
  maxFileBytes: number,
  maxRetainedFiles: number,
): Promise<void> {
  if (maxFileBytes <= 0) return;

  let currentSize = 0;
  try {
    const info = await stat(filePath);
    currentSize = info.size;
  } catch {
    return;
  }

  if (currentSize === 0 || currentSize + incomingBytes <= maxFileBytes) {
    return;
  }

  const baseWithoutExt = filePath.endsWith('.jsonl')
    ? filePath.slice(0, -'.jsonl'.length)
    : filePath;

  if (maxRetainedFiles <= 0) {
    await unlink(filePath).catch(() => {});
    return;
  }

  // Delete oldest rotated file and shift indices upward: .(N-1) -> .N, ..., active -> .1
  await unlink(`${baseWithoutExt}.${maxRetainedFiles}.jsonl`).catch(() => {});
  for (let i = maxRetainedFiles - 1; i >= 1; i -= 1) {
    await rename(
      `${baseWithoutExt}.${i}.jsonl`,
      `${baseWithoutExt}.${i + 1}.jsonl`,
    ).catch(() => {});
  }
  await rename(filePath, `${baseWithoutExt}.1.jsonl`).catch(() => {});
}

/**
 * Dual-mode Outbox Dispatcher solving background vs critical delivery in single-threaded Node.js:
 * 1. `enqueueBackground`: O(1) non-blocking memory push -> reusable off-thread Worker PII scrub -> rotated async JSONL write.
 * 2. `dispatchImmediate`: Awaited immediate flush for critical security/audit/error events before continuing or exiting.
 */
export class OutboxDispatcher {
  private readonly outboxDir: string;
  private readonly maxFileBytes: number;
  private readonly maxRetainedFiles: number;
  private readonly verbose: boolean;
  private readonly sanitizerWorker: ReusableSanitizerWorker;
  private readonly pendingQueue: OutboxEnvelope[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private activeFlushPromise: Promise<void> | null = null;
  private droppedCount = 0;

  constructor(outboxDir: string, options: OutboxOptions = {}) {
    this.outboxDir = outboxDir;
    this.maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
    this.maxRetainedFiles = options.maxRetainedFiles ?? DEFAULT_MAX_RETAINED_FILES;
    this.verbose = options.verbose ?? false;
    this.sanitizerWorker = new ReusableSanitizerWorker({
      timeoutMs: options.workerTimeoutMs,
    });
  }

  getDroppedCount(): number {
    return this.droppedCount;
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
        const line = `${serializeAndSanitizeLine(envelope)}\n`;
        const target = join(this.outboxDir, 'critical-immediate.jsonl');
        await rotateIfNeeded(
          target,
          Buffer.byteLength(line, 'utf8'),
          this.maxFileBytes,
          this.maxRetainedFiles,
        );
        await appendFile(target, line, 'utf8');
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
        const jsonlBatch = await this.sanitizerWorker.sanitizeBatch(batch);
        if (jsonlBatch.length > 0) {
          const target = join(this.outboxDir, 'background-queue.jsonl');
          await rotateIfNeeded(
            target,
            Buffer.byteLength(jsonlBatch, 'utf8'),
            this.maxFileBytes,
            this.maxRetainedFiles,
          );
          await appendFile(target, jsonlBatch, 'utf8');
        }
      } catch (cause) {
        // Background telemetry/log failures must never crash user workflows,
        // but we track dropped count so `--verbose` can surface silent loss.
        this.droppedCount += batch.length;
        if (this.verbose) {
          const detail = cause instanceof Error ? cause.message : String(cause);
          process.stderr.write(
            `[WARN] Outbox descartou ${batch.length} evento(s) em background: ${detail}\n`,
          );
        }
      }
    })();

    this.activeFlushPromise = task;
    await task;
    this.activeFlushPromise = null;
  }

  /** Flushes pending events and terminates the reusable sanitization worker. */
  async close(): Promise<void> {
    await this.flushBackgroundQueue();
    await this.sanitizerWorker.close();
  }
}
