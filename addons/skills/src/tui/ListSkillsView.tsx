import type { TablePresentation, TuiViewProps } from '@generic-cli/api';
import {
  DataTable,
  KeyHintBar,
  Panel,
  Stack,
  type TreeNode,
  TreeView,
  useAddonShortcuts,
} from '@generic-cli/components';
import React, { useEffect, useMemo, useState } from 'react';
import { execute as listSkillsHeadless } from '../commands/list-skills.js';
import { SKILL_CATALOG } from '../domain/skill-catalog.js';

export function View({ ctx, rawInput }: TuiViewProps): React.ReactElement {
  const [viewMode, setViewMode] = useState<'tree' | 'table'>('tree');
  const [table, setTable] = useState<TablePresentation | undefined>(undefined);

  useEffect(() => {
    const res = listSkillsHeadless(ctx, rawInput);
    if (res.isOk()) {
      setTable(res.value.table);
    }
  }, [ctx, rawInput]);

  const shortcuts = useMemo(
    () => [
      {
        key: 'v' as const,
        action: viewMode === 'tree' ? 'Ver Tabela' : 'Ver Árvore',
        handler: () => setViewMode((m) => (m === 'tree' ? 'table' : 'tree')),
      },
    ],
    [viewMode],
  );

  useAddonShortcuts(shortcuts);

  const treeNodes = useMemo<readonly TreeNode[]>(() => {
    const categories = Array.from(new Set(SKILL_CATALOG.map((s) => s.category)));
    return categories.map((cat) => ({
      id: `cat:${cat}`,
      label: cat,
      badge: `${SKILL_CATALOG.filter((s) => s.category === cat).length} skills`,
      badgeVariant: 'brand',
      children: SKILL_CATALOG.filter((s) => s.category === cat).map((skill) => ({
        id: skill.name,
        label: `${skill.name} (v${skill.version})`,
        badge: skill.defaultScope,
        badgeVariant: skill.installedByDefault ? 'success' : 'neutral',
        description: skill.summary,
      })),
    }));
  }, []);

  return (
    <Stack gap={1} paddingY={1}>
      <Panel
        title="Explorador de Skills por Categoria"
        subtitle={ctx.addonId}
        borderColor="border.focus"
      >
        {viewMode === 'tree' ? (
          <TreeView
            nodes={treeNodes}
            defaultExpandedIds={['cat:Produtividade', 'cat:Qualidade']}
          />
        ) : table ? (
          <DataTable columns={table.columns} rows={table.rows} />
        ) : null}
      </Panel>
      <KeyHintBar
        hints={
          viewMode === 'tree'
            ? [
                { keyLabel: '↑/↓', action: 'Navegar' },
                { keyLabel: 'Space', action: 'Expandir/Recolher' },
              ]
            : [{ keyLabel: '↑/↓', action: 'Visualizar' }]
        }
      />
    </Stack>
  );
}
