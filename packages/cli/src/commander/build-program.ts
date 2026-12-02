import type { ExecutionEnv, RawCommandInput } from '@generic-cli/api';
import { CoreRuntime, type ResolvedCommandEntry } from '@generic-cli/core';
import { installPeerDependencyRedirect } from '@generic-cli/core';
import { Command, CommanderError, Option } from 'commander';
import { createRequire } from 'node:module';
import { loadBuiltinManifest } from '../builtin/load-builtins.js';
import { BUILTIN_PLATFORM_MODULES, OFFICIAL_CATALOG } from '../addons/official-catalog.js';
import { applyPtBrCommanderLabels } from './commander-ptbr.js';
import { writeHeadlessFarewell } from './farewell-printer.js';
import {
  DEFAULT_STREAMS,
  type OutputStreams,
  writeHeadlessError,
  writeHeadlessSuccess,
} from './headless-formatter.js';

export interface RunCliOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly cwd?: string;
  readonly homeDir?: string;
  readonly isTTY?: boolean;
  readonly streams?: OutputStreams;
  /** Optional host AbortSignal (e.g. bound to SIGINT in `bin.ts`), propagated to headless handlers. */
  readonly signal?: AbortSignal;
}

interface GlobalCliFlags {
  readonly json?: boolean;
  readonly tui?: boolean;
  readonly simulateTui?: boolean;
  readonly theme?: string;
  readonly debugTelemetry?: boolean;
  readonly verbose?: boolean;
}

/** `require` anchored at the CLI host — used to resolve its own react/ink/SDK. */
const hostRequire = createRequire(import.meta.url);
/** Host package metadata — `--version` never drifts from `package.json`. */
const HOST_PACKAGE_JSON = hostRequire('../../package.json') as { version: string };

/**
 * Stage 2 lazy TUI loader. The indirection keeps Stage 1 (this module) free of
 * any static `../tui/*` import — oxlint enforces the boundary, and react/ink
 * only load when a TUI route actually resolves.
 */
const loadTuiLauncher = (modulePath: string): Promise<typeof import('../tui/tui-launcher.js')> =>
  import(/* webpackIgnore: true */ modulePath);

