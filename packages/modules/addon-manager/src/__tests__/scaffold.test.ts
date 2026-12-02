import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CURRENT_API_VERSION } from '@generic-cli/api';
import { createTestContext } from '@generic-cli/api/testing';
import { execute as initAddon } from '../commands/init-addon.js';
import { introspectLiveSdkVersions } from '../scaffold/introspect-sdk-versions.js';

describe('@generic-cli/addon-manager init addon scaffolder', () => {
  it('introspects live SDK versions and generates Headless-only vs TUI+Headless scaffolds', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'scaffold-unit-'));
    try {
      const versions = introspectLiveSdkVersions();
      assert.equal(versions.apiVersion, CURRENT_API_VERSION);

      const ctx = createTestContext({
        addonId: '@generic-cli/addon-manager',
        cwd: tempRoot,
      });

      const headlessRes = initAddon(ctx, {
        args: { packageName: '@team/addon-audit' },
        options: {
          command: 'audit run',
          headlessOnly: true,
          dir: './audit',
        },
      });

      assert.equal(headlessRes.isOk(), true);
      const pkgJson = JSON.parse(readFileSync(join(tempRoot, 'audit', 'package.json'), 'utf8')) as {
        peerDependencies: Record<string, string>;
      };

      assert.ok(pkgJson.peerDependencies['@generic-cli/api']);
      assert.equal(pkgJson.peerDependencies['@generic-cli/components'], undefined);
      assert.equal(pkgJson.peerDependencies['react'], undefined);
      assert.equal(existsSync(join(tempRoot, 'audit', 'AGENTS.md')), true);
      assert.equal(existsSync(join(tempRoot, 'audit', 'README.md')), true);

      // Git hooks & quality tooling are part of every generated addon
      const typedPkgJson = pkgJson as unknown as {
        scripts: Record<string, string>;
        devDependencies: Record<string, string>;
      };
      assert.match(typedPkgJson.scripts['prepare'] ?? '', /lefthook install/);
      assert.ok(typedPkgJson.devDependencies['lefthook']);
      assert.ok(typedPkgJson.devDependencies['lint-staged']);
      assert.ok(typedPkgJson.devDependencies['@commitlint/cli']);
      for (const file of [
        '.oxlintrc.json',
        '.prettierrc.json',
        '.lintstagedrc.json',
        'lefthook.yml',
        'commitlint.config.mjs',
        'pnpm-workspace.yaml',
      ]) {
        assert.equal(existsSync(join(tempRoot, 'audit', file)), true, `missing ${file}`);
      }
      const oxlintConfig = JSON.parse(
        readFileSync(join(tempRoot, 'audit', '.oxlintrc.json'), 'utf8'),
      ) as { overrides: ReadonlyArray<{ rules: Record<string, unknown> }> };
      assert.match(JSON.stringify(oxlintConfig), /no-restricted-imports/);
      assert.match(readFileSync(join(tempRoot, 'audit', 'lefthook.yml'), 'utf8'), /pre-commit/);

      // Re-running on existing non-empty dir without --force returns CONFLICT
      const conflictRes = initAddon(ctx, {
        args: { packageName: '@team/addon-audit' },
        options: { dir: './audit' },
      });
      assert.equal(conflictRes.isErr(), true);
      if (conflictRes.isErr()) {
        assert.equal(conflictRes.error.category, 'CONFLICT');
      }
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
