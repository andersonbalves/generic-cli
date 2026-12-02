import {
  CliError,
  type RawCommandInput,
  type TrustTier,
  type TuiViewProps,
} from '@generic-cli/api';
import {
  AddonErrorBoundary,
  FarewellBanner,
  KeymapProvider,
  ThemeProvider,
  mountTui,
  renderTuiToString,
} from '@generic-cli/components';
import type { CoreRuntime, ResolvedCommandEntry } from '@generic-cli/core';
import React from 'react';
import { writeHeadlessError } from '../commander/headless-formatter.js';
import { GroupSelectorView } from './views/GroupSelectorView.js';
import { RootShellView } from './views/RootShellView.js';

export interface TuiLaunchOptions {
  readonly themeSpecifier?: string;
  readonly simulateSnapshot?: boolean;
  readonly writeStdout?: (text: string) => void;
  readonly writeStderr?: (text: string) => void;
  readonly jsonOutput?: boolean;
}

interface HostTuiConfig {
  readonly runtime: CoreRuntime;
  readonly options: TuiLaunchOptions;
  readonly allowQuitShortcut?: boolean;
  readonly telemetry: {
    readonly addonId: string;
    readonly trustTier: TrustTier;
    readonly command: string;
  };
  readonly renderContent: (
    setExitCode: (code: number) => void,
    fallbackWarning?: string,
  ) => React.ReactElement;
}

function getWriters(options: TuiLaunchOptions): {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
} {
  return {
    stdout: options.writeStdout ?? ((t) => process.stdout.write(t)),
    stderr: options.writeStderr ?? ((t) => process.stderr.write(t)),
  };
}

function printTuiFarewellIfEnabled(
  runtime: CoreRuntime,
  exitCode: number,
  options: TuiLaunchOptions,
): void {
  if (exitCode !== 0) return;
  if (options.jsonOutput) return;
  if (!runtime.configStore.getCliSettings().showFarewell) return;

  const { theme, customThemes } = runtime.resolveTheme(options.themeSpecifier);
  const banner = renderTuiToString(
    <ThemeProvider initialTheme={theme} customThemes={customThemes}>
      <FarewellBanner cliName="Generic CLI" />
    </ThemeProvider>,
  );
  getWriters(options).stderr(`${banner}\n`);
}

async function reportTuiLoadError(
  runtime: CoreRuntime,
  addonId: string,
  trustTier: TrustTier,
  command: string,
  cause: unknown,
  options: TuiLaunchOptions,
): Promise<number> {
  const detail = cause instanceof Error ? cause.message : String(cause);
  const cliErr = CliError.internal(
    'TUI_LOAD_FAILED',
    `Falha ao carregar ou montar a interface TUI de "${command}": ${detail}`,
    {
      cause,
      hint: 'Execute com --no-tui para usar o modo headless ou reporte o erro ao mantenedor do addon.',
    },
  );
  await runtime.telemetry.recordImmediate(addonId, trustTier, 'tui.load_failed', {
    command,
    errorCode: cliErr.code,
    error: detail,
  });
  writeHeadlessError(cliErr, Boolean(options.jsonOutput), getWriters(options));
  return cliErr.exitCode;
}

/**
 * Unified TUI host lifecycle shared by command views, group selectors, and the root shell.
 * Enforces theme resolution, KeymapProvider (Ctrl+C -> 130, root-only `q`), Host Safety Net
 * around render/mount, closing telemetry (`command.tui_closed`), and stderr farewell banner.
 */
