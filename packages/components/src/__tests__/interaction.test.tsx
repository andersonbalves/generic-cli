import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { render } from 'ink-testing-library';
import React, { useEffect, useState } from 'react';
import { Text } from '../data-display/Text.js';
import { TreeView } from '../data-display/TreeView.js';
import { TextInput } from '../inputs/TextInput.js';
import { KeyHintBar } from '../layout/KeyHintBar.js';
import { KeymapProvider } from '../keymap/KeymapProvider.js';
import { useCancelableAction } from '../keymap/useCancelableAction.js';
import { useKeymap } from '../keymap/useKeymap.js';
import { useAddonShortcuts } from '../keymap/useAddonShortcuts.js';
import { ThemeProvider } from '../theme/ThemeProvider.js';
import { BUILT_IN_THEMES } from '../theme/built-in-palettes.js';

type InkTestInstance = ReturnType<typeof render>;

function frameText(instance: InkTestInstance): string {
  return instance.lastFrame() ?? '';
}

/** Active wait: polls `condition` until true or timeout (default 2s). Avoids flaky fixed delays. */
async function waitFor(
  condition: () => boolean,
  timeoutMs = 2000,
  message = 'condition not met in time',
): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(message);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function pressKey(instance: InkTestInstance, data: string): void {
  instance.stdin.write(data);
}

describe('@generic-cli/components TUI interaction (ink-testing-library)', () => {
  it('cancels a running async action with first Esc and pops the back stack with the second (two-level Esc)', async () => {
    const events: string[] = [];

    function Screen(): React.ReactElement {
      const { pushBackHandler } = useKeymap();
      const { runCancelable } = useCancelableAction();
      const [, setRevision] = useState(0);

      // Level 2 back handler: pops on second Esc
      useEffect(
        () =>
          pushBackHandler(() => {
            events.push('back');
            setRevision((r) => r + 1);
          }),
        [pushBackHandler],
      );

      useEffect(() => {
        void runCancelable('install', async (signal: AbortSignal) => {
          events.push('started');
          await new Promise((resolve, reject) => {
            const timer = setTimeout(resolve, 5000);
            signal.addEventListener('abort', () => {
              clearTimeout(timer);
              reject(new Error('aborted'));
            });
          }).catch(() => events.push('aborted'));
        });
      }, [runCancelable]);

      return <Text>Screen</Text>;
    }

    const instance = render(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <KeymapProvider>
          <Screen />
        </KeymapProvider>
      </ThemeProvider>,
    );

    await waitFor(() => events.includes('started'), 2000, 'async action did not start');

    // First Esc cancels the running action (level 1)
    pressKey(instance, '\x1b');
    await waitFor(
      () => events.includes('aborted'),
      2000,
      'first Esc must abort the running action',
    );
    assert.equal(events.includes('back'), false, 'first Esc must NOT pop the back stack');

    // Second Esc pops the back handler (level 2)
    pressKey(instance, '\x1b');
    await waitFor(() => events.includes('back'), 2000, 'second Esc must pop the back stack');

    instance.unmount();
  });

  it('runs owner-registered addon shortcuts without cross-owner overwrites', async () => {
    const events: string[] = [];

    function OwnerA(): React.ReactElement {
      useAddonShortcuts([
        { key: 'v', action: 'Alternar', handler: () => events.push('v-pressed') },
      ]);
      return <Text>A</Text>;
    }
    function OwnerB(): React.ReactElement {
      useAddonShortcuts([
        { key: 'r', action: 'Recarregar', handler: () => events.push('r-pressed') },
      ]);
      return <Text>B</Text>;
    }

    const instance = render(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <KeymapProvider>
          <OwnerA />
          <OwnerB />
          <KeyHintBar />
        </KeymapProvider>
      </ThemeProvider>,
    );
    await waitFor(() => frameText(instance).includes('[v] Alternar'));
    await waitFor(() => frameText(instance).includes('[r] Recarregar'));

    pressKey(instance, 'v');
    pressKey(instance, 'r');
    await waitFor(() => events.includes('v-pressed'), 2000, 'shortcut of owner A did not fire');
    await waitFor(
      () => events.includes('r-pressed'),
      2000,
      'shortcut of owner B did not fire (overwritten?)',
    );

    instance.unmount();
  });

  it('types into TextInput, masks secret values and blocks submit via inline validation', async () => {
    let submitted = '';

    function Field(): React.ReactElement {
      const [value, setValue] = useState('');
      return (
        <>
          <TextInput
            label="API Key"
            value={value}
            secret
            validate={(v) => (v.length < 4 ? 'Mínimo de 4 caracteres' : null)}
            onChange={setValue}
            onSubmit={(v) => {
              submitted = v;
            }}
          />
          <KeyHintBar showThemeIndicator={false} />
        </>
      );
    }

    const instance = render(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <KeymapProvider>
          <Field />
        </KeymapProvider>
      </ThemeProvider>,
    );

    await waitFor(() => frameText(instance).includes('API Key'), 2000, 'input did not render');

    pressKey(instance, 'abc'); // too short -> submit blocked by validation
    await waitFor(
      () => frameText(instance).includes('•••'),
      2000,
      'secret input must render masked bullets',
    );
    pressKey(instance, '\r');
    await waitFor(
      () => frameText(instance).includes('Mínimo de 4 caracteres'),
      2000,
      'validation message must show',
    );
    assert.equal(submitted, '', 'validation must block short submit');
    assert.ok(
      !frameText(instance).includes('[q] Sair'),
      'q hint hidden while a text input is focused',
    );

    pressKey(instance, 'defg');
    await waitFor(
      () => frameText(instance).includes('•••••••'),
      2000,
      'typed characters must accumulate (masked)',
    );
    pressKey(instance, '\r');
    await waitFor(
      () => submitted === 'abcdefg',
      2000,
      'validated submit must receive the full typed value',
    );
    assert.ok(!frameText(instance).includes('abcdefg'), 'masked value never printed raw');

    instance.unmount();
  });

  it('expands and collapses TreeView nodes with Space and navigates with arrows', async () => {
    const instance = render(
      <ThemeProvider initialTheme={BUILT_IN_THEMES['dark']}>
        <KeymapProvider>
          <TreeView
            nodes={[
              {
                id: 'root',
                label: 'Raiz',
                children: [
                  { id: 'a', label: 'Filho A' },
                  { id: 'b', label: 'Filho B' },
                ],
              },
            ]}
          />
        </KeymapProvider>
      </ThemeProvider>,
    );
    await waitFor(() => frameText(instance).includes('▸'), 2000, 'tree collapsed by default');

    pressKey(instance, ' ');
    await waitFor(() => frameText(instance).includes('▾'), 2000, 'Space must expand the node');
    assert.ok(frameText(instance).includes('Filho A'), 'children visible after expand');

    pressKey(instance, ' ');
    await waitFor(
      () => !frameText(instance).includes('Filho A'),
      2000,
      'Space must collapse again',
    );

    // Arrow navigation moves the cursor indicator
    pressKey(instance, '\x1b[B');
    await waitFor(() => frameText(instance).includes('❯'), 2000, 'cursor must render');

    instance.unmount();
  });
});
