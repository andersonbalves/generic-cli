import { Worker } from 'node:worker_threads';
import { maskSensitiveStrings } from './pii-sanitizer.js';

const INLINE_WORKER_CODE = `
import { parentPort, workerData } from 'node:worker_threads';
const pattern = /(tok_[a-zA-Z0-9_-]+|ghp_[a-zA-Z0-9_-]+|Bearer\\s+[a-zA-Z0-9._-]+)/g;
const lines = workerData.items.map((item) => JSON.stringify(item).replace(pattern, '[REDACTED_SECRET]')).join('\\n') + '\\n';
parentPort.postMessage(lines);
`;

/**
 * Offloads JSON serialization and regex PII scrubbing of background log/telemetry batches
 * to a separate V8 Worker Thread (`node:worker_threads`) so the main Ink TUI / CLI event loop stays 100% responsive.
 */
export async function sanitizeBatchOffThread(
  items: readonly unknown[],
): Promise<string> {
  if (items.length === 0) return '';

  return new Promise<string>((resolve) => {
    try {
      const worker = new Worker(INLINE_WORKER_CODE, {
        eval: true,
        workerData: { items },
      });
      worker.unref();

      worker.once('message', (sanitizedJsonl: string) => {
        resolve(sanitizedJsonl);
      });

      worker.once('error', () => {
        // Resilient fallback on main thread if worker creation is restricted
        const fallback = `${items
          .map((it) => maskSensitiveStrings(JSON.stringify(it)))
          .join('\n')}\n`;
        resolve(fallback);
      });
    } catch {
      const fallback = `${items
        .map((it) => maskSensitiveStrings(JSON.stringify(it)))
        .join('\n')}\n`;
      resolve(fallback);
    }
  });
}