async function mountHostTui(config: HostTuiConfig): Promise<number> {
  const { runtime, options, allowQuitShortcut = false, telemetry, renderContent } = config;
  const writers = getWriters(options);
  const startTime = performance.now();

  const { theme, customThemes, fallbackWarning } = runtime.resolveTheme(
    options.themeSpecifier,
  );
  if (fallbackWarning && !options.simulateSnapshot) {
    writers.stderr(`[WARN] ${fallbackWarning}\n`);
  }

  let exitCode = 0;
  const setExitCode = (code: number) => {
    exitCode = code;
  };

  runtime.telemetry.record(telemetry.addonId, telemetry.trustTier, 'command.tui_opened', {
    command: telemetry.command,
    theme: theme.name,
  });

  const element = (
    <ThemeProvider initialTheme={theme} customThemes={customThemes}>
      <KeymapProvider
        allowQuitShortcut={allowQuitShortcut}
        onExitComplete={setExitCode}
        onShortcutError={(shortcutKey, err) => {
          exitCode = 1;
          void runtime.telemetry.recordImmediate(
            telemetry.addonId,
            telemetry.trustTier,
            'tui.shortcut_error',
            {
              command: telemetry.command,
              key: shortcutKey,
              error: err instanceof Error ? err.message : String(err),
            },
          );
        }}
      >
        {renderContent(setExitCode, fallbackWarning)}
      </KeymapProvider>
    </ThemeProvider>
  );

  try {
    if (options.simulateSnapshot) {
      const rendered = renderTuiToString(element);
      writers.stdout(`${rendered}\n`);
    } else {
      await mountTui(element, { exitOnCtrlC: false });
    }
  } catch (cause) {
    return reportTuiLoadError(
      runtime,
      telemetry.addonId,
      telemetry.trustTier,
      telemetry.command,
      cause,
      options,
    );
  }

  const durationMs = Math.round(performance.now() - startTime);
  runtime.telemetry.record(telemetry.addonId, telemetry.trustTier, 'command.tui_closed', {
    command: telemetry.command,
    exitCode,
    durationMs,
  });

  printTuiFarewellIfEnabled(runtime, exitCode, options);
  return exitCode;
}

export async function launchCommandTui(
  runtime: CoreRuntime,
  entry: ResolvedCommandEntry,
  rawInput: RawCommandInput,
  options: TuiLaunchOptions = {},
): Promise<number> {
  if (!entry.command.loadTui) {
    const res = await runtime.executeHeadless(entry, rawInput);
    return res.isOk() ? 0 : res.error.exitCode;
  }

  let ViewComponent: (props: TuiViewProps) => React.ReactElement;
  try {
    const tuiModule = await entry.command.loadTui();
    if (typeof tuiModule?.View !== 'function') {
      throw new Error('O módulo TUI não exportou uma função "View".');
    }
    ViewComponent = tuiModule.View as (props: TuiViewProps) => React.ReactElement;
  } catch (cause) {
    return reportTuiLoadError(
      runtime,
      entry.addon.manifest.id,
      entry.addon.trustTier,
      entry.key,
      cause,
      options,
    );
  }

  const ctx =
    entry.addon.kind === 'module'
      ? runtime.createPlatformContext(entry.addon)
      : runtime.createAddonContext(entry.addon);

  return mountHostTui({
    runtime,
    options,
    allowQuitShortcut: false,
    telemetry: {
      addonId: entry.addon.manifest.id,
      trustTier: entry.addon.trustTier,
      command: entry.key,
    },
    renderContent: (setExitCode) => (
      <AddonErrorBoundary
        addonId={entry.addon.manifest.id}
        onError={(addonId, err) => {
          setExitCode(1);
          void runtime.telemetry.recordImmediate(
            addonId,
            entry.addon.trustTier,
            'tui.unhandled_render_crash',
            { error: err instanceof Error ? err.message : String(err) },
          );
        }}
      >
        <ViewComponent
          ctx={ctx}
          rawInput={rawInput}
          onExit={(code = 0) => setExitCode(code)}
        />
      </AddonErrorBoundary>
    ),
  });
}

export async function launchGroupSelectorTui(
  runtime: CoreRuntime,
  groupPrefix: readonly string[],
  candidates: readonly ResolvedCommandEntry[],
  options: TuiLaunchOptions = {},
): Promise<number> {
  return mountHostTui({
    runtime,
    options,
    allowQuitShortcut: false,
    telemetry: {
      addonId: '@generic-cli/cli',
      trustTier: 'builtin',
      command: groupPrefix.join(' '),
    },
    renderContent: (setExitCode) => (
      <GroupSelectorView
        runtime={runtime}
        groupPrefix={groupPrefix}
        candidates={candidates}
        onDone={setExitCode}
      />
    ),
  });
}

export async function launchRootShellTui(
  runtime: CoreRuntime,
  options: TuiLaunchOptions = {},
): Promise<number> {
  return mountHostTui({
    runtime,
    options,
    allowQuitShortcut: true,
    telemetry: {
      addonId: '@generic-cli/cli',
      trustTier: 'builtin',
      command: '<root>',
    },
    renderContent: (setExitCode, fallbackWarning) => (
      <RootShellView
        runtime={runtime}
        fallbackWarning={fallbackWarning}
        onDone={setExitCode}
      />
    ),
  });
}
