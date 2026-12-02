import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CliError, defineCommand, defineAddon, ok, okAsync } from '@generic-cli/api';
import {
  CoreRuntime,
  OutboxDispatcher,
  ReusableSanitizerWorker,
  TelemetryCollector,
  type TelemetryRecord,
  type TelemetrySink,
  redactSensitiveData,
  serializeAndSanitizeLine,
} from '../index.js';

describe('@generic-cli/core Phase 2 robustness (outbox, telemetry sinks, redaction, safety net)', () => {
  it('redacts secrets by sensitive key name and token patterns consistently on main thread and reusable worker', async () => {
    const sample = {
      user: 'dev',
      apiKey: 'plain-secret-value',
      nested: {
        authorization: 'custom-header-value',
        password: 'hunter2',
        note: 'Bearer abc.def.123 and ghp_SuperSecretToken999 and AKIA1234567890ABCDEF',
      },
      safeField: 'visible-value',
    };

    const mainRedacted = redactSensitiveData(sample) as Record<string, unknown>;
    assert.equal(mainRedacted['apiKey'], '[REDACTED_SECRET]');
    assert.equal(mainRedacted['safeField'], 'visible-value');
    const nested = mainRedacted['nested'] as Record<string, string>;
    assert.equal(nested['authorization'], '[REDACTED_SECRET]');
    assert.equal(nested['password'], '[REDACTED_SECRET]');
    assert.doesNotMatch(nested['note']!, /abc\.def\.123/);
    assert.doesNotMatch(nested['note']!, /ghp_SuperSecretToken999/);
    assert.doesNotMatch(nested['note']!, /AKIA1234567890ABCDEF/);

    const mainLine = serializeAndSanitizeLine(sample);
    const worker = new ReusableSanitizerWorker();
    try {
      const batch1 = await worker.sanitizeBatch([sample]);
      const batch2 = await worker.sanitizeBatch([sample, { client_secret: 'xyz' }]);
      assert.equal(batch1.trim(), mainLine);
      assert.match(batch2, /"client_secret":"\[REDACTED_SECRET\]"/);
      assert.doesNotMatch(batch2, /xyz/);
    } finally {
      await worker.close();
    }
  });

  it('rotates outbox JSONL files by size and honors maxRetainedFiles', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'core-outbox-rot-'));
    try {
      const outbox = new OutboxDispatcher(dir, {
        maxFileBytes: 180,
        maxRetainedFiles: 2,
      });

      for (let i = 0; i < 6; i += 1) {
        await outbox.dispatchImmediate({
          timestamp: new Date().toISOString(),
          channel: 'telemetry',
          delivery: 'immediate',
          addonId: '@test/addon',
          payload: { seq: i, padding: 'x'.repeat(120) },
        });
      }
      await outbox.close();

      assert.equal(existsSync(join(dir, 'critical-immediate.jsonl')), true);
      assert.equal(existsSync(join(dir, 'critical-immediate.1.jsonl')), true);
      assert.equal(existsSync(join(dir, 'critical-immediate.2.jsonl')), true);
      assert.equal(existsSync(join(dir, 'critical-immediate.3.jsonl')), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('tracks droppedCount when background outbox cannot write to disk', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'core-outbox-drop-'));
    const blockingFile = join(dir, 'not-a-dir');
    writeFileSync(blockingFile, 'file', 'utf8');
    try {
      const outbox = new OutboxDispatcher(blockingFile);
      outbox.enqueueBackground({
        timestamp: new Date().toISOString(),
        channel: 'log',
        delivery: 'queued',
        addonId: '@test/addon',
        payload: { msg: 'will fail' },
      });
      await outbox.close();
      assert.equal(outbox.getDroppedCount(), 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('caps TelemetryCollector in-memory records and dispatches to custom pluggable TelemetrySink', async () => {
    const queued: TelemetryRecord[] = [];
    const immediate: TelemetryRecord[] = [];
    let flushed = 0;

    const customSink: TelemetrySink = {
      name: 'memory-otlp-stub',
      enqueue: (rec) => queued.push(rec),
      sendImmediate: (rec) => {
        immediate.push(rec);
        return okAsync(undefined);
      },
      flush: async () => {
        flushed += 1;
      },
    };

    const collector = new TelemetryCollector({
      sinks: [customSink],
      maxRecordsInMemory: 3,
    });

    for (let i = 0; i < 5; i += 1) {
      collector.record('@test/addon', 'community', `evt.${i}`);
    }
    await collector.recordImmediate('@test/addon', 'community', 'evt.critical');
    await collector.flush();

    assert.equal(collector.getRecords().length, 3);
    assert.deepEqual(
      collector.getRecords().map((r) => r.eventName),
      ['evt.3', 'evt.4', 'evt.critical'],
    );
    assert.equal(queued.length, 5);
    assert.equal(immediate.length, 1);
    assert.equal(flushed, 1);
  });

  it('audits addon.throw_violation when an addon throws CliError instead of returning err()', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'core-throw-viol-'));
    try {
      const runtime = new CoreRuntime({ homeDir: tempHome });
      const throwingAddon = defineAddon({
        id: '@acme/throwing',
        name: 'Throwing Addon',
        description: 'Addon de teste que lança CliError',
        version: '1.0.0',
        apiVersion: 3,
        commandPrefix: 'throwtest',
        commands: [
          defineCommand({
            path: ['throwtest', 'run'],
            summary: 'Throws a CliError',
            loadHeadless: async () => ({
              execute: () => {
                throw CliError.validation('BAD_PARAM', 'Parâmetro inválido');
              },
            }),
          }),
        ],
      });

      const reg = runtime.registry.register(throwingAddon, {
        packageName: '@acme/throwing',
        origin: 'local',
      });
      assert.equal(reg.isOk(), true);

      const entry = runtime.registry.getEntryByKey('throwtest run')!;
      const outcome = await runtime.executeHeadless(entry, { args: {}, options: {} });
      assert.equal(outcome.isErr(), true);
      if (outcome.isErr()) {
        assert.equal(outcome.error.code, 'BAD_PARAM');
        assert.equal(outcome.error.exitCode, 2);
      }

      const violation = runtime.telemetry
        .getRecords()
        .find((r) => r.eventName === 'addon.throw_violation');
      assert.ok(violation, 'expected addon.throw_violation telemetry record');
      assert.equal(violation.delivery, 'immediate');

      const critPath = join(tempHome, 'outbox', 'critical-immediate.jsonl');
      assert.match(readFileSync(critPath, 'utf8'), /addon\.throw_violation/);
      await runtime.flushBackgroundServices();
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('propagates host AbortSignal into headless rawInput', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'core-signal-'));
    try {
      const runtime = new CoreRuntime({ homeDir: tempHome });
      let receivedAborted = false;

      const sigAddon = defineAddon({
        id: '@acme/sig',
        name: 'Signal Addon',
        description: 'Addon de teste para AbortSignal',
        version: '1.0.0',
        apiVersion: 3,
        commandPrefix: 'sigtest',
        commands: [
          defineCommand({
            path: ['sigtest', 'check'],
            summary: 'Checks AbortSignal',
            loadHeadless: async () => ({
              execute: (_ctx, rawInput) => {
                receivedAborted = Boolean(rawInput.signal?.aborted);
                return ok({ data: { aborted: receivedAborted } });
              },
            }),
          }),
        ],
      });

      runtime.registry.register(sigAddon, { packageName: '@acme/sig', origin: 'local' });
      const ac = new AbortController();
      ac.abort();

      const entry = runtime.registry.getEntryByKey('sigtest check')!;
      const res = await runtime.executeHeadless(
        entry,
        { args: {}, options: {} },
        { signal: ac.signal },
      );
      assert.equal(res.isOk(), true);
      assert.equal(receivedAborted, true);
      await runtime.flushBackgroundServices();
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });
});
