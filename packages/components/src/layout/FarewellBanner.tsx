import React from 'react';
import { Text } from '../data-display/Text.js';
import { Panel } from './Panel.js';
import { Row } from './Row.js';

export interface FarewellBannerProps {
  readonly cliName?: string;
  readonly message?: string;
}

/**
 * Farewell splash rendered exclusively upon clean CLI completion (`exitCode === 0`).
 */
export function FarewellBanner({
  cliName = 'Generic CLI',
  message = 'Sessão encerrada com sucesso. Até logo!',
}: FarewellBannerProps): React.ReactElement {
  return (
    <Panel borderColor="accent.brand" paddingX={2} paddingY={0}>
      <Row gap={1}>
        <Text color="accent.brand" bold>
          ✦ {cliName}
        </Text>
        <Text color="fg.muted">•</Text>
        <Text color="fg.secondary">{message}</Text>
      </Row>
    </Panel>
  );
}
