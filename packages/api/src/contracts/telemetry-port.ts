import type { CliError } from '../errors/cli-error.js';
import type { ResultAsync } from '../fp/result.js';

export type TelemetryAttributes = Readonly<Record<string, string | number | boolean>>;

/**
 * TelemetryPort supports two criticality levels:
 * - `track`: Enqueues into background outbox/worker queue without blocking the UI or command.
 * - `trackImmediate`: Flushes immediately and awaits confirmation (e.g. security/trust audit events).
 */
export interface TelemetryPort {
  track(eventName: string, attributes?: TelemetryAttributes): void;
  trackImmediate(
    eventName: string,
    attributes?: TelemetryAttributes,
  ): ResultAsync<void, CliError>;
}
