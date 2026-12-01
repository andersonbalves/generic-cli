import type { RawCommandInput, TuiViewProps } from '@generic-cli/api';
import {
  FarewellBanner,
  KeymapProvider,
  PluginErrorBoundary,
  ThemeProvider,
  mountTui,
  renderTuiToString,
} from '@generic-cli/components';
import type { CoreRuntime, ResolvedCommandEntry } from '@generic-cli/core';
import React from 'react';
import { ConfigManagerView } from './views/ConfigManagerView.js';
import { GroupSelectorView } from './views/GroupSelectorView.js';
import { RootShellView } from './views/RootShellView.js';

export interface TuiLaunchOptions {
  readonly themeSpecifier?: string;
  readonly simulateSnapshot?: boolean;
  readonly writeStdout?: (text: string) => void;
}

function printTuiFarewellIfEnabled(
  runtime: CoreRuntime,
  exitCode: number,
  options: TuiLaunchOptions,
): void {
  if (exitCode !== 0) return;
  if (!runtime.configStore.getCliSettings().showFarewell) return;

  const { theme, customThemes } = runtime.resolveTheme(options.themeSpecifier);
  const banner = renderTuiToString(
    <ThemeProvider initialTheme={theme} customThemes={customThemes}>
      <FarewellBanner cliName="Generic CLI" />
    </ThemeProvider>,
  );
  (options.writeStdout ?? ((t) => process.stdout.write(t)))(`${banner}\n`);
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

  const { theme, customThemes, fallbackWarning } = runtime.resolveTheme(
    options.themeSpecifier,
  );
  if (fallbackWarning && !options.simulateSnapshot) {
    process.stderr.write(`[WARN] ${fallbackWarning}\n`);
  }

  const tuiModule = await entry.command.loadTui();
  const ViewComponent = tuiModule.View as (props: TuiViewProps) => React.ReactElement;
  const ctx = runtime.createPluginContext(entry.plugin);
  let exitCode = 0;

  const element = (
    <ThemeProvider initialTheme={theme} customThemes={customThemes}>
      <KeymapProvider
        onExitComplete={(code) => {
          exitCode = code;
        }}
      >
        <PluginErrorBoundary
          pluginId={entry.plugin.manifest.id}
          onError={(pluginId, err) => {
            exitCode = 1;
            void runtime.telemetry.recordImmediate(
              pluginId,
              entry.plugin.trustTier,
              'tui.unhandled_render_crash',
              { error: err instanceof Error ? err.message : String(err) },
            );
          }}
        >
          <ViewComponent
            ctx={ctx}
            rawInput={rawInput}
            onExit={(code = 0) => {
              exitCode = code;
            }}
          />
        </PluginErrorBoundary>
      </KeymapProvider>
    </ThemeProvider>
  );

  runtime.telemetry.record(
    entry.plugin.manifest.id,
    entry.plugin.trustTier,
    'command.tui_opened',
    { command: entry.key, theme: theme.name },
  );

  if (options.simulateSnapshot) {
    const rendered = renderTuiToString(element);
    (options.writeStdout ?? ((t) => process.stdout.write(t)))(`${rendered}\n`);
    printTuiFarewellIfEnabled(runtime, exitCode, options);
    return exitCode;
  }

  await mountTui(element);
  printTuiFarewellIfEnabled(runtime, exitCode, options);
  return exitCode;
}

export async function launchGroupSelectorTui(
  runtime: CoreRuntime,
  groupPrefix: readonly string[],
  candidates: readonly ResolvedCommandEntry[],
  options: TuiLaunchOptions = {},
): Promise<number> {
  const { theme, customThemes } = runtime.resolveTheme(options.themeSpecifier);
  let exitCode = 0;

  const element = (
    <ThemeProvider initialTheme={theme} customThemes={customThemes}>
      <KeymapProvider
        onExitComplete={(code) => {
          exitCode = code;
        }}
      >
        <GroupSelectorView
          runtime={runtime}
          groupPrefix={groupPrefix}
          candidates={candidates}
          onDone={(code) => {
            exitCode = code;
          }}
        />
      </KeymapProvider>
    </ThemeProvider>
  );

  if (options.simulateSnapshot) {
    const rendered = renderTuiToString(element);
    (options.writeStdout ?? ((t) => process.stdout.write(t)))(`${rendered}\n`);
    printTuiFarewellIfEnabled(runtime, exitCode, options);
    return exitCode;
  }

  await mountTui(element);
  printTuiFarewellIfEnabled(runtime, exitCode, options);
  return exitCode;
}

export async function launchRootShellTui(
  runtime: CoreRuntime,
  options: TuiLaunchOptions = {},
): Promise<number> {
  const { theme, customThemes, fallbackWarning } = runtime.resolveTheme(
    options.themeSpecifier,
  );
  let exitCode = 0;

  const element = (
    <ThemeProvider initialTheme={theme} customThemes={customThemes}>
      <KeymapProvider
        onExitComplete={(code) => {
          exitCode = code;
        }}
      >
        <RootShellView
          runtime={runtime}
          fallbackWarning={fallbackWarning}
          onDone={(code) => {
            exitCode = code;
          }}
        />
      </KeymapProvider>
    </ThemeProvider>
  );

  if (options.simulateSnapshot) {
    const rendered = renderTuiToString(element);
    (options.writeStdout ?? ((t) => process.stdout.write(t)))(`${rendered}\n`);
    printTuiFarewellIfEnabled(runtime, exitCode, options);
    return exitCode;
  }

  await mountTui(element);
  printTuiFarewellIfEnabled(runtime, exitCode, options);
  return exitCode;
}

export async function launchConfigManagerTui(
  runtime: CoreRuntime,
  options: TuiLaunchOptions = {},
): Promise<number> {
  const { theme, customThemes } = runtime.resolveTheme(options.themeSpecifier);
  let exitCode = 0;

  const element = (
    <ThemeProvider initialTheme={theme} customThemes={customThemes}>
      <KeymapProvider
        onExitComplete={(code) => {
          exitCode = code;
        }}
      >
        <ConfigManagerView runtime={runtime} />
      </KeymapProvider>
    </ThemeProvider>
  );

  if (options.simulateSnapshot) {
    const rendered = renderTuiToString(element);
    (options.writeStdout ?? ((t) => process.stdout.write(t)))(`${rendered}\n`);
    printTuiFarewellIfEnabled(runtime, exitCode, options);
    return exitCode;
  }

  await mountTui(element);
  printTuiFarewellIfEnabled(runtime, exitCode, options);
  return exitCode;
}
