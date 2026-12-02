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
  AddonErrorBoundary,
  ThemeProvider,
  TreeView,
  renderTuiToString,
  useAddonShortcuts,
} from '../index.js';

function BrokenAddonView(): React.ReactElement {
  throw new Error('Simulated React render crash inside addon');
}

function AddonViewWithCustomShortcuts(): React.ReactElement {
  useAddonShortcuts([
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
            children: [{ id: 'skills', label: '@generic-cli/addon-skills' }],
          },
        ]}
      />
      <KeyHintBar hints={[{ keyLabel: 'Space', action: 'Selecionar/Expandir' }]} />
    </Panel>
  );
}

describe('@generic-cli/components modular Design System & Keymap', () => {
  it('renders MultiSelectList, TreeView, FarewellBanner, and dynamic addon shortcuts in KeyHintBar', () => {
    const output = renderTuiToString(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['catppuccin']}>
        <KeymapProvider>
          <AddonViewWithCustomShortcuts />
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

  it('renders DataTable and isolates render crashes via AddonErrorBoundary', () => {
    let capturedAddonId = '';
    const output = renderTuiToString(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <DataTable
          columns={[{ key: 'name', header: 'Skill' }]}
          rows={[{ name: 'cve-guardian' }]}
        />
        <AddonErrorBoundary
          addonId="@broken/addon"
          onError={(id) => {
            capturedAddonId = id;
          }}
        >
          <BrokenAddonView />
        </AddonErrorBoundary>
      </ThemeProvider>,
    );

    assert.equal(capturedAddonId, '@broken/addon');
    assert.match(output, /cve-guardian/);
    assert.match(output, /Falha inesperada isolada no addon "@broken\/addon"/);
  });

  it('merges addon shortcuts from multiple owners without overwriting and restricts [q] to root', () => {
    function OwnerA(): React.ReactElement {
      useAddonShortcuts([{ key: 'a', action: 'Ação A', handler: () => {} }]);
      return <></>;
    }
    function OwnerB(): React.ReactElement {
      useAddonShortcuts([{ key: 'b', action: 'Ação B', handler: () => {} }]);
      return <></>;
    }

    const rootOut = renderTuiToString(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <KeymapProvider allowQuitShortcut>
          <OwnerA />
          <OwnerB />
          <KeyHintBar />
        </KeymapProvider>
      </ThemeProvider>,
    );
    assert.match(rootOut, /\[a\] Ação A/);
    assert.match(rootOut, /\[b\] Ação B/);
    assert.match(rootOut, /\[q\] Sair/);

    const subOut = renderTuiToString(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <KeymapProvider allowQuitShortcut={false}>
          <KeyHintBar />
        </KeymapProvider>
      </ThemeProvider>,
    );
    assert.doesNotMatch(subOut, /\[q\] Sair/);
  });

  it('gives built-in presets precedence over custom themes with the same name', () => {
    const customDark = {
      ...BUILT_IN_THEMES['dracula']!,
      name: 'dark',
    };
    const out = renderTuiToString(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']} customThemes={[customDark]}>
        <KeyHintBar />
      </ThemeProvider>,
    );
    assert.match(out, /Tema:\s*dark/);
  });
});
