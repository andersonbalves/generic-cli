import type { RawCommandInput, TuiViewProps } from '@generic-cli/api';
import {
  AddonErrorBoundary,
  DataTable,
  KeyHintBar,
  Panel,
  Stack,
  StatusAlert,
  Text,
  useCancelableAction,
  useKeyboard,
  useKeymap,
} from '@generic-cli/components';
import type { CoreRuntime, ResolvedCommandEntry } from '@generic-cli/core';
import React, { useEffect, useMemo, useState } from 'react';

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
  const { runCancelable } = useCancelableAction();
  const [LoadedView, setLoadedView] = useState<
    ((props: TuiViewProps) => React.ReactElement) | null
  >(null);
  const [headlessMsg, setHeadlessMsg] = useState<string | null>(null);
  const [headlessTable, setHeadlessTable] = useState<{
    columns: ReadonlyArray<{ key: string; header: string }>;
    rows: ReadonlyArray<Record<string, string | number | boolean>>;
  } | null>(null);
  const [errorState, setErrorState] = useState<{
    readonly message: string;
    readonly exitCode: number;
  } | null>(null);

  useKeyboard((_input, key) => {
    if ((headlessMsg || headlessTable || errorState) && key.return) {
      const code = errorState ? errorState.exitCode : 0;
      onComplete(code);
      requestExit(code);
    }
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (entry.command.loadTui) {
        try {
          const tuiMod = await entry.command.loadTui();
          if (typeof tuiMod?.View !== 'function') {
            throw new Error('O módulo TUI não exportou uma função "View".');
          }
          if (active) {
            setLoadedView(
              () => tuiMod.View as (props: TuiViewProps) => React.ReactElement,
            );
          }
        } catch (cause) {
          if (!active) return;
          const detail = cause instanceof Error ? cause.message : String(cause);
          void runtime.telemetry.recordImmediate(
            entry.addon.manifest.id,
            entry.addon.trustTier,
            'tui.load_failed',
            { command: entry.key, error: detail },
          );
          onComplete(1);
          setErrorState({
            message: `Falha ao carregar TUI: ${detail}`,
            exitCode: 1,
          });
        }
      } else {
        const outcome = await runCancelable(entry.key, (signal) =>
          runtime.executeHeadless(entry, rawInput, { signal }),
        );
        if (!active) return;
        if (outcome.cancelled) {
          onComplete(130);
          setErrorState({
            message: 'Operação cancelada pelo usuário.',
            exitCode: 130,
          });
          return;
        }
        const res = outcome.result;
        if (res.isOk()) {
          setHeadlessMsg(res.value.message ?? 'Comando concluído com sucesso.');
          if (res.value.table) setHeadlessTable(res.value.table);
        } else {
          onComplete(res.error.exitCode);
          setErrorState({
            message: `${res.error.message}${res.error.hint ? ` (${res.error.hint})` : ''}`,
            exitCode: res.error.exitCode,
          });
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [entry, rawInput, runtime, onComplete, runCancelable]);

  const ctx = useMemo(
    () =>
      entry.addon.kind === 'module'
        ? runtime.createPlatformContext(entry.addon)
        : runtime.createAddonContext(entry.addon),
    [entry.addon, runtime],
  );

  if (LoadedView) {
    return (
      <AddonErrorBoundary
        addonId={entry.addon.manifest.id}
        onError={(addonId, err) => {
          onComplete(1);
          void runtime.telemetry.recordImmediate(
            addonId,
            entry.addon.trustTier,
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
      </AddonErrorBoundary>
    );
  }

  if (errorState) {
    return (
      <Stack paddingY={1}>
        <StatusAlert
          variant="danger"
          title={`Erro em "${entry.key}"`}
          message={errorState.message}
          hint="Pressione Enter ou Esc para voltar."
        />
      </Stack>
    );
  }

  if (headlessTable || headlessMsg) {
    return (
      <Stack gap={1} paddingY={1}>
        <Panel title={`Resultado: ${entry.key}`} subtitle={entry.addon.manifest.id}>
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
        Carregando módulo do addon "{entry.addon.manifest.id}"...
      </Text>
    </Stack>
  );
}
