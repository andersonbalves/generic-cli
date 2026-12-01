import React from 'react';
import { Panel } from '../layout/Panel.js';
import { Row } from '../layout/Row.js';
import { Stack } from '../layout/Stack.js';
import { INTENT_TO_TOKEN } from './Badge.js';
import { Text } from './Text.js';

export interface StatusAlertProps {
  readonly variant: 'info' | 'success' | 'warning' | 'danger';
  readonly title: string;
  readonly message: string;
  readonly hint?: string;
}

const ALERT_ICON: Readonly<Record<StatusAlertProps['variant'], string>> = {
  info: 'ℹ',
  success: '✔',
  warning: '⚠',
  danger: '✖',
};

export function StatusAlert({
  variant,
  title,
  message,
  hint,
}: StatusAlertProps): React.ReactElement {
  const token = INTENT_TO_TOKEN[variant];
  return (
    <Panel borderColor={token} paddingX={1}>
      <Stack gap={0}>
        <Row gap={1}>
          <Text color={token} bold>
            {ALERT_ICON[variant]} {title}
          </Text>
        </Row>
        <Text color="fg.primary">{message}</Text>
        {hint ? <Text color="fg.muted">Dica: {hint}</Text> : null}
      </Stack>
    </Panel>
  );
}
