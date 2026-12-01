import type { CliError } from '../errors/cli-error.js';
import type { ResultAsync } from '../fp/result.js';

/**
 * LoggerPort supports two dispatch strategies:
 * - Background queued methods (`debug`, `info`, `warn`, `error`): non-blocking (<0.01ms), flushed via outbox/worker.
 * - Immediate delivery (`critical`): awaited flush for high-severity audit/failure events.
 */
export interface LoggerPort {
  debug(message: string, meta?: Readonly<Record<string, unknown>>): void;
  info(message: string, meta?: Readonly<Record<string, unknown>>): void;
  warn(message: string, meta?: Readonly<Record<string, unknown>>): void;
  error(message: string, meta?: Readonly<Record<string, unknown>>): void;
  critical(
    message: string,
    meta?: Readonly<Record<string, unknown>>,
  ): ResultAsync<void, CliError>;
}
