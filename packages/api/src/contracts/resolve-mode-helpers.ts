import type {
  ExecutionEnv,
  ExecutionMode,
  RawCommandInput,
} from './command-definition.js';

/** True when the current execution environment allows launching an interactive TUI. */
export function canOpenTui(env: ExecutionEnv): boolean {
  if (env.forceNoTui || env.jsonOutput) return false;
  if (env.simulateTui) return true;
  return env.isTTY && !env.isCI;
}

function isArgMissing(value: string | readonly string[] | undefined): boolean {
  if (value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return value.length === 0;
}

/**
 * Standard `resolveMode` helper: opens TUI when the environment supports it and
 * any of the listed positional arguments is missing (or `--simulate-tui` is set).
 */
export function tuiWhenMissingArgs(
  argNames: readonly string[],
): (input: RawCommandInput, env: ExecutionEnv) => ExecutionMode {
  return (input, env) => {
    if (!canOpenTui(env)) return 'headless';
    if (env.simulateTui) return 'tui';
    return argNames.some((name) => isArgMissing(input.args[name]))
      ? 'tui'
      : 'headless';
  };
}

/**
 * Standard `resolveMode` helper: stays headless by default, opening TUI only
 * when the given boolean flag (e.g. `interactive`) or `--simulate-tui` is set.
 */
export function tuiWhenFlag(
  flagName: string,
): (input: RawCommandInput, env: ExecutionEnv) => ExecutionMode {
  return (input, env) => {
    if (!canOpenTui(env)) return 'headless';
    if (env.simulateTui || Boolean(input.options[flagName])) return 'tui';
    return 'headless';
  };
}

/**
 * Standard `resolveMode` helper: always opens TUI when interactive, falling
 * back to headless in CI / non-TTY / `--no-tui` / `--json`.
 */
export function tuiWhenInteractive(): (
  input: RawCommandInput,
  env: ExecutionEnv,
) => ExecutionMode {
  return (_input, env) => (canOpenTui(env) ? 'tui' : 'headless');
}
