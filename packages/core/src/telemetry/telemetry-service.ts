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
  readonly addonId: string;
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
    addonId: string,
    trustTier: TrustTier,
    eventName: string,
    attributes?: TelemetryAttributes,
  ): void {
    if (!this.isEnabled()) return;

    const timestamp = new Date().toISOString();
    const entry: TelemetryRecord = {
      timestamp,
      delivery: 'queued',
      addonId,
      trustTier,
      eventName,
      attributes,
    };
    this.records.push(entry);

    this.outbox?.enqueueBackground({
      timestamp,
      channel: 'telemetry',
      delivery: 'queued',
      addonId,
      payload: { trustTier, eventName, attributes: attributes ?? {} },
    });

    if (this.debugToStderr) {
      process.stderr.write(
        `[telemetry:queued] addon=${addonId} trust=${trustTier} event=${eventName} ${
          attributes ? JSON.stringify(attributes) : ''
        }\n`,
      );
    }
  }

  recordImmediate(
    addonId: string,
    trustTier: TrustTier,
    eventName: string,
    attributes?: TelemetryAttributes,
  ): ResultAsync<void, CliError> {
    if (!this.isEnabled()) return okAsync(undefined);

    const timestamp = new Date().toISOString();
    const entry: TelemetryRecord = {
      timestamp,
      delivery: 'immediate',
      addonId,
      trustTier,
      eventName,
      attributes,
    };
    this.records.push(entry);

    if (this.debugToStderr) {
      process.stderr.write(
        `[telemetry:IMMEDIATE] addon=${addonId} trust=${trustTier} event=${eventName} ${
          attributes ? JSON.stringify(attributes) : ''
        }\n`,
      );
    }

    if (!this.outbox) return okAsync(undefined);
    return this.outbox.dispatchImmediate({
      timestamp,
      channel: 'telemetry',
      delivery: 'immediate',
      addonId,
      payload: { trustTier, eventName, attributes: attributes ?? {} },
    });
  }

  createScopedPort(addonId: string, trustTier: TrustTier): TelemetryPort {
    return {
      track: (eventName, attributes) =>
        this.record(addonId, trustTier, eventName, attributes),
      trackImmediate: (eventName, attributes) =>
        this.recordImmediate(addonId, trustTier, eventName, attributes),
    };
  }

  getRecords(): readonly TelemetryRecord[] {
    return this.records;
  }
}
