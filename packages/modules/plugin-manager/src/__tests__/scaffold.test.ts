import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CURRENT_API_VERSION } from '@generic-cli/api';
import { createTestContext } from '@generic-cli/api/testing';
import { execute as initCliPlugin } from '../commands/init-cli-plugin.js';
import { introspectLiveSdkVersions } from '../scaffold/introspect-sdk-versions.js';

describe('@generic-cli/plugin-manager init cli-plugin scaffolder', () => {
  it('introspects live SDK versions and generates Headless-only vs TUI+Headless scaffolds', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'scaffold-unit-'));
    try {
      const versions = introspectLiveSdkVersions();
      assert.equal(versions.apiVersion, CURRENT_API_VERSION);

      const ctx = createTestContext({
        pluginId: '@generic-cli/plugin-manager',
        cwd: tempRoot,
      });

      const headlessRes = initCliPlugin(ctx, {
        args: { packageName: '@team/plugin-audit' },
        options: {
          command: 'audit run',
          headlessOnly: true,
          dir: './audit',
        },
      });

      assert.equal(headlessRes.isOk(), true);
      const pkgJson = JSON.parse(
        readFileSync(join(tempRoot, 'audit', 'package.json'), 'utf8'),
      ) as {
        peerDependencies: Record<string, string>;
      };

      assert.ok(pkgJson.peerDependencies['@generic-cli/api']);
      assert.equal(pkgJson.peerDependencies['@generic-cli/components'], undefined);
      assert.equal(pkgJson.peerDependencies['react'], undefined);
      assert.equal(existsSync(join(tempRoot, 'audit', 'AGENTS.md')), true);
      assert.equal(existsSync(join(tempRoot, 'audit', 'README.md')), true);

      // Re-running on existing non-empty dir without --force returns CONFLICT
      const conflictRes = initCliPlugin(ctx, {
        args: { packageName: '@team/plugin-audit' },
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
