import type { SemanticColorToken } from '@generic-cli/api';
import { Text as InkText } from 'ink';
import React from 'react';
import { useTheme } from '../theme/useTheme.js';

export interface TextProps {
  readonly color?: SemanticColorToken;
  readonly bg?: SemanticColorToken;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly dim?: boolean;
  readonly children: React.ReactNode;
}

export function Text({
  color = 'fg.primary',
  bg,
  bold,
  italic,
  underline,
  dim,
  children,
}: TextProps): React.ReactElement {
  const { resolveColor } = useTheme();
  return (
    <InkText
      color={resolveColor(color)}
      backgroundColor={resolveColor(bg)}
      bold={bold}
      italic={italic}
      underline={underline}
      dimColor={dim}
    >
      {children}
    </InkText>
  );
}
