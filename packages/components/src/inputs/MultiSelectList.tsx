import React, { useEffect, useId, useMemo, useState } from 'react';
import { Badge } from '../data-display/Badge.js';
import { Text } from '../data-display/Text.js';
import { useKeymap } from '../keymap/useKeymap.js';
import { Row } from '../layout/Row.js';
import { Stack } from '../layout/Stack.js';
import { useKeyboard } from '../runtime/ink-hooks.js';
import type { SelectItem } from './SelectList.js';
import { clampIndex, computeViewportWindow } from './viewport-window.js';

export interface MultiSelectListProps<TValue> {
  readonly items: ReadonlyArray<SelectItem<TValue>>;
  readonly defaultSelectedIds?: readonly string[];
  readonly onSubmit: (selectedItems: ReadonlyArray<SelectItem<TValue>>) => void;
  readonly isActive?: boolean;
  /** Maximum visible rows in the sliding viewport window (default: 10). */
  readonly maxVisible?: number;
  /** Enables `/` type-ahead search while preserving checked items across filter changes. */
  readonly searchable?: boolean;
}

/**
 * Multi-item selector adhering to platform reserved key standards:
 * - `↑ / ↓`: Move cursor within sliding viewport window
 * - `Space`: Toggle selection on focused item
 * - `/`: Optional type-ahead filter (`Esc` clears)
 * - `Enter`: Confirm selected items (falls back to focused item if none toggled)
 */
export function MultiSelectList<TValue>({
  items,
  defaultSelectedIds = [],
  onSubmit,
  isActive = true,
  maxVisible = 10,
  searchable = false,
}: MultiSelectListProps<TValue>): React.ReactElement {
  const searchInputId = useId();
  const { claimTextInputFocus, pushBackHandler } = useKeymap();
  const [cursorIndex, setCursorIndex] = useState(0);
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(
    () => new Set(defaultSelectedIds),
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.description?.toLowerCase().includes(q) ?? false) ||
        (item.badge?.toLowerCase().includes(q) ?? false),
    );
  }, [items, query]);

  const safeIndex = clampIndex(cursorIndex, filteredItems.length);
  if (safeIndex !== cursorIndex) {
    setCursorIndex(safeIndex);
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
        setCursorIndex((prev) =>
          filteredItems.length === 0
            ? 0
            : prev > 0
              ? prev - 1
              : filteredItems.length - 1,
        );
        return;
      }

      if (key.downArrow) {
        setCursorIndex((prev) =>
          filteredItems.length === 0
            ? 0
            : prev < filteredItems.length - 1
              ? prev + 1
              : 0,
        );
        return;
      }

      if (!searchOpen && input === ' ') {
        const focused = filteredItems[safeIndex];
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
        return;
      }

      if (key.return) {
        const chosen = items.filter((item) => checkedIds.has(item.id));
        if (chosen.length > 0) {
          onSubmit(chosen);
        } else {
          const current = filteredItems[safeIndex];
          if (current) onSubmit([current]);
        }
        return;
      }

      if (searchOpen) {
        if (key.backspace || key.delete) {
          setQuery((prev) => prev.slice(0, -1));
          setCursorIndex(0);
          return;
        }
        if (!key.ctrl && !key.meta && !key.escape && !key.tab && input) {
          setQuery((prev) => prev + input.replace(/[\r\n]+/g, ''));
          setCursorIndex(0);
        }
      }
    },
    { isActive },
  );

  if (items.length === 0) {
    return <Text color="fg.muted">Nenhum item disponível.</Text>;
  }

  const window = computeViewportWindow(filteredItems.length, safeIndex, maxVisible);
  const visibleItems = filteredItems.slice(window.start, window.end);

  return (
    <Stack gap={0}>
      {searchable && (searchOpen || query.length > 0) ? (
        <Row gap={1}>
          <Text color="accent.info" bold>
            /
          </Text>
          <Text color={query ? 'fg.primary' : 'fg.muted'}>
            {query || 'Filtrar...'}
            {searchOpen ? '█' : ''}
          </Text>
          <Text color="fg.muted">
            ({filteredItems.length}/{items.length})
          </Text>
        </Row>
      ) : null}

      {filteredItems.length === 0 ? (
        <Text color="fg.muted">Nenhum item corresponde ao filtro.</Text>
      ) : (
        <>
          {window.above > 0 ? (
            <Text color="fg.muted">  ↑ {window.above} mais acima</Text>
          ) : null}

          {visibleItems.map((item, relIdx) => {
            const idx = window.start + relIdx;
            const focused = idx === safeIndex;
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

          {window.below > 0 ? (
            <Text color="fg.muted">  ↓ {window.below} mais abaixo</Text>
          ) : null}
        </>
      )}
    </Stack>
  );
}
