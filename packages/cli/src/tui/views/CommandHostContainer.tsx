import type { RawCommandInput, TuiViewProps } from '@generic-cli/api';
import {
  DataTable,
  KeyHintBar,
  Panel,
  PluginErrorBoundary,
  Stack,
  StatusAlert,
  Text,
  useKeymap,
  useKeyboard,
} from '@generic-cli/components';
import type { CoreRuntime, ResolvedCommandEntry } from '@generic-cli/core';
import React, { useEffect, useState } from 'react';

export interface CommandHostContainerProps {
  readonly runtime: CoreRuntime;
  readonly entry: ResolvedCommandEntry;
  readonly rawInput: RawCommandInput;
  readonly onComplete: (exitCode: number) => void;
}

export function CommandHostContainer({
  runtime,
  entry,
  rawInput,
  onComplete,
}: CommandHostContainerProps): React.ReactElement {
  const { requestExit } = useKeymap();
  const [LoadedView, setLoadedView] = useState<
    ((props: TuiViewProps) => React.ReactElement) | null
  >(null);
  const [headlessMsg, setHeadlessMsg] = useState<string | null>(null);
  const [headlessTable, setHeadlessTable] = useState<{
    columns: ReadonlyArray<{ key: string; header: string }>;
    rows: ReadonlyArray<Record<string, string | number | boolean>>;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useKeyboard((_input, key) => {
    if ((headlessMsg || headlessTable || errorMsg) && key.return) {
      const code = errorMsg ? 1 : 0;
      onComplete(code);
      requestExit(code);
    }
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (entry.command.loadTui) {
        const tuiMod = await entry.command.loadTui();
        if (active) {
          setLoadedView(
            () => tuiMod.View as (props: TuiViewProps) => React.ReactElement,
          );
        }
      } else {
        const res = await runtime.executeHeadless(entry, rawInput);
        if (!active) return;
        if (res.isOk()) {
          setHeadlessMsg(res.value.message ?? 'Comando concluído com sucesso.');
          if (res.value.table) setHeadlessTable(res.value.table);
        } else {
          onComplete(res.error.exitCode);
          setErrorMsg(`${res.error.message}${res.error.hint ? ` (${res.error.hint})` : ''}`);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [entry, rawInput, runtime, onComplete]);

  const ctx =
    entry.plugin.kind === 'module'
      ? runtime.createPlatformContext(entry.plugin)
      : runtime.createPluginContext(entry.plugin);

  if (LoadedView) {
    return (
      <PluginErrorBoundary
        pluginId={entry.plugin.manifest.id}
        onError={(pluginId, err) => {
          onComplete(1);
          void runtime.telemetry.recordImmediate(
            pluginId,
            entry.plugin.trustTier,
            'tui.unhandled_render_crash',
            { error: err instanceof Error ? err.message : String(err) },
          );
        }}
      >
        <LoadedView
          ctx={ctx}
          rawInput={rawInput}
          onExit={(code = 0) => onComplete(code)}
        />
      </PluginErrorBoundary>
    );
  }

  if (errorMsg) {
    return (
      <Stack paddingY={1}>
        <StatusAlert
          variant="danger"
          title={`Erro em "${entry.key}"`}
          message={errorMsg}
          hint="Pressione Enter ou Esc para voltar."
        />
      </Stack>
    );
  }

  if (headlessTable || headlessMsg) {
    return (
      <Stack gap={1} paddingY={1}>
        <Panel title={`Resultado: ${entry.key}`} subtitle={entry.plugin.manifest.id}>
          {headlessMsg ? <Text color="status.success">{headlessMsg}</Text> : null}
          {headlessTable ? (
            <DataTable columns={headlessTable.columns} rows={headlessTable.rows} />
          ) : null}
        </Panel>
        <KeyHintBar hints={[{ keyLabel: 'Enter', action: 'Concluir' }]} />
      </Stack>
    );
  }

  return (
    <Stack paddingY={1}>
      <Text color="fg.muted">
        Carregando módulo do plugin "{entry.plugin.manifest.id}"...
      </Text>
    </Stack>
  );
}
