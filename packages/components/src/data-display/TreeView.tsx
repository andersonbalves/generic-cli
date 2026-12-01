import { useInput } from 'ink';
import React, { useMemo, useState } from 'react';
import { Row } from '../layout/Row.js';
import { Stack } from '../layout/Stack.js';
import { Badge, type IntentVariant } from './Badge.js';
import { Text } from './Text.js';

export interface TreeNode<TValue = unknown> {
  readonly id: string;
  readonly label: string;
  readonly badge?: string;
  readonly badgeVariant?: IntentVariant;
  readonly description?: string;
  readonly value?: TValue;
  readonly children?: ReadonlyArray<TreeNode<TValue>>;
}

interface FlattenedNode<TValue> {
  readonly node: TreeNode<TValue>;
  readonly depth: number;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
}

export interface TreeViewProps<TValue> {
  readonly nodes: ReadonlyArray<TreeNode<TValue>>;
  readonly defaultExpandedIds?: readonly string[];
  readonly onSelectNode?: (node: TreeNode<TValue>) => void;
  readonly isActive?: boolean;
}

/**
 * Hierarchical TreeView adhering to platform reserved key standards:
 * - `↑ / ↓`: Move cursor across visible tree nodes
 * - `Space`: Expand / collapse current node if it has children
 * - `Enter`: Trigger `onSelectNode` on current node
 */
export function TreeView<TValue>({
  nodes,
  defaultExpandedIds = [],
  onSelectNode,
  isActive = true,
}: TreeViewProps<TValue>): React.ReactElement {
  const [expandedSet, setExpandedSet] = useState<ReadonlySet<string>>(
    () => new Set(defaultExpandedIds),
  );
  const [cursorIndex, setCursorIndex] = useState(0);

  const flattened = useMemo<ReadonlyArray<FlattenedNode<TValue>>>(() => {
    const acc: Array<FlattenedNode<TValue>> = [];
    const walk = (list: ReadonlyArray<TreeNode<TValue>>, depth: number) => {
      for (const item of list) {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const expanded = hasChildren && expandedSet.has(item.id);
        acc.push({ node: item, depth, hasChildren, expanded });
        if (expanded && item.children) {
          walk(item.children, depth + 1);
        }
      }
    };
    walk(nodes, 0);
    return acc;
  }, [nodes, expandedSet]);

  useInput(
    (input, key) => {
      if (flattened.length === 0) return;

      if (key.upArrow) {
        setCursorIndex((prev) => (prev > 0 ? prev - 1 : flattened.length - 1));
      } else if (key.downArrow) {
        setCursorIndex((prev) => (prev < flattened.length - 1 ? prev + 1 : 0));
      } else if (input === ' ') {
        const current = flattened[cursorIndex];
        if (current?.hasChildren) {
          setExpandedSet((prev) => {
            const next = new Set(prev);
            if (next.has(current.node.id)) {
              next.delete(current.node.id);
            } else {
              next.add(current.node.id);
            }
            return next;
          });
        }
      } else if (key.return) {
        const current = flattened[cursorIndex];
        if (current) {
          onSelectNode?.(current.node);
        }
      }
    },
    { isActive },
  );

  return (
    <Stack gap={0}>
      {flattened.map((entry, idx) => {
        const focused = idx === cursorIndex;
        const indent = '  '.repeat(entry.depth);
        const branchGlyph = entry.hasChildren ? (entry.expanded ? '▾' : '▸') : '•';

        return (
          <Row key={entry.node.id} gap={1} align="flex-start">
            <Row gap={1} shrink={0}>
              <Text color={focused ? 'accent.brand' : 'fg.muted'} bold={focused}>
                {focused ? '❯' : ' '}
              </Text>
              <Text color={focused ? 'fg.primary' : 'fg.secondary'} bold={focused}>
                {indent}
                {branchGlyph} {entry.node.label}
              </Text>
              {entry.node.badge ? (
                <Badge variant={entry.node.badgeVariant ?? 'info'}>
                  {entry.node.badge}
                </Badge>
              ) : null}
            </Row>
            {entry.node.description ? (
              <Text color="fg.muted">— {entry.node.description}</Text>
            ) : null}
          </Row>
        );
      })}
    </Stack>
  );
}
