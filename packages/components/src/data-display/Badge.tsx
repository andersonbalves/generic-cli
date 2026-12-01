import type { SemanticColorToken } from '@generic-cli/api';
import React from 'react';
import { Text } from './Text.js';

export type IntentVariant =
  | 'brand'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral';

export const INTENT_TO_TOKEN: Readonly<Record<IntentVariant, SemanticColorToken>> = {
  brand: 'accent.brand',
  info: 'accent.info',
  success: 'status.success',
  warning: 'status.warning',
  danger: 'status.danger',
  neutral: 'fg.muted',
};

export function Badge({
  variant = 'neutral',
  children,
}: {
  readonly variant?: IntentVariant;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Text color={INTENT_TO_TOKEN[variant]} bold>
      [{children}]
    </Text>
  );
}
