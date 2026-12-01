import { useInput } from 'ink';
import React, { useState } from 'react';
import { Badge } from '../data-display/Badge.js';
import { Text } from '../data-display/Text.js';
import { Row } from '../layout/Row.js';
import { Stack } from '../layout/Stack.js';
import type { SelectItem } from './SelectList.js';

export interface MultiSelectListProps<TValue> {
  readonly items: ReadonlyArray<SelectItem<TValue>>;
  readonly defaultSelectedIds?: readonly string[];
  readonly onSubmit: (selectedItems: ReadonlyArray<SelectItem<TValue>>) => void;
  readonly isActive?: boolean;
}

/**
 * Multi-item selector adhering to platform reserved key standards:
 * - `↑ / ↓`: Move cursor
 * - `Space`: Toggle selection on focused item
 * - `Enter`: Confirm selected items (falls back to focused item if none toggled)
 */
export function MultiSelectList<TValue>({
  items,
  defaultSelectedIds = [],
  onSubmit,
  isActive = true,
}: MultiSelectListProps<TValue>): React.ReactElement {
  const [cursorIndex, setCursorIndex] = useState(0);
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(
    () => new Set(defaultSelectedIds),
  );

  useInput(
    (input, key) => {
      if (items.length === 0) return;

      if (key.upArrow) {
        setCursorIndex((prev) => (prev > 0 ? prev - 1 : items.length - 1));
      } else if (key.downArrow) {
        setCursorIndex((prev) => (prev < items.length - 1 ? prev + 1 : 0));
      } else if (input === ' ') {
        const focused = items[cursorIndex];
        if (focused) {
          setCheckedIds((prev) => {
            const next = new Set(prev);
            if (next.has(focused.id)) {
              next.delete(focused.id);
            } else {
              next.add(focused.id);
            }
            return next;
          });
        }
      } else if (key.return) {
        const chosen = items.filter((item) => checkedIds.has(item.id));
        if (chosen.length > 0) {
          onSubmit(chosen);
        } else {
          const current = items[cursorIndex];
          if (current) onSubmit([current]);
        }
      }
    },
    { isActive },
  );

  if (items.length === 0) {
    return <Text color="fg.muted">Nenhum item disponível.</Text>;
  }

  return (
    <Stack gap={0}>
      {items.map((item, idx) => {
        const focused = idx === cursorIndex;
        const checked = checkedIds.has(item.id);
        return (
          <Row key={item.id} gap={1} align="flex-start">
            <Row gap={1} shrink={0}>
              <Text color={focused ? 'accent.brand' : 'fg.muted'} bold={focused}>
                {focused ? '❯' : ' '}
              </Text>
              <Text color={checked ? 'status.success' : 'fg.muted'} bold={checked}>
                {checked ? '◉' : '◯'}
              </Text>
              <Text color={focused ? 'fg.primary' : 'fg.secondary'} bold={focused}>
                {item.label}
              </Text>
              {item.badge ? (
                <Badge variant={item.badgeVariant ?? 'info'}>{item.badge}</Badge>
              ) : null}
            </Row>
            {item.description ? (
              <Text color="fg.muted">— {item.description}</Text>
            ) : null}
          </Row>
        );
      })}
    </Stack>
  );
}
