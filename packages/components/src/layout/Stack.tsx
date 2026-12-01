import type { SemanticColorToken } from '@generic-cli/api';
import { Box as InkBox } from 'ink';
import React from 'react';
import { useTheme } from '../theme/useTheme.js';

export interface StackProps {
  readonly gap?: number;
  readonly padding?: number;
  readonly paddingX?: number;
  readonly paddingY?: number;
  readonly bg?: SemanticColorToken;
  readonly width?: number | string;
  readonly children: React.ReactNode;
}

export function Stack({
  gap = 0,
  padding,
  paddingX,
  paddingY,
  bg,
  width,
  children,
}: StackProps): React.ReactElement {
  const { resolveColor } = useTheme();
  return (
    <InkBox
      flexDirection="column"
      gap={gap}
      padding={padding}
      paddingX={paddingX}
      paddingY={paddingY}
      width={width}
      backgroundColor={resolveColor(bg)}
    >
      {children}
    </InkBox>
  );
}
