import { useInput } from 'ink';
import React, { useState } from 'react';
import { Badge, type IntentVariant } from '../data-display/Badge.js';
import { Text } from '../data-display/Text.js';
import { Row } from '../layout/Row.js';
import { Stack } from '../layout/Stack.js';

export interface SelectItem<TValue> {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly badge?: string;
  readonly badgeVariant?: IntentVariant;
  readonly value: TValue;
}

export interface SelectListProps<TValue> {
  readonly items: ReadonlyArray<SelectItem<TValue>>;
  readonly onSelect: (item: SelectItem<TValue>) => void;
  readonly isActive?: boolean;
}

export function SelectList<TValue>({
  items,
  onSelect,
  isActive = true,
}: SelectListProps<TValue>): React.ReactElement {
  const [selectedIndex, setSelectedIndex] = useState(0);

  useInput(
    (_input, key) => {
      if (key.upArrow) {
        setSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : Math.max(items.length - 1, 0),
        );
      } else if (key.downArrow) {
        setSelectedIndex((prev) => (prev < items.length - 1 ? prev + 1 : 0));
      } else if (key.return) {
        const chosen = items[selectedIndex];
        if (chosen) {
          onSelect(chosen);
        }
      }
    },
    { isActive },
  );

  if (items.length === 0) {
    return <Text color="fg.muted">Nenhum item encontrado.</Text>;
  }

  return (
    <Stack gap={0}>
      {items.map((item, idx) => {
        const selected = idx === selectedIndex;
        return (
          <Row key={item.id} gap={1} align="flex-start">
            <Row gap={1} shrink={0}>
              <Text color={selected ? 'accent.brand' : 'fg.muted'} bold={selected}>
                {selected ? '❯' : ' '}
              </Text>
              <Text color={selected ? 'fg.primary' : 'fg.secondary'} bold={selected}>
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
