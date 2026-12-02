import type { AddonShortcutBinding } from '@generic-cli/api';
import { useApp, useInput } from 'ink';
import React, {
  createContext,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTheme } from '../theme/useTheme.js';

export interface ActiveCancelableEntry {
  readonly id: string;
  readonly label: string;
  readonly abort: () => void;
}

export interface KeymapContextValue {
  readonly activeAddonShortcuts: readonly AddonShortcutBinding[];
  readonly getEffectiveShortcuts: () => readonly AddonShortcutBinding[];
  readonly bindShortcutsRenderPass: (
    ownerId: string,
    shortcuts: readonly AddonShortcutBinding[],
  ) => void;
  readonly setAddonShortcuts: (
    ownerId: string,
    shortcuts: readonly AddonShortcutBinding[],
  ) => void;
  readonly unregisterAddonShortcuts: (ownerId: string) => void;
  readonly activeActionLabel: string | null;
  readonly canNavigateBack: boolean;
  readonly canQuitWithQ: boolean;
  readonly isTextInputFocused: boolean;
  /** ID of the single currently focused text input (prevents two inputs receiving the same keystroke). */
  readonly focusedInputId: string | null;
  readonly registerCancelableAction: (entry: ActiveCancelableEntry) => () => void;
  readonly pushBackHandler: (handler: () => void) => () => void;
  readonly claimTextInputFocus: (inputId: string) => () => void;
  readonly setTextInputFocused: (focused: boolean) => void;
  readonly requestExit: (code?: number) => void;
}

export const DEFAULT_KEYMAP_CONTEXT: KeymapContextValue = {
  activeAddonShortcuts: [],
  getEffectiveShortcuts: () => [],
  bindShortcutsRenderPass: () => {},
  setAddonShortcuts: () => {},
  unregisterAddonShortcuts: () => {},
  activeActionLabel: null,
  canNavigateBack: false,
  canQuitWithQ: false,
  isTextInputFocused: false,
  focusedInputId: null,
  registerCancelableAction: () => () => {},
  pushBackHandler: () => () => {},
  claimTextInputFocus: () => () => {},
  setTextInputFocused: () => {},
  requestExit: () => {},
};

export const KeymapContext = createContext<KeymapContextValue | null>(null);

export interface KeymapProviderProps {
  readonly onExitComplete?: (exitCode: number) => void;
  readonly onShortcutError?: (shortcutKey: string, error: unknown) => void;
  /**
   * When true, pressing `q` on the root screen (when no back handler is stacked
   * and no async action or text input is active) exits cleanly and shows `[q] Sair`
   * in `KeyHintBar`. Disabled inside sub-views to avoid accidental exit.
   */
  readonly allowQuitShortcut?: boolean;
  readonly children: React.ReactNode;
}

const warnedCollisions = new Set<string>();

function mergeShortcutsByOwner(
  owners: ReadonlyMap<string, readonly AddonShortcutBinding[]>,
): readonly AddonShortcutBinding[] {
  const byKey = new Map<string, { owner: string; binding: AddonShortcutBinding }>();
  for (const [owner, list] of owners) {
    for (const binding of list) {
      const existing = byKey.get(binding.key);
      if (existing && existing.owner !== owner) {
        const collisionId = `${existing.owner}:${owner}:${binding.key}`;
        if (!warnedCollisions.has(collisionId)) {
          warnedCollisions.add(collisionId);
          process.stderr.write(
            `[WARN] Colisão de atalho "[${binding.key}]" entre componentes TUI ("${existing.binding.action}" substituído por "${binding.action}").\n`,
          );
        }
      }
      byKey.set(binding.key, { owner, binding });
    }
  }
  return Array.from(byKey.values(), (entry) => entry.binding);
}

