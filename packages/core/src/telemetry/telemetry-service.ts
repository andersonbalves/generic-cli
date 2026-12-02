import {
  type CliError,
  ResultAsync,
  type TelemetryAttributes,
  type TelemetryPort,
  type TrustTier,
  errAsync,
  okAsync,
} from '@generic-cli/api';
import type { OutboxDispatcher } from '../outbox/outbox-dispatcher.js';
import { JsonlTelemetrySink, type TelemetrySink } from './telemetry-sink.js';

export interface TelemetryRecord {
  readonly timestamp: string;
  readonly delivery: 'queued' | 'immediate';
  readonly addonId: string;
  readonly trustTier: TrustTier;
  readonly eventName: string;
  readonly attributes?: TelemetryAttributes;
}

const DEFAULT_MAX_RECORDS_IN_MEMORY = 500;

export class TelemetryCollector {
  private readonly records: TelemetryRecord[] = [];
  private readonly sinks: readonly TelemetrySink[];
  private readonly debugToStderr: boolean;
  private readonly isEnabled: () => boolean;
  private readonly maxRecordsInMemory: number;

  constructor(options?: {
    readonly outbox?: OutboxDispatcher;
    readonly sinks?: readonly TelemetrySink[];
    readonly debugToStderr?: boolean;
    readonly isEnabled?: () => boolean;
    readonly maxRecordsInMemory?: number;
  }) {
    if (options?.sinks) {
      this.sinks = options.sinks;
    } else if (options?.outbox) {
      this.sinks = [new JsonlTelemetrySink(options.outbox)];
    } else {
      this.sinks = [];
    }
    this.debugToStderr = options?.debugToStderr ?? false;
    this.isEnabled = options?.isEnabled ?? (() => true);
    this.maxRecordsInMemory =
      options?.maxRecordsInMemory ?? DEFAULT_MAX_RECORDS_IN_MEMORY;
  }

  private pushRecord(entry: TelemetryRecord): void {
    if (this.maxRecordsInMemory <= 0) return;
    if (this.records.length >= this.maxRecordsInMemory) {
      this.records.splice(0, this.records.length - this.maxRecordsInMemory + 1);
    }
    this.records.push(entry);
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
    this.pushRecord(entry);

    for (const sink of this.sinks) {
      sink.enqueue(entry);
    }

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
    this.pushRecord(entry);

    if (this.debugToStderr) {
      process.stderr.write(
        `[telemetry:IMMEDIATE] addon=${addonId} trust=${trustTier} event=${eventName} ${
          attributes ? JSON.stringify(attributes) : ''
        }\n`,
      );
    }

    if (this.sinks.length === 0) return okAsync(undefined);
    if (this.sinks.length === 1) {
      return this.sinks[0]!.sendImmediate(entry);
    }

    return ResultAsync.fromSafePromise(
      Promise.all(this.sinks.map((sink) => sink.sendImmediate(entry))),
    ).andThen((results) => {
      const firstErr = results.find((res) => res.isErr());
      if (firstErr && firstErr.isErr()) {
        return errAsync(firstErr.error);
      }
      return okAsync(undefined);
    });
  }

  async flush(): Promise<void> {
    await Promise.all(this.sinks.map((sink) => sink.flush()));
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
