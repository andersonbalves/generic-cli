import type { SemanticColorToken } from '@generic-cli/api';
import { Box as InkBox } from 'ink';
import React from 'react';
import { Text } from '../data-display/Text.js';
import { useTheme } from '../theme/useTheme.js';
import { Row } from './Row.js';

export interface PanelProps {
  readonly title?: string;
  readonly subtitle?: string;
  readonly borderColor?: SemanticColorToken;
  readonly paddingX?: number;
  readonly paddingY?: number;
  readonly gap?: number;
  readonly width?: number | string;
  readonly children: React.ReactNode;
}

export function Panel({
  title,
  subtitle,
  borderColor = 'border.subtle',
  paddingX = 1,
  paddingY = 0,
  gap = 1,
  width,
  children,
}: PanelProps): React.ReactElement {
  const { resolveColor } = useTheme();
  return (
    <InkBox
      flexDirection="column"
      borderStyle="round"
      borderColor={resolveColor(borderColor)}
      paddingX={paddingX}
      paddingY={paddingY}
      gap={gap}
      width={width}
    >
      {title ? (
        <Row justify="space-between">
          <Row gap={1}>
            <Text color="accent.brand" bold>
              {title}
            </Text>
            {subtitle ? <Text color="fg.muted">({subtitle})</Text> : null}
          </Row>
        </Row>
      ) : null}
      {children}
    </InkBox>
  );
}
