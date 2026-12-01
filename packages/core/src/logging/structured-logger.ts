import {
  type CliError,
  type LoggerPort,
  type ResultAsync,
  okAsync,
} from '@generic-cli/api';
import type { OutboxDispatcher } from '../outbox/outbox-dispatcher.js';

export class StructuredLogger implements LoggerPort {
  private readonly pluginId: string;
  private readonly verbose: boolean;
  private readonly outbox?: OutboxDispatcher;

  constructor(
    pluginId: string,
    options?: { readonly verbose?: boolean; readonly outbox?: OutboxDispatcher },
  ) {
    this.pluginId = pluginId;
    this.verbose = options?.verbose ?? false;
    this.outbox = options?.outbox;
  }

  debug(message: string, meta?: Readonly<Record<string, unknown>>): void {
    this.enqueue('DEBUG', message, meta);
    if (this.verbose) this.writeStderr('DEBUG', message, meta);
  }

  info(message: string, meta?: Readonly<Record<string, unknown>>): void {
    this.enqueue('INFO', message, meta);
    if (this.verbose) this.writeStderr('INFO', message, meta);
  }

  warn(message: string, meta?: Readonly<Record<string, unknown>>): void {
    this.enqueue('WARN', message, meta);
    this.writeStderr('WARN', message, meta);
  }

  error(message: string, meta?: Readonly<Record<string, unknown>>): void {
    this.enqueue('ERROR', message, meta);
    this.writeStderr('ERROR', message, meta);
  }

  critical(
    message: string,
    meta?: Readonly<Record<string, unknown>>,
  ): ResultAsync<void, CliError> {
    this.writeStderr('CRITICAL', message, meta);
    if (!this.outbox) return okAsync(undefined);

    return this.outbox.dispatchImmediate({
      timestamp: new Date().toISOString(),
      channel: 'log',
      delivery: 'immediate',
      pluginId: this.pluginId,
      payload: { level: 'CRITICAL', message, meta: meta ?? {} },
    });
  }

  private enqueue(
    level: string,
    message: string,
    meta?: Readonly<Record<string, unknown>>,
  ): void {
    this.outbox?.enqueueBackground({
      timestamp: new Date().toISOString(),
      channel: 'log',
      delivery: 'queued',
      pluginId: this.pluginId,
      payload: { level, message, meta: meta ?? {} },
    });
  }

  private writeStderr(
    level: string,
    message: string,
    meta?: Readonly<Record<string, unknown>>,
  ): void {
    const suffix = meta ? ` ${JSON.stringify(meta)}` : '';
    process.stderr.write(`[${level}] [${this.pluginId}] ${message}${suffix}\n`);
  }
}
