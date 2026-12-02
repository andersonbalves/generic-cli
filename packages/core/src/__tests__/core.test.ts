import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  CURRENT_API_VERSION,
  type LegacyPluginManifestV1,
  type PluginManifest,
  ok,
} from '@generic-cli/api';
import { CliConfigStore, CoreRuntime, loadThemeWithFallback } from '../index.js';

describe('@generic-cli/core domain services, Outbox Worker, and ConfigStore', () => {
  it('loads valid YAML theme and safely falls back on invalid YAML', () => {
    const validPath = resolve(process.cwd(), 'themes/catppuccin-mocha.yaml');
    const validRes = loadThemeWithFallback(validPath);
    assert.equal(validRes.fallbackWarning, undefined);
    assert.equal(validRes.theme.name, 'catppuccin-mocha-custom');

    const invalidPath = resolve(process.cwd(), 'themes/invalid-example.yaml');
    const invalidRes = loadThemeWithFallback(invalidPath);
    assert.equal(invalidRes.theme.name, 'dark');
    assert.match(invalidRes.fallbackWarning ?? '', /Tema YAML inválido/);
  });

  it('persists ~/.generic-cli/config.yaml, discovers ~/.generic-cli/themes/*.yaml, and preserves plugin roots', () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'generic-cli-home-'));
    try {
      const themesDir = join(tempHome, 'themes');
      mkdirSync(themesDir, { recursive: true });

      const sourceTheme = readFileSync(
        resolve(process.cwd(), 'themes/catppuccin-mocha.yaml'),
        'utf8',
      ).replace('name: catppuccin-mocha-custom', 'name: nord-custom');
      writeFileSync(join(themesDir, 'nord-custom.yaml'), sourceTheme, 'utf8');

      writeFileSync(
        join(tempHome, 'config.yaml'),
        [
          'cli:',
          '  theme: dark',
          '"@generic-cli/plugin-skills":',
          '  defaultScope: global',
          '',
        ].join('\n'),
        'utf8',
      );

      const store = new CliConfigStore({ homeDir: tempHome });
      assert.equal(
        store.getPluginRootSettings('@generic-cli/plugin-skills')['defaultScope'],
        'global',
      );

      const setRes = store.setCliSetting('theme', 'nord-custom');
      assert.equal(setRes.isOk(), true);

      const reloaded = new CliConfigStore({ homeDir: tempHome });
      assert.equal(reloaded.getCliSettings().theme, 'nord-custom');
      assert.equal(
        reloaded.getPluginRootSettings('@generic-cli/plugin-skills')['defaultScope'],
        'global',
      );
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('dispatches background queue via Worker Thread PII sanitizer vs immediate critical flush', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'generic-cli-outbox-'));
    try {
      const runtime = new CoreRuntime({ homeDir: tempHome });

      runtime.telemetry.record('@generic-cli/plugin-skills', 'official', 'skill.bg_test', {
        secretLeak: 'tok_super_secret_token_999',
      });
      await runtime.telemetry.recordImmediate(
        '@generic-cli/plugin-manager',
        'official',
        'plugin.critical_audit',
        { token: 'ghp_1234567890abcdef' },
      );

      await runtime.flushBackgroundServices();

      const bgFile = join(tempHome, 'outbox', 'background-queue.jsonl');
      const critFile = join(tempHome, 'outbox', 'critical-immediate.jsonl');

      assert.equal(existsSync(bgFile), true);
      assert.equal(existsSync(critFile), true);

      const bgContent = readFileSync(bgFile, 'utf8');
      const critContent = readFileSync(critFile, 'utf8');

      assert.match(bgContent, /\[REDACTED_SECRET\]/);
      assert.doesNotMatch(bgContent, /tok_super_secret_token_999/);
      assert.match(critContent, /\[REDACTED_SECRET\]/);
      assert.doesNotMatch(critContent, /ghp_1234567890abcdef/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('adapts deprecated apiVersion 1 plugins and isolates rogue plugin crashes via Host Safety Net', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'generic-cli-safety-'));
    try {
      const runtime = new CoreRuntime({ homeDir: tempHome });

      const legacyV1: LegacyPluginManifestV1 = {
        id: '@community/legacy-plugin',
        name: 'Legacy Plugin',
        version: '0.1.0',
        apiVersion: 1,
        description: 'Legacy v1 manifest',
        legacyCommands: [
          {
            commandPath: 'legacy ping',
            summary: 'Ping command',
            run: () => ok({ data: { pong: true }, message: 'pong!' }),
          },
        ],
      };

      const regV1 = runtime.registry.register(legacyV1);
      assert.equal(regV1.isOk(), true);

      const rogueManifest: PluginManifest = {
        id: '@foo/rogue',
        name: 'Rogue',
        version: '1.0.0',
        apiVersion: CURRENT_API_VERSION,
        description: 'Throws unexpectedly',
        commandPrefix: 'rogue',
        commands: [
          {
            path: ['rogue', 'boom'],
            summary: 'Explodes',
            loadHeadless: async () => ({
              execute: () => {
                throw new Error('Unexpected null pointer inside rogue plugin');
              },
            }),
          },
        ],
      };

      runtime.registry.register(rogueManifest);
      const rogueEntry = runtime.registry
        .listCommands()
        .find((c) => c.key === 'rogue boom')!;
      const result = await runtime.executeHeadless(rogueEntry, { args: {}, options: {} });

      assert.equal(result.isErr(), true);
      if (result.isErr()) {
        assert.equal(result.error.code, 'UNHANDLED_PLUGIN_EXCEPTION');
      }
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });
});
