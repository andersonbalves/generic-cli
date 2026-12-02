import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CliError,
  CURRENT_API_VERSION,
  type AddonShortcutBinding,
  type StandardSchemaV1,
  err,
  ok,
  okAsync,
  parseSchema,
  safeTry,
  tuiWhenFlag,
  tuiWhenInteractive,
  tuiWhenMissingArgs,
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

  it('exposes the auth broker and env allow-list per granted permissions', async () => {
    const granted = createTestContext({
      addonId: '@test/granted',
      env: { ACME_API_URL: 'https://api.acme.internal', OTHER_SECRET: 'x' },
    });

    const session = await granted.auth.requireSession();
    assert.equal(session.isOk(), true);
    if (session.isOk()) {
      assert.equal('token' in session.value, false, 'raw credential must never be exposed');
    }
    assert.equal(granted.config.getEnv('ACME_API_URL'), 'https://api.acme.internal');
    assert.equal(granted.config.getEnv('OTHER_SECRET'), 'x');
    assert.equal(granted.config.getCliSettings().showFarewell, true);
    assert.equal('installedAddons' in granted.config.getCliSettings(), false);

    const outcome = await granted.auth.withSession((session) =>
      okAsync(session.userName),
    );
    assert.equal(outcome.isOk(), true);
    if (outcome.isOk()) assert.equal(outcome.value, 'dev.tester');
  });

  it('denies auth and env capabilities when not granted', async () => {
    const denied = createTestContext({
      addonId: '@test/denied',
      trustTier: 'community',
      env: { ACME_API_URL: 'https://api.acme.internal' },
      grantedPermissions: { auth: false, env: [] },
    });

    const session = await denied.auth.requireSession();
    assert.equal(session.isErr(), true);
    if (session.isErr()) {
      assert.equal(session.error.code, 'CAPABILITY_DENIED');
      assert.equal(session.error.exitCode, 3);
    }
    assert.equal(denied.config.getEnv('ACME_API_URL'), undefined);
    assert.deepEqual(denied.permissions, { auth: false, env: [] });

    const shortcut: AddonShortcutBinding = {
      key: 's',
      action: 'Alternar escopo',
      handler: () => {},
    };
    assert.equal(shortcut.key, 's');
    assert.equal(CURRENT_API_VERSION, 3);
  });

  it('provides resolveMode helpers and checks auth session scopes', async () => {
    const ttyEnv = { isTTY: true, isCI: false, forceNoTui: false, jsonOutput: false };
    const ciEnv = { isTTY: true, isCI: true, forceNoTui: false, jsonOutput: false };
    const simEnv = {
      isTTY: true,
      isCI: false,
      forceNoTui: false,
      jsonOutput: false,
      simulateTui: true,
    };

    const byMissing = tuiWhenMissingArgs(['target']);
    assert.equal(byMissing({ args: {}, options: {} }, ttyEnv), 'tui');
    assert.equal(byMissing({ args: { target: 'app' }, options: {} }, ttyEnv), 'headless');
    assert.equal(byMissing({ args: {}, options: {} }, ciEnv), 'headless');
    assert.equal(byMissing({ args: { target: 'app' }, options: {} }, simEnv), 'tui');

    const byFlag = tuiWhenFlag('interactive');
    assert.equal(byFlag({ args: {}, options: { interactive: false } }, ttyEnv), 'headless');
    assert.equal(byFlag({ args: {}, options: { interactive: true } }, ttyEnv), 'tui');
    assert.equal(byFlag({ args: {}, options: {} }, simEnv), 'tui');

    const alwaysTui = tuiWhenInteractive();
    assert.equal(alwaysTui({ args: {}, options: {} }, ttyEnv), 'tui');
    assert.equal(alwaysTui({ args: {}, options: {} }, ciEnv), 'headless');

    const ctx = createTestContext();
    const okScope = await ctx.auth.requireSession({ scopes: ['skills:read'] });
    assert.equal(okScope.isOk(), true);

    const missingScope = await ctx.auth.requireSession({ scopes: ['admin:root'] });
    assert.equal(missingScope.isErr(), true);
    if (missingScope.isErr()) {
      assert.equal(missingScope.error.code, 'INSUFFICIENT_SCOPES');
      assert.equal(missingScope.error.exitCode, 3);
    }
  });
});
