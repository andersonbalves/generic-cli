import React from 'react';
import { Text } from '../data-display/Text.js';

export function Divider({ width = 56 }: { readonly width?: number }): React.ReactElement {
  return <Text color="border.subtle">{'─'.repeat(width)}</Text>;
}