export async function runCli(
  argv: readonly string[],
  options: RunCliOptions = {},
): Promise<{ readonly exitCode: number; readonly runtime: CoreRuntime }> {
  const env = options.env ?? process.env;
  const streams = options.streams ?? DEFAULT_STREAMS;
  const preScanDebugTelemetry = argv.includes('--debug-telemetry');
  // Only pre-scan `--verbose` (never `-v`, which an addon may bind for itself).
  const preScanVerbose = argv.includes('--verbose');

  const runtime = new CoreRuntime({
    env,
    cwd: options.cwd,
    homeDir: options.homeDir,
    debugTelemetry: preScanDebugTelemetry || env['GENERIC_CLI_DEBUG_TELEMETRY'] === '1',
    verbose: preScanVerbose || env['GENERIC_CLI_LOG_LEVEL'] === 'debug',
    catalog: OFFICIAL_CATALOG,
  });

  const configWarning = runtime.configStore.getLoadWarning();
  if (configWarning) {
    streams.stderr(`[WARN] ${configWarning}\n`);
  }

  const devAddonDirs = (env['GENERIC_CLI_DEV_ADDONS'] ?? '')
    .split(',')
    .map((dir) => dir.trim())
    .filter((dir) => dir.length > 0);

  // Single instance of react/ink/SDK: imports from the addon home (or dev
  // addon dirs) resolve to the host's own copies before anything is imported.
  installPeerDependencyRedirect({
    hostRequire,
    roots: [runtime.addonHome.addonsDir, ...devAddonDirs],
  });

  const warn = (message: string) => streams.stderr(`[WARN] ${message}\n`);

  // 1. Platform modules (privileged, shipped with the CLI).
  for (const moduleName of BUILTIN_PLATFORM_MODULES) {
    const loaded = await loadBuiltinManifest(hostRequire, moduleName);
    if (loaded.isErr()) {
      warn(loaded.error.message);
      continue;
    }
    const registered = runtime.registry.register(loaded.value, {
      packageName: moduleName,
      origin: 'local',
      builtin: true,
      isPlatformModule: true,
    });
    if (registered.isErr()) {
      warn(`Módulo de plataforma "${moduleName}" ignorado: ${registered.error.message}`);
    }
  }

  // 2. Built-in addons from the official catalog (whitelist + vitrine).
  for (const catalogEntry of OFFICIAL_CATALOG) {
    if (!catalogEntry.builtin) continue;
    if (!runtime.configStore.isAddonEnabled(catalogEntry.packageName)) continue;
    const loaded = await loadBuiltinManifest(hostRequire, catalogEntry.packageName);
    if (loaded.isErr()) {
      warn(loaded.error.message);
      continue;
    }
    const registered = runtime.registry.register(loaded.value, {
      packageName: catalogEntry.packageName,
      origin: 'local',
      builtin: true,
      catalogEntry,
    });
    if (registered.isErr()) {
      warn(`Addon built-in "${catalogEntry.packageName}" ignorado: ${registered.error.message}`);
    }
  }

  // 3. Installed addons from the npm-managed addon home (source of truth:
  //    addon home package.json + lockfile; the config entry toggles/grants).
  const homeDeps = runtime.installer.listInstalled();
  const builtinNames = new Set([
    ...BUILTIN_PLATFORM_MODULES,
    ...OFFICIAL_CATALOG.filter((entry) => entry.builtin).map((entry) => entry.packageName),
  ]);
  for (const installed of homeDeps) {
    if (builtinNames.has(installed.packageName)) continue;
    if (!installed.enabled) continue;
    const registered = await runtime.registry.loadInstalled(
      runtime.addonHome.addonsDir,
      installed.packageName,
      {
        origin: installed.origin ?? 'registry',
        source: installed.source,
        installedVersion: installed.version,
        catalogEntry: runtime.catalogEntryFor(installed.packageName),
      },
    );
    if (registered.isErr()) {
      warn(`Addon instalado "${installed.packageName}" ignorado: ${registered.error.message}`);
    }
  }

  // 4. Dev addons (GENERIC_CLI_DEV_ADDONS), gated by the community policy.
  if (devAddonDirs.length > 0) {
    if (!runtime.configStore.getCliSettings().allowCommunityAddons) {
      warn('GENERIC_CLI_DEV_ADDONS ignorado pois cli.allowCommunityAddons=false em ~/.generic-cli/config.yaml.');
    } else {
      for (const dir of devAddonDirs) {
        const registered = await runtime.registry.loadDevDir(dir);
        if (registered.isErr()) {
          warn(`Addon externo ignorado (${dir}): ${registered.error.message}`);
        }
      }
    }
  }

  const executionState: {
    mode: 'headless' | 'tui' | 'help';
    exitCode: number;
  } = {
    mode: 'help',
    exitCode: 0,
  };

  const program = new Command();
  program
    .name('generic-cli')
    .description(
      'CLI Modular InnerSource (CommanderJS Headless + Ink Design System TUI)',
    )
    .version(HOST_PACKAGE_JSON.version, '-V, --version', 'Exibe a versão da CLI')
    .option('--json', 'Exibe saída estruturada em JSON (força modo headless)', false)
    .option('--no-tui', 'Desativa abertura automática da interface TUI')
    .option(
      '--theme <presetOrYaml>',
      'Sobrescreve o tema visual TUI (preset, nome em ~/.generic-cli/themes/ ou caminho .yaml)',
    )
    .option(
      '--simulate-tui',
      'Renderiza snapshot da TUI (útil para inspeção/testes em terminais não-TTY)',
      false,
    )
    .option('--debug-telemetry', 'Exibe eventos de telemetria no stderr', false)
    .option('-v, --verbose', 'Ativa logs detalhados de execução no stderr', false)
    .configureOutput({
      writeOut: (str) => streams.stdout(str),
      writeErr: (str) => streams.stderr(str),
    })
    .exitOverride()
    .addHelpText('after', buildCommandTreeHelp(runtime.registry.listCommands()));

  const commandNodes = new Map<string, Command>();

  const resolveExecutionEnv = (
    globalOpts: GlobalCliFlags,
  ): { effectiveTTY: boolean; isCI: boolean; execEnv: ExecutionEnv } => {
    const nativeTTY = Boolean(process.stdout.isTTY) && Boolean(process.stdin.isTTY);
    const effectiveTTY = Boolean(globalOpts.simulateTui) || (options.isTTY ?? nativeTTY);
    const rawCi = env['CI']?.trim().toLowerCase() ?? '';
    const isCI = rawCi.length > 0 && rawCi !== 'false' && rawCi !== '0';
    return {
      effectiveTTY,
      isCI,
      execEnv: {
        isTTY: effectiveTTY,
        isCI,
        forceNoTui: globalOpts.tui === false,
        jsonOutput: Boolean(globalOpts.json),
        simulateTui: Boolean(globalOpts.simulateTui),
      },
    };
  };

  /**
   * Creates (or reuses) a group node. If a registry leaf exists exactly at the
   * group path (module-owned root like `config`), that node already carries its
   * own action — children attach under it.
   */
  const ensureGroupNode = (groupPath: readonly string[]): Command => {
    const key = groupPath.join(' ');
    const cached = commandNodes.get(key);
    if (cached) return cached;

    const parent =
      groupPath.length === 1 ? program : ensureGroupNode(groupPath.slice(0, -1));
    const segmentName = groupPath[groupPath.length - 1]!;
    const groupCmd = parent
      .command(segmentName)
      .description(`Comandos do grupo "${key}" (compartilhado entre addons)`);

    const groupEntry = runtime.registry.getEntryByKey(key);
    groupCmd.action(async () => {
      const globalOpts = program.opts<GlobalCliFlags>();
      const { effectiveTTY, isCI, execEnv } = resolveExecutionEnv(globalOpts);

      if (groupEntry) {
        // Module-owned root with its own behavior (e.g. `config`).
        await runEntry(groupEntry, { args: {}, options: {} }, globalOpts, execEnv);
        return;
      }

      if (effectiveTTY && globalOpts.tui !== false && !globalOpts.json && !isCI) {
        executionState.mode = 'tui';
        const candidates = runtime.registry.getSubcommandsUnderPrefix(groupPath);
        const { launchGroupSelectorTui } = await loadTuiLauncher('../tui/tui-launcher.js');
        executionState.exitCode = await launchGroupSelectorTui(runtime, groupPath, candidates, {
          themeSpecifier: globalOpts.theme,
          simulateSnapshot: Boolean(globalOpts.simulateTui),
          writeStdout: streams.stdout,
          writeStderr: streams.stderr,
        });
      } else {
        executionState.mode = 'help';
        streams.stdout(groupCmd.helpInformation());
        executionState.exitCode = 0;
      }
    });

    commandNodes.set(key, groupCmd);
    return groupCmd;
  };

  const runEntry = async (
    entry: ResolvedCommandEntry,
    rawInput: RawCommandInput,
    globalOpts: GlobalCliFlags,
    execEnv: ExecutionEnv,
  ): Promise<void> => {
    const { command } = entry;
    const mode = command.resolveMode
      ? command.resolveMode(rawInput, execEnv)
      : 'headless';

    if (mode === 'tui' && command.loadTui) {
      executionState.mode = 'tui';
      const { launchCommandTui } = await loadTuiLauncher('../tui/tui-launcher.js');
      executionState.exitCode = await launchCommandTui(runtime, entry, rawInput, {
        themeSpecifier: globalOpts.theme,
        simulateSnapshot: Boolean(globalOpts.simulateTui),
        writeStdout: streams.stdout,
        writeStderr: streams.stderr,
        jsonOutput: Boolean(globalOpts.json),
      });
      return;
    }

    executionState.mode = 'headless';
    const outcome = await runtime.executeHeadless(entry, rawInput, {
      signal: options.signal,
    });
    if (options.signal?.aborted) {
      executionState.exitCode = 130;
      return;
    }
    if (outcome.isOk()) {
      writeHeadlessSuccess(outcome.value, Boolean(globalOpts.json), streams);
      executionState.exitCode = 0;
    } else {
      writeHeadlessError(outcome.error, Boolean(globalOpts.json), streams);
      executionState.exitCode = outcome.error.exitCode;
    }
  };

  // Leaf commands (sorted so shorter paths create their parents first).
  const entries = [...runtime.registry.listCommands()].sort(
    (a, b) => a.command.path.length - b.command.path.length || a.key.localeCompare(b.key),
  );

  for (const entry of entries) {
    const { command, addon } = entry;
    const parent =
      command.path.length === 1
        ? program
        : ensureGroupNode(command.path.slice(0, -1));
    const leafName = command.path[command.path.length - 1]!;

    const leafCmd = parent
      .command(leafName)
      .summary(command.summary)
      .description(
        `${command.description ?? command.summary}\nExtensão: ${addon.manifest.id} [${addon.trustTier}${
          addon.trustTier !== 'builtin' ? ` via ${addon.origin}` : ''
        }]`,
      );

    if (command.args) {
      for (const argDef of command.args) {
        const suffix = argDef.variadic ? '...' : '';
        const bracketed = argDef.required
          ? `<${argDef.name}${suffix}>`
          : `[${argDef.name}${suffix}]`;
        leafCmd.argument(bracketed, argDef.description);
      }
    }

    if (command.options) {
      for (const optDef of command.options) {
        const cmdOption = new Option(optDef.flags, optDef.description);
        if (optDef.choices && optDef.choices.length > 0) {
          cmdOption.choices([...optDef.choices]);
        }
        if (optDef.defaultValue !== undefined) {
          cmdOption.default(optDef.defaultValue);
        }
        leafCmd.addOption(cmdOption);
      }
    }

    if (command.examples && command.examples.length > 0) {
      leafCmd.addHelpText(
        'after',
        `\nExemplos:\n${command.examples.map((ex) => `  $ ${ex}`).join('\n')}`,
      );
    }

    const leafKey = command.path.join(' ');
    commandNodes.set(leafKey, leafCmd);

    leafCmd.action(async (...actionParams: unknown[]) => {
      const globalOpts = program.opts<GlobalCliFlags>();
      const localOpts = (actionParams[command.args?.length ?? 0] ?? {}) as Record<
        string,
        unknown
      >;

      const mappedArgs: Record<string, string | readonly string[] | undefined> = {};
      command.args?.forEach((argDef, idx) => {
        const val = actionParams[idx];
        if (argDef.variadic && Array.isArray(val)) {
          mappedArgs[argDef.name] = val.map((item) => String(item));
        } else {
          mappedArgs[argDef.name] = typeof val === 'string' ? val : undefined;
        }
      });

      const rawInput: RawCommandInput = {
        args: mappedArgs,
        options: localOpts,
      };

      const { execEnv } = resolveExecutionEnv(globalOpts);
      await runEntry(entry, rawInput, globalOpts, execEnv);
    });
  }

  program.action(async () => {
    const globalOpts = program.opts<GlobalCliFlags>();
    const { effectiveTTY, isCI } = resolveExecutionEnv(globalOpts);

    if (effectiveTTY && globalOpts.tui !== false && !globalOpts.json && !isCI) {
      executionState.mode = 'tui';
      const { launchRootShellTui } = await loadTuiLauncher('../tui/tui-launcher.js');
      executionState.exitCode = await launchRootShellTui(runtime, {
        themeSpecifier: globalOpts.theme,
        simulateSnapshot: Boolean(globalOpts.simulateTui),
        writeStdout: streams.stdout,
        writeStderr: streams.stderr,
      });
    } else {
      executionState.mode = 'help';
      streams.stdout(program.helpInformation());
      executionState.exitCode = 0;
    }
  });

  // Apply pt-BR help headings & built-in option descriptions across the full tree.
  applyPtBrCommanderLabels(program, true);

  // Always flush background services (outbox + telemetry sinks + worker shutdown),
  // including Commander validation errors and unexpected exceptions.
  let finalExitCode = 0;
  try {
    await program.parseAsync([...argv]);
    finalExitCode = executionState.exitCode;

    // Print farewell splash on clean headless completion (`exitCode === 0`, not `--json` / `--help`,
    // and not interrupted via SIGINT). Written to stderr so stdout stays pipe-safe.
    const globalOpts = program.opts<GlobalCliFlags>();
    if (
      executionState.mode === 'headless' &&
      finalExitCode === 0 &&
      !options.signal?.aborted &&
      !globalOpts.json &&
      runtime.configStore.getCliSettings().showFarewell
    ) {
      writeHeadlessFarewell(streams);
    }
  } catch (err) {
    if (err instanceof CommanderError) {
      if (err.code === 'commander.helpDisplayed' || err.code === 'commander.version') {
        finalExitCode = 0;
      } else {
        // Invalid user input (unknown option/argument) is VALIDATION, not INTERNAL.
        finalExitCode = 2;
      }
    } else {
      throw err;
    }
  } finally {
    await runtime.flushBackgroundServices();
  }

  return { exitCode: finalExitCode, runtime };
}

/**
 * Root `--help` shows the full command tree with attribution to the
 * module/addon that contributes each command.
 */
function buildCommandTreeHelp(entries: readonly ResolvedCommandEntry[]): string {
  if (entries.length === 0) return '';
  const byOwner = new Map<string, string[]>();
  for (const entry of [...entries].sort((a, b) => a.key.localeCompare(b.key))) {
    const owner = entry.addon.manifest.id;
    const list = byOwner.get(owner) ?? [];
    list.push(entry.key);
    byOwner.set(owner, list);
  }

  const lines = ['', 'Comandos disponíveis (por extensão):'];
  for (const [owner, keys] of byOwner) {
    lines.push(`  ${owner}`);
    for (const key of keys) {
      lines.push(`    $ generic-cli ${key}`);
    }
  }
  return `${lines.join('\n')}\n`;
}
