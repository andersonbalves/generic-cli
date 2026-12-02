import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CliError, ResultAsync, errAsync, okAsync, type ResultAsync as ResultAsyncType } from '@generic-cli/api';

export interface NpmRunResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface NpmCommandOptions {
  /** npm project prefix (the plugin home). */
  readonly prefix: string;
  /** Overrides the registry for this single command. */
  readonly registry?: string;
  readonly env?: NodeJS.ProcessEnv;
  /** Test seam. */
  readonly spawnImpl?: typeof spawn;
}

/** Flags applied to every npm invocation made by the CLI. */
export const NPM_SAFETY_FLAGS = [
  '--ignore-scripts',
  '--no-audit',
  '--no-fund',
  '--legacy-peer-deps',
  '--save-exact',
] as const;

function resolveNpmCommand(env: NodeJS.ProcessEnv): readonly string[] {
  // When the CLI itself runs under npm/npx, prefer the exact same npm runtime
  // (node <npm-cli.js>) instead of relying on PATH resolution. Note: pnpm's
  // npm_execpath must NOT match (it is a different CLI).
  const execPath = env['npm_execpath'];
  if (execPath && execPath.endsWith('npm-cli.js')) {
    return [process.execPath, execPath];
  }
  return ['npm'];
}

function buildArgs(args: readonly string[], options: NpmCommandOptions): string[] {
  const full = ['--prefix', options.prefix, ...args, ...NPM_SAFETY_FLAGS];
  if (options.registry) {
    full.push(`--registry=${options.registry}`);
  }
  return full;
}

/**
 * Runs npm against the plugin home. Peer dependencies of plugins (react, ink,
 * @generic-cli/*) are intentionally NOT installed (`--legacy-peer-deps`):
 * the host redirects those imports to its own copies at load time.
 */
export function runNpm(
  args: readonly string[],
  options: NpmCommandOptions,
): ResultAsync<NpmRunResult, CliError> {
  const env = options.env ?? process.env;
  const command = resolveNpmCommand(env);
  const fullArgs = buildArgs(args, options);
  // Isolated cache keeps the user's npm cache untouched during CLI operations.
  let cacheDir: string;
  try {
    cacheDir = mkdtempSync(join(tmpdir(), 'generic-cli-npm-cache-'));
  } catch {
    cacheDir = join(options.prefix, '.npm-cache');
  }
  const fullArgsWithCache = [...fullArgs, `--cache=${cacheDir}`];

  return ResultAsync.fromPromise(
    new Promise<NpmRunResult>((resolvePromise, rejectPromise) => {
      const spawnImpl = options.spawnImpl ?? spawn;
      const child =
        command.length === 1
          ? spawnImpl(command[0]!, fullArgsWithCache, {
              env,
              cwd: options.prefix,
              shell: false,
            })
          : spawnImpl(command[0]!, [...command.slice(1), ...fullArgsWithCache], {
              env,
              cwd: options.prefix,
              shell: false,
            });

      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.once('error', (cause) => rejectPromise(cause));
      child.once('close', (code) => {
        resolvePromise({ exitCode: code ?? 1, stdout, stderr });
      });
    }),
    (cause) =>
      CliError.network(
        'NPM_UNAVAILABLE',
        `Não foi possível executar o npm (${
          cause instanceof Error ? cause.message : String(cause)
        }).`,
        { hint: 'Verifique se o npm está disponível no PATH.', cause },
      ),
  ).andThen((result) => {
    if (result.exitCode !== 0) {
      const tail = result.stderr.trim().split('\n').slice(-6).join('\n');
      return errAsync(
        CliError.internal('NPM_COMMAND_FAILED', `O npm falhou (exit ${result.exitCode}).`, {
          hint: tail.length > 0 ? tail : 'Execute novamente com --verbose para mais detalhes.',
        }),
      );
    }
    return okAsync(result);
  });
}
