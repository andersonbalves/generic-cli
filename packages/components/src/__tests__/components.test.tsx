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
  SelectList,
  TextInput,
  ThemeProvider,
  TreeView,
  clampIndex,
  computeViewportWindow,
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

  it('windows long SelectList views, shows group headers, and masks secret TextInput values', () => {
    const win = computeViewportWindow(20, 0, 5);
    assert.deepEqual(win, { start: 0, end: 5, above: 0, below: 15 });
    assert.equal(clampIndex(99, 3), 2);
    assert.equal(clampIndex(-2, 3), 0);

    const manyItems = Array.from({ length: 12 }, (_, idx) => ({
      id: `item-${idx}`,
      label: `Comando ${idx}`,
      group: idx < 6 ? 'Grupo A' : 'Grupo B',
      value: idx,
    }));

    const listOut = renderTuiToString(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <KeymapProvider>
          <SelectList items={manyItems} maxVisible={5} searchable onSelect={() => {}} />
        </KeymapProvider>
      </ThemeProvider>,
    );
    assert.match(listOut, /▸ Grupo A/);
    assert.match(listOut, /↓ 7 mais abaixo/);

    const secretOut = renderTuiToString(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <KeymapProvider>
          <TextInput label="API Key" value="super-secret" secret onChange={() => {}} />
        </KeymapProvider>
      </ThemeProvider>,
    );
    assert.match(secretOut, /••••••••••••/);
    assert.doesNotMatch(secretOut, /super-secret/);
  });
});
