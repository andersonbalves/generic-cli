import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { defineAddon, defineCommand, ok } from '@generic-cli/api';
import {
  AddonSecretsStore,
  CoreRuntime,
  createAuthService,
  resolveValidatedAddonSettings,
} from '../index.js';

describe('@generic-cli/core Phase 3 (addon configFields validation, secrets 0600, auth scopes)', () => {
  it('validates addon settings against configFields, applies defaults, and separates secrets into 0600 secrets.yaml', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'core-p3-cfg-'));
    try {
      // Seed config.yaml with an invalid enum value for `mode` — must be discarded in favor of default
      writeFileSync(
        join(tempHome, 'config.yaml'),
        `cli:\n  theme: dark\n'@acme/deploy':\n  mode: invalid-value\n  retries: 3\n`,
        'utf8',
      );

      const runtime = new CoreRuntime({ homeDir: tempHome });
      const addon = defineAddon({
        id: '@acme/deploy',
        name: 'Deploy Addon',
        version: '1.0.0',
        apiVersion: 3,
        description: 'Addon com configFields e campo secreto',
        commandPrefix: 'deploy',
        configFields: [
          {
            key: 'mode',
            type: 'enum',
            choices: ['fast', 'safe'],
            defaultValue: 'safe',
            description: 'Modo de deploy',
          },
          {
            key: 'retries',
            type: 'number',
            defaultValue: 1,
            description: 'Número de tentativas',
          },
          {
            key: 'apiToken',
            type: 'string',
            secret: true,
            description: 'Token secreto da API externa',
          },
        ],
        commands: [
          defineCommand({
            path: ['deploy', 'status'],
            summary: 'Lê settings validados',
            loadHeadless: async () => ({
              execute: (ctx) => ok({ data: ctx.config.getAddonSettings() }),
            }),
          }),
        ],
      });

      const reg = runtime.registry.register(addon, {
        packageName: '@acme/deploy',
        origin: 'local',
      });
      assert.equal(reg.isOk(), true);

      // Build PlatformContext-like settings port via a mock module
      const mod = defineAddon({
        id: '@generic-cli/test-mod',
        name: 'Test Mod',
        version: '1.0.0',
        apiVersion: 3,
        description: 'Módulo de teste',
        commands: [
          defineCommand({
            path: ['config', 'noop'],
            summary: 'Noop',
            loadHeadless: async () => ({ execute: () => ok({ data: {} }) }),
          }),
        ],
      });
      const modReg = runtime.registry.register(mod, {
        packageName: '@generic-cli/test-mod',
        origin: 'local',
        builtin: true,
        isPlatformModule: true,
      });
      assert.equal(modReg.isOk(), true);

      const platCtx = runtime.createPlatformContext(modReg._unsafeUnwrap());

      // Invalid value in config.yaml falls back to defaultValue ('safe')
      const initialView = platCtx.platform.settings.getAddonSettingsView('@acme/deploy');
      assert.equal(initialView.isOk(), true);
      if (initialView.isOk()) {
        assert.equal(initialView.value.values['mode'], 'safe');
        assert.equal(initialView.value.values['retries'], 3);
      }

      // Reject invalid enum choice on set
      const badSet = platCtx.platform.settings.setAddonSetting('@acme/deploy', 'mode', 'turbo');
      assert.equal(badSet.isErr(), true);
      if (badSet.isErr()) {
        assert.equal(badSet.error.code, 'INVALID_ADDON_CONFIG_VALUE');
      }

      // Secret field goes to secrets.yaml (0600), NEVER config.yaml, and is masked in view
      const secretSet = platCtx.platform.settings.setAddonSetting(
        '@acme/deploy',
        'apiToken',
        'super-secret-api-key',
      );
      assert.equal(secretSet.isOk(), true);
      const secretsPath = join(tempHome, 'secrets.yaml');
      assert.equal(existsSync(secretsPath), true);
      assert.equal(statSync(secretsPath).mode & 0o777, 0o600);
      assert.doesNotMatch(readFileSync(join(tempHome, 'config.yaml'), 'utf8'), /super-secret-api-key/);
      assert.match(readFileSync(secretsPath, 'utf8'), /super-secret-api-key/);

      const afterView = platCtx.platform.settings.getAddonSettingsView('@acme/deploy');
      assert.equal(afterView.isOk(), true);
      if (afterView.isOk()) {
        assert.equal(afterView.value.values['apiToken'], '••••••');
      }

      // The addon itself receives the real validated secret & defaults via ctx.config.getAddonSettings()
      const addonEntry = runtime.registry.getEntryByKey('deploy status')!;
      const run = await runtime.executeHeadless(addonEntry, { args: {}, options: {} });
      assert.equal(run.isOk(), true);
      if (run.isOk()) {
        assert.deepEqual(run.value.data, {
          mode: 'safe',
          retries: 3,
          apiToken: 'super-secret-api-key',
        });
      }

      // Direct unit sanity check for AddonSecretsStore + resolveValidatedAddonSettings
      const reopened = new AddonSecretsStore(secretsPath);
      assert.equal(reopened.getAddonSecrets('@acme/deploy')['apiToken'], 'super-secret-api-key');
      const direct = resolveValidatedAddonSettings({ retries: 'not-a-number' }, {}, addon.configFields);
      assert.equal(direct['retries'], 1);

      await runtime.flushBackgroundServices();
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('enforces required scopes in AuthPort broker', async () => {
    const auth = createAuthService({ GENERIC_CLI_AUTH_SCOPES: 'skills:read' });

    const okRes = await auth.requireSession({ scopes: ['skills:read'] });
    assert.equal(okRes.isOk(), true);

    const denied = await auth.requireSession({ scopes: ['skills:write'] });
    assert.equal(denied.isErr(), true);
    if (denied.isErr()) {
      assert.equal(denied.error.code, 'INSUFFICIENT_SCOPES');
      assert.equal(denied.error.exitCode, 3);
    }

    const withDenied = await auth.withSession(
      () => ok('never').asyncAndThen(() => { throw new Error('unreachable'); }),
      { scopes: ['addons:manage'] },
    );
    assert.equal(withDenied.isErr(), true);
    if (withDenied.isErr()) {
      assert.equal(withDenied.error.code, 'INSUFFICIENT_SCOPES');
    }
  });
});
