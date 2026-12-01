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
import React, { useEffect, useState } from 'react';
import { CommandHostContainer } from './CommandHostContainer.js';
import { ConfigManagerView } from './ConfigManagerView.js';

type RootSelection =
  | { readonly kind: 'plugin_cmd'; readonly entry: ResolvedCommandEntry }
  | { readonly kind: 'core_config' };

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

  // Level-2 `Esc` pops back to Root Menu when inside a subscreen; at Root Menu `Esc` exits CLI
  useEffect(() => {
    if (!activeSubscreen) return;
    return pushBackHandler(() => {
      setActiveSubscreen(null);
    });
  }, [activeSubscreen, pushBackHandler]);

  if (activeSubscreen?.kind === 'core_config') {
    return <ConfigManagerView runtime={runtime} />;
  }

  if (activeSubscreen?.kind === 'plugin_cmd') {
    return (
      <CommandHostContainer
        runtime={runtime}
        entry={activeSubscreen.entry}
        rawInput={{ args: {}, options: {} }}
        onComplete={onDone}
      />
    );
  }

  const plugins = runtime.registry.listPlugins();
  const commands = runtime.registry.listCommands();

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
        subtitle={`${plugins.length} plugins ativos (lazy loaded)`}
        borderColor="border.focus"
      >
        <Row gap={2} wrap="wrap">
          <Text color="fg.secondary">Plugins ativos:</Text>
          {plugins.map((p) => (
            <Row key={p.manifest.id} gap={0}>
              <Badge variant={p.trustTier === 'official' ? 'success' : 'warning'}>
                {p.manifest.id}
              </Badge>
              {p.compatibility.state === 'DEPRECATED' ? (
                <Badge variant="danger">v1 DEPRECATED</Badge>
              ) : null}
            </Row>
          ))}
        </Row>

        <Text color="fg.secondary">Selecione um comando ou abra as configurações:</Text>
        <SelectList<RootSelection>
          items={[
            ...commands.map((entry) => ({
              id: entry.key,
              label: entry.key,
              badge: entry.plugin.manifest.name,
              badgeVariant:
                entry.plugin.trustTier === 'official'
                  ? ('info' as const)
                  : ('warning' as const),
              description: entry.command.summary,
              value: { kind: 'plugin_cmd', entry } as RootSelection,
            })),
            {
              id: 'core:config',
              label: 'config',
              badge: 'CLI Core',
              badgeVariant: 'brand',
              description:
                'Preferências da CLI (~/.generic-cli/config.yaml) e temas (~/.generic-cli/themes/)',
              value: { kind: 'core_config' },
            },
          ]}
          onSelect={(item) => setActiveSubscreen(item.value)}
        />
      </Panel>

      <KeyHintBar
        hints={[
          { keyLabel: '↑/↓', action: 'Navegar' },
          { keyLabel: 'Enter', action: 'Abrir' },
        ]}
      />
    </Stack>
  );
}
