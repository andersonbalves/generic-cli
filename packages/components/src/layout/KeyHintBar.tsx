import { Spacer as InkSpacer } from 'ink';
import React from 'react';
import { Text } from '../data-display/Text.js';
import { useKeymap } from '../keymap/useKeymap.js';
import { useTheme } from '../theme/useTheme.js';
import { Row } from './Row.js';

export interface KeyHint {
  readonly keyLabel: string;
  readonly action: string;
}

export interface KeyHintBarProps {
  readonly hints?: readonly KeyHint[];
  readonly showThemeIndicator?: boolean;
}

/**
 * Global footer displaying platform keybindings + dynamically registered addon shortcuts,
 * adapting the `[Esc]` hint automatically between canceling an active action, going back, or exiting.
 */
export function KeyHintBar({
  hints = [],
  showThemeIndicator = true,
}: KeyHintBarProps): React.ReactElement {
  const { theme } = useTheme();
  const {
    getEffectiveShortcuts,
    activeActionLabel,
    canNavigateBack,
    canQuitWithQ,
  } = useKeymap();
  const activeAddonShortcuts = getEffectiveShortcuts();

  const escAction = activeActionLabel
    ? `Cancelar (${activeActionLabel})`
    : canNavigateBack
      ? 'Voltar'
      : 'Sair';

  const mergedHints: KeyHint[] = [
    ...hints,
    ...activeAddonShortcuts.map((s) => ({
      keyLabel: s.key,
      action: s.action,
    })),
    { keyLabel: 't', action: 'Tema' },
    ...(canQuitWithQ ? [{ keyLabel: 'q', action: 'Sair' }] : []),
    { keyLabel: 'Esc', action: escAction },
  ];

  return (
    <Row justify="space-between" width="100%">
      <Row gap={2} wrap="wrap">
        {mergedHints.map((hint) => (
          <Row key={`${hint.keyLabel}-${hint.action}`} gap={1} shrink={0}>
            <Text
              color={
                hint.keyLabel === 'Esc' && activeActionLabel
                  ? 'status.warning'
                  : 'accent.info'
              }
              bold
            >
              [{hint.keyLabel}]
            </Text>
            <Text color="fg.muted">{hint.action}</Text>
          </Row>
        ))}
      </Row>
      {showThemeIndicator ? (
        <Row gap={1} shrink={0}>
          <InkSpacer />
          <Text color="fg.muted">Tema:</Text>
          <Text color="accent.brand" bold>
            {theme.name}
          </Text>
        </Row>
      ) : null}
    </Row>
  );
}
