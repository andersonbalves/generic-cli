import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import {
  BUILT_IN_THEMES,
  DataTable,
  FarewellBanner,
  KeyHintBar,
  KeymapProvider,
  MultiSelectList,
  Panel,
  PluginErrorBoundary,
  ThemeProvider,
  TreeView,
  renderTuiToString,
  usePluginShortcuts,
} from '../index.js';

function BrokenPluginView(): React.ReactElement {
  throw new Error('Simulated React render crash inside plugin');
}

function PluginViewWithCustomShortcuts(): React.ReactElement {
  usePluginShortcuts([
    { key: 's', action: 'Mudar Escopo', handler: () => {} },
    { key: 'r', action: 'Recarregar', handler: () => {} },
  ]);
  return (
    <Panel title="Explorar Skills">
      <MultiSelectList
        items={[
          { id: 'git-commit', label: 'git-commit', value: 'git-commit' },
          { id: 'pr-review', label: 'pr-review', value: 'pr-review' },
        ]}
        defaultSelectedIds={['git-commit']}
        onSubmit={() => {}}
      />
      <TreeView
        defaultExpandedIds={['official']}
        nodes={[
          {
            id: 'official',
            label: 'Marketplace Oficial',
            children: [{ id: 'skills', label: '@generic-cli/plugin-skills' }],
          },
        ]}
      />
      <KeyHintBar hints={[{ keyLabel: 'Space', action: 'Selecionar/Expandir' }]} />
    </Panel>
  );
}

describe('@generic-cli/components modular Design System & Keymap', () => {
  it('renders MultiSelectList, TreeView, FarewellBanner, and dynamic plugin shortcuts in KeyHintBar', () => {
    const output = renderTuiToString(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['catppuccin']}>
        <KeymapProvider>
          <PluginViewWithCustomShortcuts />
          <FarewellBanner cliName="Generic CLI" />
        </KeymapProvider>
      </ThemeProvider>,
    );

    assert.match(output, /◉ git-commit/);
    assert.match(output, /◯ pr-review/);
    assert.match(output, /▾ Marketplace Oficial/);
    assert.match(output, /\[s\] Mudar Escopo/);
    assert.match(output, /\[r\] Recarregar/);
    assert.match(output, /Sessão encerrada com sucesso/);
  });

  it('renders DataTable and isolates render crashes via PluginErrorBoundary', () => {
    let capturedPluginId = '';
    const output = renderTuiToString(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <DataTable
          columns={[{ key: 'name', header: 'Skill' }]}
          rows={[{ name: 'cve-guardian' }]}
        />
        <PluginErrorBoundary
          pluginId="@broken/plugin"
          onError={(id) => {
            capturedPluginId = id;
          }}
        >
          <BrokenPluginView />
        </PluginErrorBoundary>
      </ThemeProvider>,
    );

    assert.equal(capturedPluginId, '@broken/plugin');
    assert.match(output, /cve-guardian/);
    assert.match(output, /Falha inesperada isolada no plugin "@broken\/plugin"/);
  });
});
