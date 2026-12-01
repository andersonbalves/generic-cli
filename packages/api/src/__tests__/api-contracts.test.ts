import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CliError,
  type PluginShortcutBinding,
  type StandardSchemaV1,
  err,
  ok,
  parseSchema,
  safeTry,
} from '../index.js';
import { createTestContext } from '../testing.js';

const mockPositiveNumberSchema: StandardSchemaV1<unknown, number> = {
  '~standard': {
    version: 1,
    vendor: 'mock-validator',
    validate(value) {
      if (typeof value === 'number' && value > 0) {
        return { value };
      }
      return { issues: [{ message: 'Must be a positive number', path: ['count'] }] };
    },
  },
};

describe('@generic-cli/api domain contracts', () => {
  it('supports safeTry with yield* short-circuiting on CliError', () => {
    const compute = (raw: unknown) =>
      safeTry(function* () {
        const count = yield* parseSchema(mockPositiveNumberSchema, raw);
        if (count > 100) {
          return err(CliError.validation('TOO_LARGE', 'Maximum allowed is 100'));
        }
        return ok(count * 2);
      });

    const success = compute(21);
    assert.equal(success.isOk(), true);
    if (success.isOk()) assert.equal(success.value, 42);

    const failed = compute(-5);
    assert.equal(failed.isErr(), true);
    if (failed.isErr()) {
      assert.equal(failed.error.category, 'VALIDATION');
      assert.equal(failed.error.exitCode, 2);
    }
  });

  it('distinguishes queued vs immediate delivery in createTestContext and enforces PluginShortcutBinding', async () => {
    const ctx = createTestContext();
    ctx.logger.info('background log');
    await ctx.logger.critical('immediate audit log');
    ctx.telemetry.track('bg_event');
    await ctx.telemetry.trackImmediate('critical_event');

    assert.equal(ctx.capturedLogs[0]?.delivery, 'queued');
    assert.equal(ctx.capturedLogs[1]?.delivery, 'immediate');
    assert.equal(ctx.capturedTelemetry[0]?.delivery, 'queued');
    assert.equal(ctx.capturedTelemetry[1]?.delivery, 'immediate');

    const shortcut: PluginShortcutBinding = {
      key: 's',
      action: 'Alternar escopo',
      handler: () => {},
    };
    assert.equal(shortcut.key, 's');
  });
});
