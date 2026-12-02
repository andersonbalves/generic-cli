import type { ArgDescriptor, RawCommandInput, TuiViewProps } from '@generic-cli/api';
import {
  AddonErrorBoundary,
  DataTable,
  KeyHintBar,
  Panel,
  Stack,
  StatusAlert,
  Text,
  TextInput,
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

function getMissingRequiredArgs(
  args: readonly ArgDescriptor[] | undefined,
  provided: RawCommandInput['args'],
): readonly ArgDescriptor[] {
  if (!args || args.length === 0) return [];
  return args.filter((arg) => {
    if (!arg.required) return false;
    const val = provided[arg.name];
    if (val === undefined) return true;
    if (typeof val === 'string') return val.trim().length === 0;
    return val.length === 0;
  });
}

export function CommandHostContainer({
  runtime,
  entry,
  rawInput,
  onComplete,
}: CommandHostContainerProps): React.ReactElement {
  const { requestExit } = useKeymap();
  const { runCancelable } = useCancelableAction();

  // When launched from the root shell / group selector without required args,
  // collect them interactively before running the headless command.
  const missingRequiredArgs = useMemo(
    () =>
      entry.command.loadTui
        ? []
        : getMissingRequiredArgs(entry.command.args, rawInput.args),
    [entry.command.args, entry.command.loadTui, rawInput.args],
  );

  const [collectedArgs, setCollectedArgs] = useState<
    Record<string, string | readonly string[]>
  >({});
  const [argStepIndex, setArgStepIndex] = useState(0);
  const [currentArgValue, setCurrentArgValue] = useState('');

  const collectingArgs = argStepIndex < missingRequiredArgs.length;

  const effectiveInput = useMemo<RawCommandInput>(
    () =>
      Object.keys(collectedArgs).length === 0
        ? rawInput
        : {
            ...rawInput,
            args: { ...rawInput.args, ...collectedArgs },
          },
    [rawInput, collectedArgs],
  );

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
    if (collectingArgs) return;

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
          runtime.executeHeadless(entry, effectiveInput, { signal }),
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
  }, [collectingArgs, entry, effectiveInput, runtime, onComplete, runCancelable]);

  const ctx = useMemo(
    () =>
      entry.addon.kind === 'module'
        ? runtime.createPlatformContext(entry.addon)
        : runtime.createAddonContext(entry.addon),
    [entry.addon, runtime],
  );

  if (collectingArgs) {
    const activeArg = missingRequiredArgs[argStepIndex]!;
    const handleArgSubmit = (val: string) => {
      const trimmed = val.trim();
      const parsedVal: string | readonly string[] = activeArg.variadic
        ? trimmed.split(/\s+/).filter(Boolean)
        : trimmed;
      setCollectedArgs((prev) => ({ ...prev, [activeArg.name]: parsedVal }));
      setCurrentArgValue('');
      setArgStepIndex((i) => i + 1);
    };

    return (
      <Stack gap={1} paddingY={1}>
        <Panel
          title={`Argumentos de "${entry.key}" (${argStepIndex + 1}/${missingRequiredArgs.length})`}
          subtitle={entry.addon.manifest.id}
          borderColor="border.focus"
        >
          <Text color="fg.secondary">{activeArg.description}</Text>
          <TextInput
            label={activeArg.variadic ? `${activeArg.name}...` : activeArg.name}
            placeholder={
              activeArg.variadic
                ? 'Informe um ou mais valores separados por espaço'
                : `Valor obrigatório para <${activeArg.name}>`
            }
            value={currentArgValue}
            onChange={setCurrentArgValue}
            validate={(v) =>
              v.trim().length === 0
                ? `O argumento <${activeArg.name}> é obrigatório.`
                : null
            }
            onSubmit={handleArgSubmit}
          />
        </Panel>
        <KeyHintBar hints={[{ keyLabel: 'Enter', action: 'Confirmar' }]} />
      </Stack>
    );
  }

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
          rawInput={effectiveInput}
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
