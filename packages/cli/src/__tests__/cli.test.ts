import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runCli } from '../index.js';

/** Repo-root fixture paths relative to this test file (works from src/ and dist/). */
const repoFixture = (relPath: string) =>
  fileURLToPath(new URL(`../../../../${relPath}`, import.meta.url));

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

describe('@generic-cli/cli modular architecture, Marketplace, Farewell, and Outbox', () => {
  it('renders unified --help without printing farewell splash', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-help-'));
    try {
      const rootBuf = createBufferStreams();
      const rootHelp = await runCli(['node', 'generic-cli', '--help'], {
        streams: rootBuf.streams,
        homeDir: tempHome,
      });
      assert.equal(rootHelp.exitCode, 0);
      assert.match(rootBuf.getStdout(), /config/);
      assert.match(rootBuf.getStdout(), /install/);
      assert.match(rootBuf.getStdout(), /list/);
      assert.doesNotMatch(rootBuf.getStdout(), /Até logo!/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('shows farewell splash on clean success (`exitCode === 0`), omits it on `--json` and on errors', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-farewell-'));
    try {
      // 1. Clean human headless command -> shows farewell on stderr (keeps stdout pipe-clean)
      const okBuf = createBufferStreams();
      const okRun = await runCli(
        ['node', 'generic-cli', 'install', 'skill', 'git-commit'],
        { streams: okBuf.streams, isTTY: false, homeDir: tempHome },
      );
      assert.equal(okRun.exitCode, 0);
      assert.match(okBuf.getStderr(), /Até logo!/);
      assert.doesNotMatch(okBuf.getStdout(), /Até logo!/);

      // 2. JSON headless command -> clean JSON, no farewell text polluting stdout or stderr
      const jsonBuf = createBufferStreams();
      await runCli(
        ['node', 'generic-cli', 'install', 'skill', 'git-commit', '--json'],
        { streams: jsonBuf.streams, isTTY: false, homeDir: tempHome },
      );
      const parsed = JSON.parse(jsonBuf.getStdout()) as { ok: boolean };
      assert.equal(parsed.ok, true);
      assert.doesNotMatch(jsonBuf.getStderr(), /Até logo!/);

      // 3. Error case (`exitCode !== 0`) -> shows error, NO farewell splash
      const errBuf = createBufferStreams();
      const errRun = await runCli(
        ['node', 'generic-cli', 'install', 'skill', 'unknown-skill'],
        { streams: errBuf.streams, isTTY: false, homeDir: tempHome },
      );
      assert.equal(errRun.exitCode, 4);
      assert.match(errBuf.getStderr(), /SKILL_NOT_FOUND/);
      assert.doesNotMatch(errBuf.getStdout(), /Até logo!/);
      assert.doesNotMatch(errBuf.getStderr(), /Até logo!/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('separates Official Marketplace from NPM community packages in the TUI showcase', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-mkt-'));
    try {
      // Official Marketplace TUI lists official catalog entries + `[n]` shortcut
      // for external npm modules (real installs are covered in addon-lifecycle tests).
      const mktBuf = createBufferStreams();
      await runCli(['node', 'generic-cli', 'install', 'addon', '--simulate-tui'], {
        streams: mktBuf.streams,
        homeDir: tempHome,
      });
      assert.match(mktBuf.getStdout(), /Marketplace Oficial de Addons/);
      assert.match(mktBuf.getStdout(), /@generic-cli\/addon-spec-driven/);
      assert.match(mktBuf.getStdout(), /\[n\] Instalar módulo npm externo/);
      assert.match(mktBuf.getStderr(), /Sessão encerrada com sucesso\. Até logo!/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('manages ~/.generic-cli/config.yaml, ~/.generic-cli/themes/*.yaml, and addon shortcuts', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-cfg-'));
    try {
      const themesDir = join(tempHome, 'themes');
      mkdirSync(themesDir, { recursive: true });

      const customYaml = readFileSync(
        repoFixture('themes/catppuccin-mocha.yaml'),
        'utf8',
      ).replace('name: catppuccin-mocha-custom', 'name: my-custom-mocha');
      writeFileSync(join(themesDir, 'my-custom-mocha.yaml'), customYaml, 'utf8');

      await runCli(['node', 'generic-cli', 'config', 'set', 'theme', 'my-custom-mocha'], {
        streams: createBufferStreams().streams,
        isTTY: false,
        homeDir: tempHome,
      });

      const skillTuiBuf = createBufferStreams();
      await runCli(['node', 'generic-cli', 'install', 'skill', '--simulate-tui'], {
        streams: skillTuiBuf.streams,
        homeDir: tempHome,
      });
      assert.match(skillTuiBuf.getStdout(), /my-custom-mocha/);
      assert.match(skillTuiBuf.getStdout(), /\[Space\] Marcar\/Desmarcar/);
      assert.match(skillTuiBuf.getStdout(), /\[s\] Mudar Escopo/);
      assert.match(skillTuiBuf.getStdout(), /\[a\] Mudar Agente/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('dynamically loads external Polyrepo addon (`GENERIC_CLI_DEV_ADDONS`) using v1 compatibility adapter', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-ext-'));
    try {
      const externalDir = repoFixture('examples/community-hello');
      const buf = createBufferStreams();
      const { exitCode } = await runCli(['node', 'generic-cli', 'hello'], {
        streams: buf.streams,
        homeDir: tempHome,
        env: { ...process.env, GENERIC_CLI_DEV_ADDONS: externalDir },
      });

      assert.equal(exitCode, 0);
      assert.match(buf.getStdout(), /@community\/addon-hello/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('scaffolds a new addon via `init addon`, compiles it with TypeScript 7, and executes its Headless + TUI modes', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-scaffold-home-'));
    const tempScaffoldDir = mkdtempSync(join(tmpdir(), 'cli-generated-addon-'));

    try {
      // 1. Render interactive Wizard TUI when invoked without package name
      const wizardBuf = createBufferStreams();
      await runCli(['node', 'generic-cli', 'init', 'addon', '--simulate-tui'], {
        streams: wizardBuf.streams,
        homeDir: tempHome,
      });
      assert.match(wizardBuf.getStdout(), /Gerador Interativo de CLI Addon/);
      assert.match(wizardBuf.getStdout(), /1\. Nome do pacote NPM/);

      // 2. Generate full Headless + TUI addon via headless CLI
      const genBuf = createBufferStreams();
      const genRun = await runCli(
        [
          'node',
          'generic-cli',
          'init',
          'addon',
          '@acme/addon-deploy',
          '--command',
          'deploy app',
          '--dir',
          tempScaffoldDir,
          '--json',
        ],
        { streams: genBuf.streams, isTTY: false, homeDir: tempHome },
      );
      assert.equal(genRun.exitCode, 0);

      // 3. Link workspace SDK dependencies and compile the generated addon with native TypeScript 7 `tsc`
      symlinkSync(
        repoFixture('packages/modules/addon-manager/node_modules'),
        join(tempScaffoldDir, 'node_modules'),
        'dir',
      );
      const tscBin = repoFixture('node_modules/.bin/tsc');
      execFileSync(tscBin, ['-p', join(tempScaffoldDir, 'tsconfig.json')], {
        stdio: 'pipe',
      });

      // 4. Load the newly compiled addon into the CLI via GENERIC_CLI_DEV_ADDONS and run both Headless and TUI!
      const execHeadlessBuf = createBufferStreams();
      const execHeadless = await runCli(
        ['node', 'generic-cli', 'deploy', 'app', 'prod-api', '--dry-run', '--json'],
        {
          streams: execHeadlessBuf.streams,
          isTTY: false,
          homeDir: tempHome,
          env: { ...process.env, GENERIC_CLI_DEV_ADDONS: tempScaffoldDir },
        },
      );
      assert.equal(execHeadless.exitCode, 0);
      const parsedOut = JSON.parse(execHeadlessBuf.getStdout()) as {
        ok: boolean;
        data: { target: string; dryRun: boolean };
      };
      assert.equal(parsedOut.ok, true);
      assert.equal(parsedOut.data.target, 'prod-api');
      assert.equal(parsedOut.data.dryRun, true);

      const execTuiBuf = createBufferStreams();
      const execTui = await runCli(
        ['node', 'generic-cli', 'deploy', 'app', '--simulate-tui'],
        {
          streams: execTuiBuf.streams,
          homeDir: tempHome,
          env: { ...process.env, GENERIC_CLI_DEV_ADDONS: tempScaffoldDir },
        },
      );
      assert.equal(execTui.exitCode, 0);
      assert.match(execTuiBuf.getStdout(), /Deploy Addon/);
      assert.match(execTuiBuf.getStdout(), /\[d\] Alternar Dry-Run/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
      rmSync(tempScaffoldDir, { recursive: true, force: true });
    }
  });
});
