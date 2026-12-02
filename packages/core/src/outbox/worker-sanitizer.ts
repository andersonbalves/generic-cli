import { Worker } from 'node:worker_threads';
import {
  REDACTED_PLACEHOLDER,
  SECRET_VALUE_PATTERN_SOURCE,
  SENSITIVE_KEY_PATTERN_SOURCE,
  serializeAndSanitizeLine,
} from './pii-sanitizer.js';

const INLINE_WORKER_CODE = `
import { parentPort, workerData } from 'node:worker_threads';

const placeholder = workerData.placeholder;
const valuePattern = new RegExp(workerData.secretPatternSource, 'g');
const keyPattern = new RegExp(workerData.sensitiveKeyPatternSource, 'i');

function redact(value, seen = new WeakSet()) {
  if (typeof value === 'string') {
    return value.replace(valuePattern, placeholder);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, seen));
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = keyPattern.test(k) ? placeholder : redact(v, seen);
  }
  return out;
}

parentPort.on('message', (msg) => {
  try {
    const lines = msg.items
      .map((item) => JSON.stringify(redact(item)).replace(valuePattern, placeholder))
      .join('\\n') + '\\n';
    parentPort.postMessage({ id: msg.id, jsonl: lines });
  } catch (err) {
    parentPort.postMessage({ id: msg.id, error: String(err) });
  }
});
`;

interface PendingJob {
  readonly items: readonly unknown[];
  readonly resolve: (jsonl: string) => void;
  readonly timer: NodeJS.Timeout;
}

function sanitizeInline(items: readonly unknown[]): string {
  if (items.length === 0) return '';
  return `${items.map((it) => serializeAndSanitizeLine(it)).join('\n')}\n`;
}

/**
 * Reusable lazy Worker Thread for off-thread JSON serialization and PII scrubbing.
 * - Reuses a single worker across batches (eliminates per-batch V8 isolate startup cost).
 * - Injects redaction patterns from `pii-sanitizer.ts` (single source of truth).
 * - Handles `error`, `exit`, and per-batch timeout with resilient inline fallback so flush never hangs.
 */
export class ReusableSanitizerWorker {
  private worker: Worker | null = null;
  private nextJobId = 1;
  private readonly pending = new Map<number, PendingJob>();
  private readonly timeoutMs: number;
  private closed = false;

  constructor(options?: { readonly timeoutMs?: number }) {
    this.timeoutMs = options?.timeoutMs ?? 1500;
  }

  private ensureWorker(): Worker | null {
    if (this.closed) return null;
    if (this.worker) return this.worker;

    try {
      const worker = new Worker(INLINE_WORKER_CODE, {
        eval: true,
        workerData: {
          placeholder: REDACTED_PLACEHOLDER,
          secretPatternSource: SECRET_VALUE_PATTERN_SOURCE,
          sensitiveKeyPatternSource: SENSITIVE_KEY_PATTERN_SOURCE,
        },
      });
      worker.unref();

      worker.on('message', (msg: { id: number; jsonl?: string; error?: string }) => {
        const job = this.pending.get(msg.id);
        if (!job) return;
        this.pending.delete(msg.id);
        clearTimeout(job.timer);
        if (typeof msg.jsonl === 'string') {
          job.resolve(msg.jsonl);
        } else {
          job.resolve(sanitizeInline(job.items));
        }
      });

      const failAllPending = () => {
        if (this.worker === worker) {
          this.worker = null;
        }
        for (const [id, job] of this.pending) {
          this.pending.delete(id);
          clearTimeout(job.timer);
          job.resolve(sanitizeInline(job.items));
        }
      };

      worker.on('error', failAllPending);
      worker.on('exit', failAllPending);

      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  async sanitizeBatch(items: readonly unknown[]): Promise<string> {
    if (items.length === 0) return '';

    const worker = this.ensureWorker();
    if (!worker) {
      return sanitizeInline(items);
    }

    const id = this.nextJobId++;
    return new Promise<string>((resolve) => {
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        // Reset stuck worker and fall back inline
        const stuck = this.worker;
        this.worker = null;
        if (stuck) {
          void stuck.terminate().catch(() => {});
        }
        resolve(sanitizeInline(items));
      }, this.timeoutMs);
      timer.unref();

      this.pending.set(id, { items, resolve, timer });
      try {
        worker.postMessage({ id, items });
      } catch {
        this.pending.delete(id);
        clearTimeout(timer);
        resolve(sanitizeInline(items));
      }
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    const active = this.worker;
    this.worker = null;
    for (const [id, job] of this.pending) {
      this.pending.delete(id);
      clearTimeout(job.timer);
      job.resolve(sanitizeInline(job.items));
    }
    if (active) {
      try {
        await active.terminate();
      } catch {
        // ignore termination errors on shutdown
      }
    }
  }
}

/** Convenience helper for one-shot off-thread batch sanitization (uses a bounded worker). */
export async function sanitizeBatchOffThread(
  items: readonly unknown[],
): Promise<string> {
  if (items.length === 0) return '';
  const worker = new ReusableSanitizerWorker();
  try {
    return await worker.sanitizeBatch(items);
  } finally {
    await worker.close();
  }
}
