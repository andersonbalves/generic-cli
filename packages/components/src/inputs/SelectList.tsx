import React, { useEffect, useId, useMemo, useState } from 'react';
import { Badge, type IntentVariant } from '../data-display/Badge.js';
import { Text } from '../data-display/Text.js';
import { useKeymap } from '../keymap/useKeymap.js';
import { Row } from '../layout/Row.js';
import { Stack } from '../layout/Stack.js';
import { useKeyboard } from '../runtime/ink-hooks.js';
import { clampIndex, computeViewportWindow } from './viewport-window.js';

export interface SelectItem<TValue> {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly badge?: string;
  readonly badgeVariant?: IntentVariant;
  readonly group?: string;
  readonly value: TValue;
}

export interface SelectListProps<TValue> {
  readonly items: ReadonlyArray<SelectItem<TValue>>;
  readonly onSelect: (item: SelectItem<TValue>) => void;
  readonly isActive?: boolean;
  /** Maximum visible rows in the sliding viewport window (default: 10). */
  readonly maxVisible?: number;
  /** Enables `/` type-ahead search across label, description, badge and group. */
  readonly searchable?: boolean;
  readonly searchPlaceholder?: string;
}

export function SelectList<TValue>({
  items,
  onSelect,
  isActive = true,
  maxVisible = 10,
  searchable = false,
  searchPlaceholder = 'Filtrar...',
}: SelectListProps<TValue>): React.ReactElement {
  const searchInputId = useId();
  const { claimTextInputFocus, pushBackHandler } = useKeymap();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.description?.toLowerCase().includes(q) ?? false) ||
        (item.badge?.toLowerCase().includes(q) ?? false) ||
        (item.group?.toLowerCase().includes(q) ?? false),
    );
  }, [items, query]);

  const safeIndex = clampIndex(selectedIndex, filteredItems.length);
  if (safeIndex !== selectedIndex) {
    setSelectedIndex(safeIndex);
  }

  useEffect(() => {
    if (!searchOpen) return;
    const releaseFocus = claimTextInputFocus(searchInputId);
    const releaseBack = pushBackHandler(() => {
      setQuery('');
      setSearchOpen(false);
    });
    return () => {
      releaseFocus();
      releaseBack();
    };
  }, [searchOpen, searchInputId, claimTextInputFocus, pushBackHandler]);

  useKeyboard(
    (input, key) => {
      if (searchable && !searchOpen && input === '/') {
        setSearchOpen(true);
        return;
      }

      if (key.upArrow) {
        setSelectedIndex((prev) =>
          filteredItems.length === 0
            ? 0
            : prev > 0
              ? prev - 1
              : filteredItems.length - 1,
        );
        return;
      }

      if (key.downArrow) {
        setSelectedIndex((prev) =>
          filteredItems.length === 0
            ? 0
            : prev < filteredItems.length - 1
              ? prev + 1
              : 0,
        );
        return;
      }

      if (key.return) {
        const chosen = filteredItems[safeIndex];
        if (chosen) {
          onSelect(chosen);
        }
        return;
      }

      if (searchOpen) {
        if (key.backspace || key.delete) {
          setQuery((prev) => prev.slice(0, -1));
          setSelectedIndex(0);
          return;
        }
        if (!key.ctrl && !key.meta && !key.escape && !key.tab && input) {
          setQuery((prev) => prev + input.replace(/[\r\n]+/g, ''));
          setSelectedIndex(0);
        }
      }
    },
    { isActive },
  );

  const window = computeViewportWindow(filteredItems.length, safeIndex, maxVisible);
  const visibleItems = filteredItems.slice(window.start, window.end);

  let lastGroup: string | undefined;

  return (
    <Stack gap={0}>
      {searchable && (searchOpen || query.length > 0) ? (
        <Row gap={1}>
          <Text color="accent.info" bold>
            /
          </Text>
          {query.length > 0 ? (
            <Text color="fg.primary">
              {query}
              {searchOpen ? '█' : ''}
            </Text>
          ) : (
            <Text color="fg.muted">
              {searchPlaceholder}
              {searchOpen ? '█' : ''}
            </Text>
          )}
          <Text color="fg.muted">
            ({filteredItems.length}/{items.length})
          </Text>
        </Row>
      ) : null}

      {filteredItems.length === 0 ? (
        <Text color="fg.muted">Nenhum item encontrado.</Text>
      ) : (
        <>
          {window.above > 0 ? (
            <Text color="fg.muted">  ↑ {window.above} mais acima</Text>
          ) : null}

          {visibleItems.map((item, relIdx) => {
            const idx = window.start + relIdx;
            const selected = idx === safeIndex;
            const showGroupHeader = item.group && item.group !== lastGroup;
            if (item.group) lastGroup = item.group;

            return (
              <Stack key={item.id} gap={0}>
                {showGroupHeader ? (
                  <Text color="accent.info" bold>
                    ▸ {item.group}
                  </Text>
                ) : null}
                <Row gap={1} align="flex-start">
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
              </Stack>
            );
          })}

          {window.below > 0 ? (
            <Text color="fg.muted">  ↓ {window.below} mais abaixo</Text>
          ) : null}
        </>
      )}
    </Stack>
  );
}
