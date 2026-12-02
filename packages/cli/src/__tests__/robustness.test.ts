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

describe('@generic-cli/cli Phase 2 robustness (pt-BR Commander, TUI Safety Net, SIGINT, quit scope)', () => {
  it('renders Commander help labels in pt-BR and exits with 2 on invalid options', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-ptbr-'));
    try {
      const helpBuf = createBufferStreams();
      const helpRes = await runCli(['node', 'generic-cli', '--help'], {
        streams: helpBuf.streams,
        homeDir: tempHome,
      });
      assert.equal(helpRes.exitCode, 0);
      assert.match(helpBuf.getStdout(), /Uso:/);
      assert.match(helpBuf.getStdout(), /Opções:/);
      assert.match(helpBuf.getStdout(), /Comandos:/);
      assert.match(helpBuf.getStdout(), /Exibe ajuda do comando/);
      assert.doesNotMatch(helpBuf.getStdout(), /^Usage:/m);

      const badBuf = createBufferStreams();
      const badRes = await runCli(['node', 'generic-cli', '--opcao-inexistente'], {
        streams: badBuf.streams,
        homeDir: tempHome,
      });
      assert.equal(badRes.exitCode, 2);
      assert.doesNotMatch(badBuf.getStderr(), /Até logo!/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('catches failing loadTui() inside the Host Safety Net and emits TUI_LOAD_FAILED', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-tui-fail-'));
    const brokenDir = join(tempHome, 'broken-tui-addon');
    mkdirSync(brokenDir, { recursive: true });
    try {
      writeFileSync(
        join(brokenDir, 'package.json'),
        JSON.stringify({ name: '@acme/broken-tui', version: '1.0.0', type: 'module', main: './index.js' }),
        'utf8',
      );
      writeFileSync(
        join(brokenDir, 'index.js'),
        `export default {
          id: '@acme/broken-tui',
          name: 'Broken TUI',
          description: 'Addon de teste com falha ao carregar TUI',
          version: '1.0.0',
          apiVersion: 3,
          commandPrefix: 'brokentui',
          commands: [{
            path: ['brokentui', 'open'],
            summary: 'Fails to load TUI',
            resolveMode: () => 'tui',
            loadHeadless: async () => ({ execute: () => ({ isOk: () => true, isErr: () => false, value: { data: {} } }) }),
            loadTui: async () => { throw new Error('Falha simulada ao importar View'); }
          }]
        };`,
        'utf8',
      );

      const buf = createBufferStreams();
      const res = await runCli(['node', 'generic-cli', 'brokentui', 'open', '--simulate-tui'], {
        streams: buf.streams,
        homeDir: tempHome,
        env: { ...process.env, GENERIC_CLI_DEV_ADDONS: brokenDir },
      });

      assert.equal(res.exitCode, 1);
      assert.match(buf.getStderr(), /TUI_LOAD_FAILED/);
      assert.match(buf.getStderr(), /Falha simulada ao importar View/);
      assert.doesNotMatch(buf.getStderr(), /Até logo!/);
      const loadErrRec = res.runtime.telemetry
        .getRecords()
        .find((r) => r.eventName === 'tui.load_failed');
      assert.ok(loadErrRec, 'expected tui.load_failed telemetry record');
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('shows [q] Sair only on the root TUI shell and records command.tui_closed telemetry', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-tui-root-'));
    try {
      const rootBuf = createBufferStreams();
      const rootRes = await runCli(['node', 'generic-cli', '--simulate-tui'], {
        streams: rootBuf.streams,
        homeDir: tempHome,
      });
      assert.equal(rootRes.exitCode, 0);
      assert.match(rootBuf.getStdout(), /\[q\] Sair/);
      const closedRoot = rootRes.runtime.telemetry
        .getRecords()
        .find((r) => r.eventName === 'command.tui_closed');
      assert.ok(closedRoot, 'expected command.tui_closed on root shell');
      assert.equal(closedRoot.attributes?.['exitCode'], 0);

      const cmdBuf = createBufferStreams();
      const cmdRes = await runCli(['node', 'generic-cli', 'install', 'skill', '--simulate-tui'], {
        streams: cmdBuf.streams,
        homeDir: tempHome,
      });
      assert.equal(cmdRes.exitCode, 0);
      assert.doesNotMatch(cmdBuf.getStdout(), /\[q\] Sair/);
      const closedCmd = cmdRes.runtime.telemetry
        .getRecords()
        .find((r) => r.eventName === 'command.tui_closed');
      assert.ok(closedCmd, 'expected command.tui_closed on command TUI');
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });

  it('returns exit 130 without farewell splash when aborted via host signal (SIGINT)', async () => {
    const tempHome = mkdtempSync(join(tmpdir(), 'cli-sigint-'));
    try {
      const ac = new AbortController();
      ac.abort();
      const buf = createBufferStreams();
      const res = await runCli(['node', 'generic-cli', 'install', 'skill', 'git-commit'], {
        streams: buf.streams,
        isTTY: false,
        homeDir: tempHome,
        signal: ac.signal,
      });
      assert.equal(res.exitCode, 130);
      assert.doesNotMatch(buf.getStdout(), /Até logo!/);
      assert.doesNotMatch(buf.getStderr(), /Até logo!/);
    } finally {
      rmSync(tempHome, { recursive: true, force: true });
    }
  });
});
