import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { runCli } from '../index.js';

function createBufferStreams() {
  let out = '';
  let err = '';
  return {
    streams: {
      stdout: (text: string) => {
        out += text;
      },
      stderr: (text: string) => {
        err += text;
      },
    },
    getStdout: () => out,
    getStderr: () => err,
  };
}

interface FixtureOptions {
  readonly packageName: string;
  readonly commandRoot: string;
  readonly permissions?: {
    readonly auth?: boolean;
    readonly env?: readonly string[];
  };
}

/** Writes a precompiled (plain JS) plugin fixture — no build step needed. */
function makeFixturePlugin(rootDir: string, options: FixtureOptions): string {
  const packageDir = join(rootDir, options.packageName.replace('/', '__'));
  mkdirSync(packageDir, { recursive: true });
  writeFileSync(
    join(packageDir, 'package.json'),
    `${JSON.stringify(
      {
        name: options.packageName,
        version: '1.0.0',
        description: 'Test fixture plugin',
        type: 'module',
        exports: { '.': './index.js' },
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  const manifestData = {
    id: options.packageName,
    name: 'Fixture Plugin',
    version: '1.0.0',
    apiVersion: 3,
    description: 'fixture',
    ...(options.permissions ? { permissions: options.permissions } : {}),
    commandPrefix: options.commandRoot,
  };
  const commandJson = JSON.stringify({
    path: [options.commandRoot, 'ping'],
    summary: 'Probe used by the integration tests',
  });

  // Functions cannot survive JSON.stringify: the manifest file is composed as
  // a JS template with only the data parts injected.
  writeFileSync(
    join(packageDir, 'index.js'),
    `export const manifest = {
  ...${JSON.stringify(manifestData, null, 2)},
  commands: [
    {
      ...${commandJson},
      loadHeadless: async () => ({
        execute: async (ctx) => {
          const session = await ctx.auth.getSession();
          return {
            isOk: () => true,
            isErr: () => false,
            value: {
              data: {
                trustTier: ctx.trustTier,
                envValue: ctx.config.getEnv('FIXTURE_VAR') ?? null,
                authDenied: session.isErr(),
              },
            },
          };
        },
      }),
    },
  ],
};
export default manifest;
`,
    'utf8',
  );
  return packageDir;
}

function packTgz(packageDir: string, destination: string): string {
  const output = execFileSync('npm', ['pack', packageDir, '--pack-destination', destination], {
    encoding: 'utf8',
  });
  const fileName = output.trim().split('\n').at(-1)!.trim();
  return join(destination, fileName);
}

function startRegistry(
  entries: ReadonlyArray<{ readonly packageName: string; readonly tarballPath: string }>,
): Promise<{ readonly url: string; close: () => void }> {
  return new Promise((resolvePromise) => {
    const server: Server = createServer((req, res) => {
      const decoded = decodeURIComponent(req.url ?? '');
      const packageName = decoded.replace(/^\/+/, '').split('?')[0] ?? '';

      const entry = entries.find((candidate) => candidate.packageName === packageName);
      if (!entry) {
        // Tarball request path ends with the file name.
        const tarball = entries.find((candidate) =>
          decoded.endsWith(candidate.tarballPath.split('/').at(-1)!),
        );
        if (tarball) {
          res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
          res.end(readFileSync(tarball.tarballPath));
          return;
        }
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'not found' }));
        return;
      }

      const bytes = readFileSync(entry.tarballPath);
      const shasum = createHash('sha1').update(bytes).digest('hex');
      // baseUrl resolved lazily below via the stored host header target.
      const baseUrl = registryBaseUrl!;
      const fileName = entry.tarballPath.split('/').at(-1)!;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          _id: packageName,
          name: packageName,
          versions: {
            '1.0.0': {
              _id: `${packageName}@1.0.0`,
              name: packageName,
              version: '1.0.0',
              engines: { node: '>=18' },
              dist: { tarball: `${baseUrl}/${packageName}/-/${fileName}`, shasum },
            },
          },
        }),
      );
    });

    let registryBaseUrl = '';
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      registryBaseUrl = `http://127.0.0.1:${port}`;
      resolvePromise({
        url: registryBaseUrl,
        close: () => server.close(),
      });
    });
  });
}

