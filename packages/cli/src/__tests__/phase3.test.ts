import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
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

describe('@generic-cli/cli Phase 3 (addon config, variadic args, grouped root shell, CI & simulate-tui)', () => {
  it('configures addon settings via `config addon set` and applies defaultScope in `install skill`', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-p3-cfg-'));
    try {
      const setBuf = createBufferStreams();
      const setRes = await runCli(
        ['node', 'generic-cli', 'config', 'addon', 'set', '@generic-cli/addon-skills', 'defaultScope', 'global'],
        { streams: setBuf.streams, isTTY: false, homeDir: tempHome },
      );
      assert.equal(setRes.exitCode, 0);

      const getBuf = createBufferStreams();
      const getRes = await runCli(
        ['node', 'generic-cli', 'config', 'addon', 'get', '@generic-cli/addon-skills', 'defaultScope', '--json'],
        { streams: getBuf.streams, isTTY: false, homeDir: tempHome },
      );
      assert.equal(getRes.exitCode, 0);
      const getData = JSON.parse(getBuf.getStdout()) as { ok: boolean; data: { value: string } };
      assert.equal(getData.data.value, 'global');

      // Now install skill without passing --scope -> should pick up `global` from addon settings!
      const installBuf = createBufferStreams();
      const installRes = await runCli(
        ['node', 'generic-cli', 'install', 'skill', 'git-commit', '--json'],
        { streams: installBuf.streams, isTTY: false, homeDir: tempHome },
      );
      assert.equal(installRes.exitCode, 0);
      const installed = JSON.parse(installBuf.getStdout()) as {
        ok: boolean;
        data: { scope: string };
      };
      assert.equal(installed.data.scope, 'global');
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('supports variadic positional arguments in addon commands', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-p3-var-'));
    const addonDir = join(tempHome, 'variadic-addon');
    mkdirSync(addonDir, { recursive: true });
    try {
      writeFileSync(
        join(addonDir, 'package.json'),
        JSON.stringify({ name: '@acme/batch', version: '1.0.0', type: 'module', main: './index.js' }),
        'utf8',
      );
      writeFileSync(
        join(addonDir, 'index.js'),
        `export default {
          id: '@acme/batch',
          name: 'Batch',
          version: '1.0.0',
          apiVersion: 3,
          description: 'Addon com argumentos variádicos',
          commandPrefix: 'batch',
          commands: [{
            path: ['batch', 'tag'],
            summary: 'Recebe múltiplos itens',
            args: [{ name: 'items', description: 'Lista de itens', required: true, variadic: true }],
            loadHeadless: async () => ({
              execute: (_ctx, rawInput) => ({
                isOk: () => true,
                isErr: () => false,
                value: { data: { items: rawInput.args.items } }
              })
            })
          }]
        };`,
        'utf8',
      );

      const buf = createBufferStreams();
      const res = await runCli(
        ['node', 'generic-cli', 'batch', 'tag', 'alpha', 'beta', 'gamma', '--json'],
        {
          streams: buf.streams,
          isTTY: false,
          homeDir: tempHome,
          env: { ...process.env, GENERIC_CLI_DEV_ADDONS: addonDir },
        },
      );
      assert.equal(res.exitCode, 0);
      const parsed = JSON.parse(buf.getStdout()) as {
        ok: boolean;
        data: { items: string[] };
      };
      assert.deepEqual(parsed.data.items, ['alpha', 'beta', 'gamma']);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('renders grouped RootShellView with search hint, opens list skill TUI on --simulate-tui, and respects CI=yes', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-p3-ux-'));
    try {
      const rootBuf = createBufferStreams();
      const rootRes = await runCli(['node', 'generic-cli', '--simulate-tui'], {
        streams: rootBuf.streams,
        homeDir: tempHome,
      });
      assert.equal(rootRes.exitCode, 0);
      assert.match(rootBuf.getStdout(), /▸ /);
      assert.match(rootBuf.getStdout(), /\[\/\] Filtrar/);

      // `--simulate-tui` opens `list skill` TUI directly even without `--interactive`
      const listTuiBuf = createBufferStreams();
      const listTuiRes = await runCli(
        ['node', 'generic-cli', 'list', 'skill', '--simulate-tui'],
        { streams: listTuiBuf.streams, homeDir: tempHome },
      );
      assert.equal(listTuiRes.exitCode, 0);
      assert.match(listTuiBuf.getStdout(), /Explorador de Skills por Categoria/);

      // `CI=yes` disables TUI even when isTTY is true -> prints help instead of root TUI
      const ciBuf = createBufferStreams();
      const ciRes = await runCli(['node', 'generic-cli'], {
        streams: ciBuf.streams,
        isTTY: true,
        homeDir: tempHome,
        env: { ...process.env, CI: 'yes' },
      });
      assert.equal(ciRes.exitCode, 0);
      assert.match(ciBuf.getStdout(), /Uso:/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });
});
