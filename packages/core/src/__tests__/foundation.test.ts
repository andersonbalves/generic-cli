import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CURRENT_API_VERSION, type CliError, CliError as CliErrorClass, ok } from '@generic-cli/api';
import { CliConfigStore, CoreRuntime } from '../index.js';
import { normalizeCliError } from '../runtime/normalize-error.js';
import { resolveGrantedPermissions } from '../runtime/capability-policy.js';
import { computeTrustTier } from '../plugins/trust.js';
import { parseInstallSpec } from '../plugins/install-spec.js';
import { validateCommandNamespace } from '../plugins/command-namespace.js';
import { ensurePluginHome, readPluginHomeDependencies, resolvePluginHomePaths } from '../plugins/plugin-home.js';

describe('@generic-cli/core plugin foundation', () => {
  it('parses install specs and rejects git/URL/user-repo sources', () => {
    const validName = parseInstallSpec('@acme/plugin-x');
    assert.equal(validName.isOk(), true);
    if (validName.isOk() && validName.value.kind === 'registry') {
      assert.equal(validName.value.name, '@acme/plugin-x');
      assert.equal(validName.value.versionSpec, undefined);
    }

    const validVersion = parseInstallSpec('@acme/plugin-x@1.4.2');
    assert.equal(validVersion.isOk(), true);
    if (validVersion.isOk() && validVersion.value.kind === 'registry') {
      assert.equal(validVersion.value.versionSpec, '1.4.2');
    }

    const tarball = parseInstallSpec('./dist/acme-x-1.2.0.tgz');
    assert.equal(tarball.isOk(), true);
    if (tarball.isOk()) assert.equal(tarball.value.kind, 'tarball');

    for (const rejected of [
      'git+https://github.com/acme/x',
      'github:acme/x',
      'acme/x',
      'https://example.com/x.tgz',
      'npm:acme/x',
    ]) {
      const res = parseInstallSpec(rejected);
      assert.equal(res.isErr(), true, `"${rejected}" must be rejected`);
      if (res.isErr()) assert.equal(res.error.code, 'UNSUPPORTED_INSTALL_SOURCE');
    }
  });

  it('computes trust from catalog + origin + registry host, never from the id', () => {
    const catalogEntry = {
      packageName: '@generic-cli/plugin-spec-driven',
      label: 'Spec Driven',
      category: 'Engenharia',
      builtin: false,
      preinstalled: false,
    };

    const official = computeTrustTier({
      packageName: '@generic-cli/plugin-spec-driven',
      origin: 'registry',
      resolvedUrl: 'https://artifactory.corp/artifactory/api/npm/npm/x/-/x.tgz',
      catalogEntry,
      trustedRegistries: ['artifactory.corp'],
    });
    assert.equal(official.trustTier, 'official');

    const wrongRegistry = computeTrustTier({
      packageName: '@generic-cli/plugin-spec-driven',
      origin: 'registry',
      resolvedUrl: 'https://evil.example/x.tgz',
      catalogEntry,
      trustedRegistries: ['artifactory.corp'],
    });
    assert.equal(wrongRegistry.trustTier, 'community');

    const outOfCatalog = computeTrustTier({
      packageName: '@generic-cli/plugin-totally-legit',
      origin: 'registry',
      resolvedUrl: 'https://artifactory.corp/x.tgz',
      catalogEntry: null,
      trustedRegistries: [],
    });
    assert.equal(outOfCatalog.trustTier, 'community');

    const tarballOrigin = computeTrustTier({
      packageName: '@generic-cli/plugin-spec-driven',
      origin: 'tarball',
      catalogEntry,
      trustedRegistries: [],
    });
    assert.equal(tarballOrigin.trustTier, 'community');

    const builtin = computeTrustTier({
      packageName: '@generic-cli/plugin-skills',
      origin: 'local',
      builtin: true,
      catalogEntry: null,
      trustedRegistries: [],
    });
    assert.equal(builtin.trustTier, 'builtin');
  });

  it('applies the capability policy: tarball denies auth, env needs grant ∩ declared', () => {
    const communityGranted = resolveGrantedPermissions({
      trustTier: 'community',
      origin: 'registry',
      declared: { auth: true, env: ['A', 'B'] },
      grant: { auth: true, env: ['A'] },
    });
    assert.deepEqual(communityGranted, { auth: true, env: ['A'] });

    const tarballOrigin = resolveGrantedPermissions({
      trustTier: 'community',
      origin: 'tarball',
      declared: { auth: true, env: ['A'] },
      grant: { auth: true, env: ['A'] },
    });
    assert.equal(tarballOrigin.auth, false, 'tarball origin must deny auth');
    assert.deepEqual(tarballOrigin.env, ['A']);

    const officialAuto = resolveGrantedPermissions({
      trustTier: 'official',
      origin: 'registry',
      declared: { auth: true, env: ['X'] },
    });
    assert.deepEqual(officialAuto, { auth: true, env: ['X'] });

    const withoutGrant = resolveGrantedPermissions({
      trustTier: 'community',
      origin: 'registry',
      declared: { auth: true, env: ['A'] },
    });
    assert.deepEqual(withoutGrant, { auth: false, env: [] });
  });

  it('enforces the command namespace rules', () => {
    const okGoverned = validateCommandNamespace({
      manifestId: '@acme/x',
      paths: [['install', 'skill']],
      isPlatformModule: false,
    });
    assert.equal(okGoverned.isOk(), true);

    const reservedForModule = validateCommandNamespace({
      manifestId: '@acme/x',
      paths: [['config', 'get']],
      isPlatformModule: false,
    });
    assert.equal(reservedForModule.isErr(), true);
    if (reservedForModule.isErr()) {
      assert.equal(reservedForModule.error.code, 'COMMAND_NAMESPACE_RESERVED');
    }

    const prefixRequired = validateCommandNamespace({
      manifestId: '@acme/deploy',
      paths: [['deploy', 'app']],
      isPlatformModule: false,
    });
    assert.equal(prefixRequired.isErr(), true);
    if (prefixRequired.isErr()) assert.equal(prefixRequired.error.code, 'PLUGIN_PREFIX_REQUIRED');

    const prefixMatch = validateCommandNamespace({
      manifestId: '@acme/deploy',
      commandPrefix: 'deploy',
      paths: [['deploy', 'app']],
      isPlatformModule: false,
    });
    assert.equal(prefixMatch.isOk(), true);

    const governedLeaf = validateCommandNamespace({
      manifestId: '@acme/x',
      commandPrefix: 'install',
      paths: [['install']],
      isPlatformModule: false,
    });
    assert.equal(governedLeaf.isErr(), true);
  });

  it('rejects malformed manifests, id mismatch and prefix collisions without crashing the registry', () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'foundation-registry-'));
    try {
      const runtime = new CoreRuntime({ homeDir: tempHome });

      const malformed = runtime.registry.register({
        id: '@acme/broken',
        name: 'Broken',
        version: '1.0.0',
        apiVersion: 3,
        description: 'missing commands',
      });
      assert.equal(malformed.isErr(), true);
      if (malformed.isErr()) {
        assert.equal(malformed.error.code, 'INVALID_PLUGIN_MANIFEST');
      }

      const mismatch = runtime.registry.register(
        {
          id: '@acme/other',
          name: 'Other',
          version: '1.0.0',
          apiVersion: CURRENT_API_VERSION,
          description: 'x',
          commandPrefix: 'deploy',
          commands: [
            {
              path: ['deploy', 'app'],
              summary: 'x',
              loadHeadless: async () => ({ execute: () => ok({ data: {} }) }),
            },
          ],
        },
        { packageName: '@acme/deploy' },
      );
      assert.equal(mismatch.isErr(), true);
      if (mismatch.isErr()) assert.equal(mismatch.error.code, 'PLUGIN_ID_MISMATCH');

      const validManifest = {
        id: '@acme/first',
        name: 'First',
        version: '1.0.0',
        apiVersion: CURRENT_API_VERSION,
        description: 'x',
        commandPrefix: 'deploy',
        commands: [
          {
            path: ['deploy', 'app'],
            summary: 'x',
            loadHeadless: async () => ({ execute: () => ok({ data: {} }) }),
          },
        ],
      };
      assert.equal(runtime.registry.register(validManifest, { packageName: '@acme/first' }).isOk(), true);

      const prefixCollision = runtime.registry.register(
        {
          ...validManifest,
          id: '@acme/second',
          name: 'Second',
          commands: [
            {
              path: ['deploy', 'run'],
              summary: 'x',
              loadHeadless: async () => ({ execute: () => ok({ data: {} }) }),
            },
          ],
        },
        { packageName: '@acme/second' },
      );
      assert.equal(prefixCollision.isErr(), true);
      if (prefixCollision.isErr()) assert.equal(prefixCollision.error.code, 'COMMAND_PREFIX_COLLISION');
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('normalizes out-of-contract plugin errors so exit codes are never 0 by accident', () => {
    const fake = { _tag: 'CliError', category: 'WHATEVER', code: 'FAKE', message: 'duck-typed' };
    const normalized = normalizeCliError(fake);
    assert.equal(normalized.category, 'INTERNAL');
    assert.equal(normalized.exitCode, 1);

    const valid = CliErrorClass.notFound('X', 'y');
    assert.equal(normalizeCliError(valid), valid);
  });

  it('blocks config writes on invalid yaml (with backup) and preserves comments/roots on save', () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'foundation-config-'));
    try {
      const configPath = join(tempHome, 'config.yaml');
      writeFileSync(
        configPath,
        [
          '# my precious comment',
          'cli:',
          '  theme: dracula',
          '  telemetryEnabled: "yes-please"',
          '"@acme/foo":',
          '  endpoint: https://example.internal',
          '"@acme/scalar-root": [a, b]',
          '',
        ].join('\n'),
        'utf8',
      );

      const store = new CliConfigStore({ homeDir: tempHome });
      assert.equal(store.isConfigInvalid, true);
      assert.match(store.getLoadWarning() ?? '', /Escritas bloqueadas/);

      const blocked = store.setCliSetting('showFarewell', true);
      assert.equal(blocked.isErr(), true);
      if (blocked.isErr()) assert.equal(blocked.error.code, 'CONFIG_INVALID');

      // The original file was NOT overwritten with defaults.
      const content = new TextDecoder().decode(readFileSync(configPath));
      assert.match(content, /my precious comment/);
      assert.match(content, /dracula/);

      const backups = readdirSync(tempHome).filter((name) => name.startsWith('config.yaml.bak-'));
      assert.ok(backups.length > 0, 'a backup must be created');

      // Fixed file → writes resume, comments and non-object roots are preserved.
      writeFileSync(
        configPath,
        [
          '# my precious comment',
          'cli:',
          '  theme: dracula',
          '"@acme/foo":',
          '  endpoint: https://example.internal',
          '"@acme/scalar-root": [a, b]',
          '',
        ].join('\n'),
        'utf8',
      );
      const fixed = new CliConfigStore({ homeDir: tempHome });
      assert.equal(fixed.isConfigInvalid, false);
      const saved = fixed.setCliSetting('showFarewell', false);
      assert.equal(saved.isOk(), true);

      const after = new TextDecoder().decode(readFileSync(configPath));
      assert.match(after, /my precious comment/);
      assert.match(after, /@acme\/scalar-root/);
      assert.match(after, /endpoint: https:\/\/example\.internal/);
      assert.match(after, /showFarewell: false/);
      assert.equal(fixed.getCliSettings().theme, 'dracula');
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('records, toggles and revokes installed plugin registry entries', () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'foundation-registry-entry-'));
    try {
      const store = new CliConfigStore({ homeDir: tempHome });

      const upserted = store.upsertInstalledPlugin({
        packageName: '@acme/plugin-x',
        trustTier: 'community',
        enabled: true,
        installedAt: '2026-12-01T00:00:00.000Z',
        version: '1.2.3',
        origin: 'tarball',
        source: 'sha512-abc',
        permissions: { auth: false, env: ['X'] },
      });
      assert.equal(upserted.isOk(), true);

      assert.equal(store.getInstalledPluginEntry('@acme/plugin-x')?.version, '1.2.3');

      const perms = store.setPluginPermissions('@acme/plugin-x', { auth: true, env: ['X'] });
      assert.equal(perms.isOk(), true);
      assert.equal(store.getInstalledPluginEntry('@acme/plugin-x')?.permissions?.auth, true);

      assert.equal(store.removeInstalledPlugin('@acme/plugin-x').isOk(), true);
      assert.equal(store.getInstalledPluginEntry('@acme/plugin-x'), undefined);
      assert.equal(store.removeInstalledPlugin('@acme/plugin-x').isErr(), true);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('creates the plugin home with a private package.json and reads dependencies', () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'foundation-home-'));
    try {
      const paths = resolvePluginHomePaths(tempHome);
      const ensured = ensurePluginHome(paths);
      assert.equal(ensured.isOk(), true);
      assert.equal(existsSync(paths.packageJsonPath), true);

      const ensuredAgain = ensurePluginHome(paths);
      assert.equal(ensuredAgain.isOk(), true);

      mkdirSync(paths.pluginsDir, { recursive: true });
      const deps = readPluginHomeDependencies(paths);
      assert.equal(deps.isOk(), true);
      if (deps.isOk()) assert.deepEqual(deps.value, []);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('stamps CliError instances thrown by tests as valid CliError', () => {
    const err: CliError = CliErrorClass.validation('X', 'm');
    assert.equal(normalizeCliError(err), err);
  });
});