describe('@generic-cli/cli plugin lifecycle (real npm installs)', () => {
  let tempHome: string;
  let fixtureRoot: string;
  let registry: { readonly url: string; close: () => void } | undefined;

  beforeEach(() => {
    tempHome = mkdtempSync(join(tmpdir(), 'cli-lifecycle-home-'));
    fixtureRoot = mkdtempSync(join(tmpdir(), 'cli-lifecycle-fixtures-'));
  });

  afterEach(() => {
    registry?.close();
    rmSync(tempHome, { recursive: true, force: true });
    rmSync(fixtureRoot, { recursive: true, force: true });
  });

  it('installs from a local registry, boots the plugin and enforces the env grant', async () => {
    const packDir = join(fixtureRoot, 'pack');
    mkdirSync(packDir, { recursive: true });
    const packageDir = makeFixturePlugin(fixtureRoot, {
      packageName: '@acme/fixture-plugin',
      commandRoot: 'fixture',
      permissions: { env: ['FIXTURE_VAR'] },
    });
    const tarball = packTgz(packageDir, packDir);

    registry = await startRegistry([
      { packageName: '@acme/fixture-plugin', tarballPath: tarball },
    ]);

    const installBuf = createBufferStreams();
    const installRun = await runCli(
      [
        'node',
        'generic-cli',
        'install',
        'cli-plugin',
        '@acme/fixture-plugin@1.0.0',
        '--registry',
        registry.url,
        '--trust',
        '--json',
      ],
      { streams: installBuf.streams, isTTY: false, homeDir: tempHome },
    );
    assert.equal(installRun.exitCode, 0, installBuf.getStderr());
    const installOut = JSON.parse(installBuf.getStdout()) as {
      ok: boolean;
      data: { packageName: string; origin: string; version: string };
    };
    assert.equal(installOut.ok, true);
    assert.equal(installOut.data.packageName, '@acme/fixture-plugin');
    assert.equal(installOut.data.origin, 'registry');
    assert.equal(installOut.data.version, '1.0.0');

    const listBuf = createBufferStreams();
    await runCli(['node', 'generic-cli', 'list', 'cli-plugin', '--json'], {
      streams: listBuf.streams,
      isTTY: false,
      homeDir: tempHome,
    });
    const listOut = JSON.parse(listBuf.getStdout()) as {
      data: ReadonlyArray<{ packageName: string; state: string }>;
    };
    const listed = listOut.data.find((p) => p.packageName === '@acme/fixture-plugin');
    assert.ok(listed, 'installed plugin must be listed');
    assert.match(listed.state, /ativo/);

    // Second boot: the plugin home is the discovery source; the env grant applies.
    const pingBuf = createBufferStreams();
    const pingRun = await runCli(['node', 'generic-cli', 'fixture', 'ping', '--json'], {
      streams: pingBuf.streams,
      isTTY: false,
      homeDir: tempHome,
      env: { ...process.env, FIXTURE_VAR: 'hello-from-env' },
    });
    assert.equal(pingRun.exitCode, 0, pingBuf.getStderr());
    const pingOut = JSON.parse(pingBuf.getStdout()) as {
      data: { trustTier: string; envValue: string | null; authDenied: boolean };
    };
    assert.equal(pingOut.data.trustTier, 'community');
    assert.equal(pingOut.data.envValue, 'hello-from-env', 'declared+granted env must resolve');
    assert.equal(pingOut.data.authDenied, true, 'auth must be denied without the capability');

    // Uninstall removes it from the registry (next boot no longer loads it).
    const uninstallBuf = createBufferStreams();
    const uninstallRun = await runCli(
      ['node', 'generic-cli', 'uninstall', 'cli-plugin', '@acme/fixture-plugin', '--json'],
      { streams: uninstallBuf.streams, isTTY: false, homeDir: tempHome },
    );
    assert.equal(uninstallRun.exitCode, 0, uninstallBuf.getStderr());
    const afterListBuf = createBufferStreams();
    await runCli(['node', 'generic-cli', 'list', 'cli-plugin', '--json'], {
      streams: afterListBuf.streams,
      isTTY: false,
      homeDir: tempHome,
    });
    const afterList = JSON.parse(afterListBuf.getStdout()) as {
      data: ReadonlyArray<{ packageName: string }>;
    };
    assert.equal(
      afterList.data.some((p) => p.packageName === '@acme/fixture-plugin'),
      false,
    );
  });

  it('installs a local .tgz, denies auth for tarball origin and rejects git sources', async () => {
    const packDir = join(fixtureRoot, 'pack');
    mkdirSync(packDir, { recursive: true });
    const packageDir = makeFixturePlugin(fixtureRoot, {
      packageName: '@acme/tarball-plugin',
      commandRoot: 'tarball',
      permissions: { auth: true, env: ['FIXTURE_VAR'] },
    });
    const tarball = packTgz(packageDir, packDir);

    const installBuf = createBufferStreams();
    const installRun = await runCli(
      ['node', 'generic-cli', 'install', 'cli-plugin', tarball, '--trust', '--json'],
      { streams: installBuf.streams, isTTY: false, homeDir: tempHome },
    );
    assert.equal(installRun.exitCode, 0, installBuf.getStderr());
    const installOut = JSON.parse(installBuf.getStdout()) as {
      data: { origin: string; trustTier: string };
    };
    assert.equal(installOut.data.origin, 'tarball');
    assert.equal(installOut.data.trustTier, 'community');

    const whoamiBuf = createBufferStreams();
    const whoamiRun = await runCli(['node', 'generic-cli', 'tarball', 'ping', '--json'], {
      streams: whoamiBuf.streams,
      isTTY: false,
      homeDir: tempHome,
      env: { ...process.env, FIXTURE_VAR: 'x' },
    });
    assert.equal(whoamiRun.exitCode, 0, whoamiBuf.getStderr());
    const whoamiOut = JSON.parse(whoamiBuf.getStdout()) as {
      data: { trustTier: string; authDenied: boolean; envValue: string | null };
    };
    assert.equal(whoamiOut.data.trustTier, 'community');
    assert.equal(
      whoamiOut.data.authDenied,
      true,
      'auth must be denied for tarball origin even when declared',
    );
    assert.equal(whoamiOut.data.envValue, 'x');

    // Git/URL sources are rejected before any npm call.
    const gitBuf = createBufferStreams();
    const gitRun = await runCli(
      ['node', 'generic-cli', 'install', 'cli-plugin', 'git+https://github.com/acme/x', '--json'],
      { streams: gitBuf.streams, isTTY: false, homeDir: tempHome },
    );
    assert.equal(gitRun.exitCode, 2);
    assert.match(gitBuf.getStdout(), /UNSUPPORTED_INSTALL_SOURCE/);
  });

  it('never grants official trust from the @scope alone (catalog wins)', async () => {
    const packDir = join(fixtureRoot, 'pack');
    mkdirSync(packDir, { recursive: true });
    // Official-looking scope, but NOT in the catalog → community.
    const packageDir = makeFixturePlugin(fixtureRoot, {
      packageName: '@generic-cli/fake-official',
      commandRoot: 'fake',
    });
    const tarball = packTgz(packageDir, packDir);

    registry = await startRegistry([
      { packageName: '@generic-cli/fake-official', tarballPath: tarball },
    ]);

    const installBuf = createBufferStreams();
    const installRun = await runCli(
      [
        'node',
        'generic-cli',
        'install',
        'cli-plugin',
        '@generic-cli/fake-official',
        '--registry',
        registry.url,
        '--trust',
        '--json',
      ],
      { streams: installBuf.streams, isTTY: false, homeDir: tempHome },
    );
    assert.equal(installRun.exitCode, 0, installBuf.getStderr());

    const pingBuf = createBufferStreams();
    const pingRun = await runCli(['node', 'generic-cli', 'fake', 'ping', '--json'], {
      streams: pingBuf.streams,
      isTTY: false,
      homeDir: tempHome,
    });
    assert.equal(pingRun.exitCode, 0, pingBuf.getStderr());
    const pingOut = JSON.parse(pingBuf.getStdout()) as { data: { trustTier: string } };
    assert.equal(
      pingOut.data.trustTier,
      'community',
      'scope @generic-cli alone must never confer official trust',
    );
  });
});
