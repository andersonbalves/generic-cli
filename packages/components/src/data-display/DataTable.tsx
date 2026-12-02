import { computeColumnWidths } from '@generic-cli/api';
import React from 'react';
import { Row } from '../layout/Row.js';
import { Stack } from '../layout/Stack.js';
import { Text } from './Text.js';

export interface DataTableColumn {
  readonly key: string;
  readonly header: string;
}

export function DataTable({
  columns,
  rows,
}: {
  readonly columns: readonly DataTableColumn[];
  readonly rows: ReadonlyArray<Readonly<Record<string, string | number | boolean>>>;
}): React.ReactElement {
  const widths = computeColumnWidths({ columns, rows });

  return (
    <Stack gap={0}>
      <Row gap={1}>
        {columns.map((col, idx) => (
          <Text key={col.key} color="accent.brand" bold>
            {col.header.padEnd(widths[idx] ?? col.header.length)}
          </Text>
        ))}
      </Row>
      <Text color="border.subtle">
        {widths.map((w) => '─'.repeat(w)).join('─')}
      </Text>
      {rows.map((row, rIdx) => (
        <Row key={rIdx} gap={1}>
          {columns.map((col, cIdx) => (
            <Text key={col.key} color={cIdx === 0 ? 'fg.primary' : 'fg.secondary'}>
              {String(row[col.key] ?? '').padEnd(widths[cIdx] ?? 10)}
            </Text>
          ))}
        </Row>
      ))}
    </Stack>
  );
}
