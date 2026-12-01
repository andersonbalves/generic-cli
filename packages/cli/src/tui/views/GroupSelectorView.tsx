import {
  KeyHintBar,
  Panel,
  SelectList,
  Stack,
  Text,
  useKeymap,
} from '@generic-cli/components';
import type { CoreRuntime, ResolvedCommandEntry } from '@generic-cli/core';
import React, { useEffect, useState } from 'react';
import { CommandHostContainer } from './CommandHostContainer.js';

export function GroupSelectorView({
  runtime,
  groupPrefix,
  candidates,
  onDone,
}: {
  readonly runtime: CoreRuntime;
  readonly groupPrefix: readonly string[];
  readonly candidates: readonly ResolvedCommandEntry[];
  readonly onDone: (code: number) => void;
}): React.ReactElement {
  const { pushBackHandler } = useKeymap();
  const [chosenEntry, setChosenEntry] = useState<ResolvedCommandEntry | null>(null);

  // Level-2 `Esc` returns from the child command screen back to this group selector
  useEffect(() => {
    if (!chosenEntry) return;
    return pushBackHandler(() => {
      setChosenEntry(null);
    });
  }, [chosenEntry, pushBackHandler]);

  if (chosenEntry) {
    return (
      <CommandHostContainer
        runtime={runtime}
        entry={chosenEntry}
        rawInput={{ args: {}, options: {} }}
        onComplete={onDone}
      />
    );
  }

  const groupName = groupPrefix.join(' ');

  return (
    <Stack gap={1} paddingY={1}>
      <Panel
        title={`Subcomandos disponíveis para "${groupName}"`}
        subtitle="Árvore mesclada de múltiplos plugins"
        borderColor="border.focus"
      >
        <Text color="fg.secondary">
          Escolha qual recurso você deseja operar com "{groupName}":
        </Text>
        <SelectList
          items={candidates.map((entry) => {
            const subPath = entry.command.path.slice(groupPrefix.length).join(' ');
            return {
              id: entry.key,
              label: `${groupName} ${subPath}`,
              badge: entry.plugin.manifest.id,
              badgeVariant: entry.plugin.trustTier === 'official' ? 'brand' : 'warning',
              description: entry.command.summary,
              value: entry,
            };
          })}
          onSelect={(item) => setChosenEntry(item.value)}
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