/**
 * Centralized platform Keymap router implementing:
 * 1. `Ctrl+C`: exits with code 130 (no farewell splash).
 * 2. Two-level `Esc`: cancels the top-most in-flight async action first (multi-owner stack);
 *    otherwise pops the back stack or exits cleanly.
 * 3. Global `t` (cycle theme) and root-only `q` (when `allowQuitShortcut` and idle).
 * 4. Owner-scoped addon custom shortcuts (`AddonShortcutBinding`) exposed to `KeyHintBar`.
 */
export function KeymapProvider({
  onExitComplete,
  onShortcutError,
  allowQuitShortcut = false,
  children,
}: KeymapProviderProps): React.ReactElement {
  const { exit } = useApp();
  const { cycleTheme } = useTheme();

  const [addonShortcuts, setAddonShortcutsState] = useState<
    readonly AddonShortcutBinding[]
  >([]);
  const [activeActionLabel, setActiveActionLabel] = useState<string | null>(null);
  const [backCount, setBackCount] = useState(0);
  const [focusedInputId, setFocusedInputId] = useState<string | null>(null);
  const isTextInputFocused = focusedInputId !== null;

  const focusedInputStackRef = useRef<string[]>([]);

  const claimTextInputFocus = useCallback((inputId: string) => {
    const without = focusedInputStackRef.current.filter((id) => id !== inputId);
    focusedInputStackRef.current = [...without, inputId];
    setFocusedInputId(inputId);
    return () => {
      focusedInputStackRef.current = focusedInputStackRef.current.filter(
        (id) => id !== inputId,
      );
      const next =
        focusedInputStackRef.current[focusedInputStackRef.current.length - 1] ?? null;
      setFocusedInputId(next);
    };
  }, []);

  const setTextInputFocusedState = useCallback((focused: boolean) => {
    if (focused) {
      const legacyId = '__legacy_text_input__';
      const without = focusedInputStackRef.current.filter((id) => id !== legacyId);
      focusedInputStackRef.current = [...without, legacyId];
      setFocusedInputId(legacyId);
    } else {
      focusedInputStackRef.current = focusedInputStackRef.current.filter(
        (id) => id !== '__legacy_text_input__',
      );
      const next =
        focusedInputStackRef.current[focusedInputStackRef.current.length - 1] ?? null;
      setFocusedInputId(next);
    }
  }, []);

  const backStackRef = useRef<Array<() => void>>([]);
  const cancelableStackRef = useRef<ActiveCancelableEntry[]>([]);
  const shortcutOwnersRef = useRef<Map<string, readonly AddonShortcutBinding[]>>(
    new Map(),
  );
  const mergedShortcutsRef = useRef<readonly AddonShortcutBinding[]>([]);

  const requestExit = useCallback(
    (code = 0) => {
      onExitComplete?.(code);
      exit();
    },
    [exit, onExitComplete],
  );

  const bindShortcutsRenderPass = useCallback(
    (ownerId: string, shortcuts: readonly AddonShortcutBinding[]) => {
      if (shortcuts.length === 0) {
        shortcutOwnersRef.current.delete(ownerId);
      } else {
        shortcutOwnersRef.current.set(ownerId, shortcuts);
      }
      mergedShortcutsRef.current = mergeShortcutsByOwner(shortcutOwnersRef.current);
    },
    [],
  );

  const setAddonShortcuts = useCallback(
    (ownerId: string, shortcuts: readonly AddonShortcutBinding[]) => {
      if (shortcuts.length === 0) {
        shortcutOwnersRef.current.delete(ownerId);
      } else {
        shortcutOwnersRef.current.set(ownerId, shortcuts);
      }
      const merged = mergeShortcutsByOwner(shortcutOwnersRef.current);
      mergedShortcutsRef.current = merged;
      setAddonShortcutsState(merged);
    },
    [],
  );

  const unregisterAddonShortcuts = useCallback((ownerId: string) => {
    shortcutOwnersRef.current.delete(ownerId);
    const merged = mergeShortcutsByOwner(shortcutOwnersRef.current);
    mergedShortcutsRef.current = merged;
    setAddonShortcutsState(merged);
  }, []);

  const registerCancelableAction = useCallback((entry: ActiveCancelableEntry) => {
    const filtered = cancelableStackRef.current.filter((item) => item.id !== entry.id);
    cancelableStackRef.current = [...filtered, entry];
    setActiveActionLabel(entry.label);
    return () => {
      cancelableStackRef.current = cancelableStackRef.current.filter(
        (item) => item.id !== entry.id,
      );
      const top = cancelableStackRef.current[cancelableStackRef.current.length - 1];
      setActiveActionLabel(top?.label ?? null);
    };
  }, []);

  const pushBackHandler = useCallback((handler: () => void) => {
    backStackRef.current = [...backStackRef.current, handler];
    setBackCount(backStackRef.current.length);
    return () => {
      backStackRef.current = backStackRef.current.filter((h) => h !== handler);
      setBackCount(backStackRef.current.length);
    };
  }, []);

  const canQuitWithQ = allowQuitShortcut && backCount === 0 && activeActionLabel === null;

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      // Abort any running action cleanly before exiting with SIGINT convention (130)
      for (const action of [...cancelableStackRef.current].reverse()) {
        try {
          action.abort();
        } catch {
          // ignore abort errors on interrupt
        }
      }
      requestExit(130);
      return;
    }

    if (key.escape) {
      // Level 1: Cancel top-most running async action if present
      const topAction =
        cancelableStackRef.current[cancelableStackRef.current.length - 1];
      if (topAction) {
        try {
          topAction.abort();
        } catch (err) {
          onShortcutError?.('Escape', err);
        }
        return;
      }
      // Level 2: Navigate back if back-stack has entries, otherwise exit root cleanly
      const topBack = backStackRef.current[backStackRef.current.length - 1];
      if (topBack) {
        try {
          topBack();
        } catch (err) {
          onShortcutError?.('Escape', err);
        }
        return;
      }
      requestExit(0);
      return;
    }

    // Do not intercept typing characters while a TextInput is actively focused
    if (isTextInputFocused) {
      return;
    }

    if (input === 't') {
      cycleTheme();
      return;
    }

    if (
      input === 'q' &&
      allowQuitShortcut &&
      backStackRef.current.length === 0 &&
      cancelableStackRef.current.length === 0
    ) {
      requestExit(0);
      return;
    }

    const matchedShortcut = mergedShortcutsRef.current.find((s) => s.key === input);
    if (matchedShortcut && cancelableStackRef.current.length === 0) {
      try {
        matchedShortcut.handler();
      } catch (err) {
        onShortcutError?.(matchedShortcut.key, err);
      }
    }
  });

  const getEffectiveShortcuts = useCallback(
    () =>
      addonShortcuts.length > 0 ? addonShortcuts : mergedShortcutsRef.current,
    [addonShortcuts],
  );

  const value = useMemo<KeymapContextValue>(
    () => ({
      activeAddonShortcuts: addonShortcuts,
      getEffectiveShortcuts,
      bindShortcutsRenderPass,
      setAddonShortcuts,
      unregisterAddonShortcuts,
      activeActionLabel,
      canNavigateBack: backCount > 0,
      canQuitWithQ,
      isTextInputFocused,
      focusedInputId,
      registerCancelableAction,
      pushBackHandler,
      claimTextInputFocus,
      setTextInputFocused: setTextInputFocusedState,
      requestExit,
    }),
    [
      addonShortcuts,
      getEffectiveShortcuts,
      bindShortcutsRenderPass,
      setAddonShortcuts,
      unregisterAddonShortcuts,
      activeActionLabel,
      backCount,
      canQuitWithQ,
      isTextInputFocused,
      focusedInputId,
      registerCancelableAction,
      pushBackHandler,
      claimTextInputFocus,
      setTextInputFocusedState,
      requestExit,
    ],
  );

  return <KeymapContext.Provider value={value}>{children}</KeymapContext.Provider>;
}
