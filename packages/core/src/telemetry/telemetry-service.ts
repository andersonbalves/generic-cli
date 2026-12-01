import {
  type CliError,
  type ResultAsync,
  type TelemetryAttributes,
  type TelemetryPort,
  type TrustTier,
  okAsync,
} from '@generic-cli/api';
import type { OutboxDispatcher } from '../outbox/outbox-dispatcher.js';

export interface TelemetryRecord {
  readonly timestamp: string;
  readonly delivery: 'queued' | 'immediate';
  readonly pluginId: string;
  readonly trustTier: TrustTier;
  readonly eventName: string;
  readonly attributes?: TelemetryAttributes;
}

export class TelemetryCollector {
  private readonly records: TelemetryRecord[] = [];
  private readonly outbox?: OutboxDispatcher;
  private readonly debugToStderr: boolean;
  private readonly isEnabled: () => boolean;

  constructor(options?: {
    readonly outbox?: OutboxDispatcher;
    readonly debugToStderr?: boolean;
    readonly isEnabled?: () => boolean;
  }) {
    this.outbox = options?.outbox;
    this.debugToStderr = options?.debugToStderr ?? false;
    this.isEnabled = options?.isEnabled ?? (() => true);
  }

  record(
    pluginId: string,
    trustTier: TrustTier,
    eventName: string,
    attributes?: TelemetryAttributes,
  ): void {
    if (!this.isEnabled()) return;

    const timestamp = new Date().toISOString();
    const entry: TelemetryRecord = {
      timestamp,
      delivery: 'queued',
      pluginId,
      trustTier,
      eventName,
      attributes,
    };
    this.records.push(entry);

    this.outbox?.enqueueBackground({
      timestamp,
      channel: 'telemetry',
      delivery: 'queued',
      pluginId,
      payload: { trustTier, eventName, attributes: attributes ?? {} },
    });

    if (this.debugToStderr) {
      process.stderr.write(
        `[telemetry:queued] plugin=${pluginId} trust=${trustTier} event=${eventName} ${
          attributes ? JSON.stringify(attributes) : ''
        }\n`,
      );
    }
  }

  recordImmediate(
    pluginId: string,
    trustTier: TrustTier,
    eventName: string,
    attributes?: TelemetryAttributes,
  ): ResultAsync<void, CliError> {
    if (!this.isEnabled()) return okAsync(undefined);

    const timestamp = new Date().toISOString();
    const entry: TelemetryRecord = {
      timestamp,
      delivery: 'immediate',
      pluginId,
      trustTier,
      eventName,
      attributes,
    };
    this.records.push(entry);

    if (this.debugToStderr) {
      process.stderr.write(
        `[telemetry:IMMEDIATE] plugin=${pluginId} trust=${trustTier} event=${eventName} ${
          attributes ? JSON.stringify(attributes) : ''
        }\n`,
      );
    }

    if (!this.outbox) return okAsync(undefined);
    return this.outbox.dispatchImmediate({
      timestamp,
      channel: 'telemetry',
      delivery: 'immediate',
      pluginId,
      payload: { trustTier, eventName, attributes: attributes ?? {} },
    });
  }

  createScopedPort(pluginId: string, trustTier: TrustTier): TelemetryPort {
    return {
      track: (eventName, attributes) =>
        this.record(pluginId, trustTier, eventName, attributes),
      trackImmediate: (eventName, attributes) =>
        this.recordImmediate(pluginId, trustTier, eventName, attributes),
    };
  }

  getRecords(): readonly TelemetryRecord[] {
    return this.records;
  }
}
