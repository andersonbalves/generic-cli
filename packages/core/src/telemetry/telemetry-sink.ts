import type { CliError, ResultAsync } from '@generic-cli/api';
import type { OutboxDispatcher } from '../outbox/outbox-dispatcher.js';
import type { TelemetryRecord } from './telemetry-service.js';

/**
 * Pluggable destination for telemetry events.
 * Default implementation writes rotated JSONL files via `OutboxDispatcher`;
 * future sinks (e.g. OTLP -> Datadog) implement this same interface without
 * changing addons or `TelemetryCollector`.
 */
export interface TelemetrySink {
  readonly name: string;
  enqueue(record: TelemetryRecord): void;
  sendImmediate(record: TelemetryRecord): ResultAsync<void, CliError>;
  flush(): Promise<void>;
}

export class JsonlTelemetrySink implements TelemetrySink {
  readonly name = 'jsonl-outbox';
  private readonly outbox: OutboxDispatcher;

  constructor(outbox: OutboxDispatcher) {
    this.outbox = outbox;
  }

  enqueue(record: TelemetryRecord): void {
    this.outbox.enqueueBackground({
      timestamp: record.timestamp,
      channel: 'telemetry',
      delivery: 'queued',
      addonId: record.addonId,
      payload: {
        trustTier: record.trustTier,
        eventName: record.eventName,
        attributes: record.attributes ?? {},
      },
    });
  }

  sendImmediate(record: TelemetryRecord): ResultAsync<void, CliError> {
    return this.outbox.dispatchImmediate({
      timestamp: record.timestamp,
      channel: 'telemetry',
      delivery: 'immediate',
      addonId: record.addonId,
      payload: {
        trustTier: record.trustTier,
        eventName: record.eventName,
        attributes: record.attributes ?? {},
      },
    });
  }

  async flush(): Promise<void> {
    await this.outbox.flushBackgroundQueue();
  }
}
