import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CURRENT_API_VERSION,
  type LegacyAddonManifestV1,
  type AddonManifest,
  ok,
} from '@generic-cli/api';
import { CliConfigStore, CoreRuntime, loadThemeWithFallback } from '../index.js';

/** Repo-root fixture paths relative to this test file (works from src/ and dist/). */
const repoTheme = (name: string) =>
  fileURLToPath(new URL(`../../../../themes/${name}`, import.meta.url));

describe('@generic-cli/core domain services, Outbox Worker, and ConfigStore', () => {
  it('loads valid YAML theme and safely falls back on invalid YAML', () => {
    const validPath = repoTheme('catppuccin-mocha.yaml');
    const validRes = loadThemeWithFallback(validPath);
    assert.equal(validRes.fallbackWarning, undefined);
    assert.equal(validRes.theme.name, 'catppuccin-mocha-custom');

    const invalidPath = repoTheme('invalid-example.yaml');
    const invalidRes = loadThemeWithFallback(invalidPath);
    assert.equal(invalidRes.theme.name, 'dark');
    assert.match(invalidRes.fallbackWarning ?? '', /Tema YAML inválido/);
  });

  it('persists ~/.generic-cli/config.yaml, discovers ~/.generic-cli/themes/*.yaml, and preserves addon roots', () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'generic-cli-home-'));
    try {
      const themesDir = join(tempHome, 'themes');
      mkdirSync(themesDir, { recursive: true });

      const sourceTheme = readFileSync(repoTheme('catppuccin-mocha.yaml'), 'utf8').replace(
        'name: catppuccin-mocha-custom',
        'name: nord-custom',
      );
      writeFileSync(join(themesDir, 'nord-custom.yaml'), sourceTheme, 'utf8');

      writeFileSync(
        join(tempHome, 'config.yaml'),
        [
          'cli:',
          '  theme: dark',
          '"@generic-cli/addon-skills":',
          '  defaultScope: global',
          '',
        ].join('\n'),
        'utf8',
      );

      const store = new CliConfigStore({ homeDir: tempHome });
      assert.equal(
        store.getAddonRootSettings('@generic-cli/addon-skills')['defaultScope'],
        'global',
      );

      const setRes = store.setCliSetting('theme', 'nord-custom');
      assert.equal(setRes.isOk(), true);

      const reloaded = new CliConfigStore({ homeDir: tempHome });
      assert.equal(reloaded.getCliSettings().theme, 'nord-custom');
      assert.equal(
        reloaded.getAddonRootSettings('@generic-cli/addon-skills')['defaultScope'],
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

      runtime.telemetry.record('@generic-cli/addon-skills', 'official', 'skill.bg_test', {
        secretLeak: 'tok_super_secret_token_999',
      });
      await runtime.telemetry.recordImmediate(
        '@generic-cli/addon-manager',
        'official',
        'addon.critical_audit',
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

  it('adapts deprecated apiVersion 1 addons and isolates rogue addon crashes via Host Safety Net', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'generic-cli-safety-'));
    try {
      const runtime = new CoreRuntime({ homeDir: tempHome });

      const legacyV1: LegacyAddonManifestV1 = {
        id: '@community/legacy-addon',
        name: 'Legacy Addon',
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

      const rogueManifest: AddonManifest = {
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
                throw new Error('Unexpected null pointer inside rogue addon');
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
        assert.equal(result.error.code, 'UNHANDLED_ADDON_EXCEPTION');
      }
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });
});
