import {
  Badge,
  KeyHintBar,
  Panel,
  Row,
  SelectList,
  Stack,
  StatusAlert,
  Text,
  useKeymap,
} from '@generic-cli/components';
import type { CoreRuntime, ResolvedCommandEntry } from '@generic-cli/core';
import React, { useEffect, useMemo, useState } from 'react';
import { CommandHostContainer } from './CommandHostContainer.js';

const EMPTY_RAW_INPUT = { args: {}, options: {} } as const;

type RootSelection =
  | { readonly kind: 'addon_cmd'; readonly entry: ResolvedCommandEntry };

export function RootShellView({
  runtime,
  fallbackWarning,
  onDone,
}: {
  readonly runtime: CoreRuntime;
  readonly fallbackWarning?: string;
  readonly onDone: (code: number) => void;
}): React.ReactElement {
  const { pushBackHandler } = useKeymap();
  const [activeSubscreen, setActiveSubscreen] = useState<RootSelection | null>(null);
  const stableRawInput = useMemo(() => EMPTY_RAW_INPUT, []);

  // Level-2 `Esc` pops back to Root Menu when inside a subscreen; at Root Menu `Esc` exits CLI
  useEffect(() => {
    if (!activeSubscreen) return;
    return pushBackHandler(() => {
      setActiveSubscreen(null);
    });
  }, [activeSubscreen, pushBackHandler]);

  const addons = runtime.registry.listAddons();
  const modules = runtime.registry.listModules();
  const groupedItems = useMemo(() => {
    const commands = [...runtime.registry.listCommands()].sort(
      (a, b) =>
        a.addon.manifest.name.localeCompare(b.addon.manifest.name) ||
        a.key.localeCompare(b.key),
    );
    return commands.map((entry) => ({
      id: entry.key,
      label: entry.key,
      group: entry.addon.manifest.name,
      badge: entry.addon.manifest.id,
      badgeVariant:
        entry.addon.trustTier === 'community'
          ? ('warning' as const)
          : ('info' as const),
      description: entry.command.summary,
      value: { kind: 'addon_cmd', entry } as RootSelection,
    }));
  }, [runtime]);

  if (activeSubscreen?.kind === 'addon_cmd') {
    return (
      <CommandHostContainer
        runtime={runtime}
        entry={activeSubscreen.entry}
        rawInput={stableRawInput}
        onComplete={onDone}
      />
    );
  }

  return (
    <Stack gap={1} paddingY={1}>
      {fallbackWarning ? (
        <StatusAlert
          variant="warning"
          title="Fallback de Tema Aplicado"
          message={fallbackWarning}
        />
      ) : null}

      <Panel
        title="Generic CLI — Plataforma Modular InnerSource"
        subtitle={`${addons.length + modules.length} extensões ativas (lazy loaded)`}
        borderColor="border.focus"
      >
        <Row gap={2} wrap="wrap">
          <Text color="fg.secondary">Extensões ativas:</Text>
          {[...modules, ...addons].map((p) => (
            <Row key={p.manifest.id} gap={0}>
              <Badge variant={p.trustTier === 'community' ? 'warning' : 'success'}>
                {p.manifest.id}
              </Badge>
              {p.compatibility.state === 'DEPRECATED' ? (
                <Badge variant="danger">DEPRECATED</Badge>
              ) : null}
            </Row>
          ))}
        </Row>

        <Text color="fg.secondary">
          Selecione um comando (pressione / para filtrar por comando ou addon):
        </Text>
        <SelectList<RootSelection>
          items={groupedItems}
          maxVisible={12}
          searchable
          searchPlaceholder="Filtrar comandos ou addons..."
          onSelect={(item) => setActiveSubscreen(item.value)}
        />
      </Panel>

      <KeyHintBar
        hints={[
          { keyLabel: '↑/↓', action: 'Navegar' },
          { keyLabel: '/', action: 'Filtrar' },
          { keyLabel: 'Enter', action: 'Abrir' },
        ]}
      />
    </Stack>
  );
}
