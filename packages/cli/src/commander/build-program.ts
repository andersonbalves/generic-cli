import type { ExecutionEnv, RawCommandInput } from '@generic-cli/api';
import { CoreRuntime } from '@generic-cli/core';
import pluginManagerManifest from '@generic-cli/plugin-manager';
import skillsPluginManifest from '@generic-cli/plugin-skills';
import { Command, CommanderError, Option } from 'commander';
import { registerConfigCommands } from '../commands/config/register-config-commands.js';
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
}

interface GlobalCliFlags {
  readonly json?: boolean;
  readonly tui?: boolean;
  readonly simulateTui?: boolean;
  readonly theme?: string;
  readonly debugTelemetry?: boolean;
  readonly verbose?: boolean;
}

export async function runCli(
  argv: readonly string[],
  options: RunCliOptions = {},
): Promise<{ readonly exitCode: number; readonly runtime: CoreRuntime }> {
  const env = options.env ?? process.env;
  const streams = options.streams ?? DEFAULT_STREAMS;
  const preScanDebugTelemetry = argv.includes('--debug-telemetry');
  const preScanVerbose = argv.includes('--verbose') || argv.includes('-v');

  const runtime = new CoreRuntime({
    env,
    cwd: options.cwd,
    homeDir: options.homeDir,
    debugTelemetry: preScanDebugTelemetry || env['CLI_DEBUG_TELEMETRY'] === '1',
    verbose: preScanVerbose || env['CLI_LOG_LEVEL'] === 'debug',
  });

  const configWarning = runtime.configStore.getLoadWarning();
  if (configWarning) {
    streams.stderr(`[WARN] ${configWarning}\n`);
  }

  // Always register built-in platform module (`@generic-cli/plugin-manager`)
  runtime.registry.register(pluginManagerManifest);

  // Register optional whitelisted plugins if enabled in ~/.generic-cli/config.yaml
  for (const optionalManifest of [skillsPluginManifest]) {
    if (runtime.configStore.isPluginEnabled(optionalManifest.id)) {
      runtime.registry.register(optionalManifest);
    }
  }

  const externalPluginEnv = env['CLI_DEV_PLUGINS'];
  if (externalPluginEnv) {
    const cliSettings = runtime.configStore.getCliSettings();
    if (!cliSettings.allowCommunityPlugins) {
      streams.stderr(
        '[WARN] CLI_DEV_PLUGINS ignorado pois cli.allowCommunityPlugins=false em ~/.generic-cli/config.yaml.\n',
      );
    } else {
      const outcomes = await runtime.registry.loadExternalPluginDirs(
        externalPluginEnv.split(','),
      );
      for (const outcome of outcomes) {
        if (outcome.error) {
          streams.stderr(
            `[WARN] Plugin externo ignorado (${outcome.path}): ${outcome.error.message}\n`,
          );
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
    .version('1.0.0')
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
    .exitOverride();

  registerConfigCommands({
    program,
    runtime,
    streams,
    env,
    isTTYOverride: options.isTTY,
    getGlobalFlags: () => program.opts<GlobalCliFlags>(),
    onResult: (code, mode) => {
      executionState.exitCode = code;
      executionState.mode = mode;
    },
  });

  const groupNodes = new Map<string, Command>();

  const ensureGroupNode = (groupPath: readonly string[]): Command => {
    const key = groupPath.join(' ');
    const cached = groupNodes.get(key);
    if (cached) return cached;

    const parent =
      groupPath.length === 1 ? program : ensureGroupNode(groupPath.slice(0, -1));
    const segmentName = groupPath[groupPath.length - 1]!;
    const groupCmd = parent
      .command(segmentName)
      .description(`Comandos do grupo "${key}" (compartilhado entre plugins)`);

    groupCmd.action(async () => {
      const globalOpts = program.opts<GlobalCliFlags>();
      const effectiveTTY =
        Boolean(globalOpts.simulateTui) || (options.isTTY ?? Boolean(process.stdout.isTTY));
      const isCI = env['CI'] === 'true' || env['CI'] === '1';

      if (effectiveTTY && globalOpts.tui !== false && !globalOpts.json && !isCI) {
        executionState.mode = 'tui';
        const candidates = runtime.registry.getSubcommandsUnderPrefix(groupPath);
        const { launchGroupSelectorTui } = await import('../tui/tui-launcher.js');
        executionState.exitCode = await launchGroupSelectorTui(runtime, groupPath, candidates, {
          themeSpecifier: globalOpts.theme,
          simulateSnapshot: Boolean(globalOpts.simulateTui),
          writeStdout: streams.stdout,
        });
      } else {
        executionState.mode = 'help';
        streams.stdout(groupCmd.helpInformation());
        executionState.exitCode = 0;
      }
    });

    groupNodes.set(key, groupCmd);
    return groupCmd;
  };

  for (const entry of runtime.registry.listCommands()) {
    const { command, plugin } = entry;
    const parent =
      command.path.length === 1
        ? program
        : ensureGroupNode(command.path.slice(0, -1));
    const leafName = command.path[command.path.length - 1]!;

    const leafCmd = parent
      .command(leafName)
      .summary(command.summary)
      .description(
        `${command.description ?? command.summary}\nPlugin: ${plugin.manifest.id} [${plugin.trustTier}]`,
      );

    if (command.args) {
      for (const argDef of command.args) {
        const bracketed = argDef.required ? `<${argDef.name}>` : `[${argDef.name}]`;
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

    leafCmd.action(async (...actionParams: unknown[]) => {
      const globalOpts = program.opts<GlobalCliFlags>();
      const localOpts = (actionParams[command.args?.length ?? 0] ?? {}) as Record<
        string,
        unknown
      >;

      const mappedArgs: Record<string, string | undefined> = {};
      command.args?.forEach((argDef, idx) => {
        const val = actionParams[idx];
        mappedArgs[argDef.name] = typeof val === 'string' ? val : undefined;
      });

      const rawInput: RawCommandInput = {
        args: mappedArgs,
        options: localOpts,
      };

      const effectiveTTY =
        Boolean(globalOpts.simulateTui) || (options.isTTY ?? Boolean(process.stdout.isTTY));
      const execEnv: ExecutionEnv = {
        isTTY: effectiveTTY,
        isCI: env['CI'] === 'true' || env['CI'] === '1',
        forceNoTui: globalOpts.tui === false,
        jsonOutput: Boolean(globalOpts.json),
      };

      const mode = command.resolveMode
        ? command.resolveMode(rawInput, execEnv)
        : 'headless';

      if (mode === 'tui' && command.loadTui) {
        executionState.mode = 'tui';
        const { launchCommandTui } = await import('../tui/tui-launcher.js');
        executionState.exitCode = await launchCommandTui(runtime, entry, rawInput, {
          themeSpecifier: globalOpts.theme,
          simulateSnapshot: Boolean(globalOpts.simulateTui),
          writeStdout: streams.stdout,
        });
        return;
      }

      executionState.mode = 'headless';
      const outcome = await runtime.executeHeadless(entry, rawInput);
      if (outcome.isOk()) {
        writeHeadlessSuccess(outcome.value, Boolean(globalOpts.json), streams);
        executionState.exitCode = 0;
      } else {
        writeHeadlessError(outcome.error, Boolean(globalOpts.json), streams);
        executionState.exitCode = outcome.error.exitCode;
      }
    });
  }

  program.action(async () => {
    const globalOpts = program.opts<GlobalCliFlags>();
    const effectiveTTY =
      Boolean(globalOpts.simulateTui) || (options.isTTY ?? Boolean(process.stdout.isTTY));
    const isCI = env['CI'] === 'true' || env['CI'] === '1';

    if (effectiveTTY && globalOpts.tui !== false && !globalOpts.json && !isCI) {
      executionState.mode = 'tui';
      const { launchRootShellTui } = await import('../tui/tui-launcher.js');
      executionState.exitCode = await launchRootShellTui(runtime, {
        themeSpecifier: globalOpts.theme,
        simulateSnapshot: Boolean(globalOpts.simulateTui),
        writeStdout: streams.stdout,
      });
    } else {
      executionState.mode = 'help';
      streams.stdout(program.helpInformation());
      executionState.exitCode = 0;
    }
  });

  try {
    await program.parseAsync([...argv]);
  } catch (err) {
    if (err instanceof CommanderError) {
      if (err.code === 'commander.helpDisplayed' || err.code === 'commander.version') {
        return { exitCode: 0, runtime };
      }
      return { exitCode: err.exitCode || 2, runtime };
    }
    throw err;
  }

  // Print farewell splash on clean headless completion (`exitCode === 0` and not `--json` / `--help`)
  // (TUI farewell is rendered directly by `tui-launcher.tsx` using `<FarewellBanner>`)
  const globalOpts = program.opts<GlobalCliFlags>();
  if (
    executionState.mode === 'headless' &&
    executionState.exitCode === 0 &&
    !globalOpts.json &&
    runtime.configStore.getCliSettings().showFarewell
  ) {
    writeHeadlessFarewell(streams);
  }

  await runtime.flushBackgroundServices();
  return { exitCode: executionState.exitCode, runtime };
}
