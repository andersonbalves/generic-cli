import type { PluginShortcutBinding } from '@generic-cli/api';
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
  readonly activePluginShortcuts: readonly PluginShortcutBinding[];
  readonly getEffectiveShortcuts: () => readonly PluginShortcutBinding[];
  readonly bindShortcutsRenderPass: (
    shortcuts: readonly PluginShortcutBinding[],
  ) => void;
  readonly activeActionLabel: string | null;
  readonly canNavigateBack: boolean;
  readonly isTextInputFocused: boolean;
  readonly setPluginShortcuts: (shortcuts: readonly PluginShortcutBinding[]) => void;
  readonly registerCancelableAction: (entry: ActiveCancelableEntry) => () => void;
  readonly pushBackHandler: (handler: () => void) => () => void;
  readonly setTextInputFocused: (focused: boolean) => void;
  readonly requestExit: (code?: number) => void;
}

export const KeymapContext = createContext<KeymapContextValue>({
  activePluginShortcuts: [],
  getEffectiveShortcuts: () => [],
  bindShortcutsRenderPass: () => {},
  activeActionLabel: null,
  canNavigateBack: false,
  isTextInputFocused: false,
  setPluginShortcuts: () => {},
  registerCancelableAction: () => () => {},
  pushBackHandler: () => () => {},
  setTextInputFocused: () => {},
  requestExit: () => {},
});

export interface KeymapProviderProps {
  readonly onExitComplete?: (exitCode: number) => void;
  readonly children: React.ReactNode;
}

/**
 * Centralized platform Keymap router implementing:
 * 1. Two-level `Esc`: cancels in-flight async action first; otherwise pops back stack or exits root.
 * 2. Global `t` (cycle theme) and `q` (exit when idle and no text input is focused).
 * 3. Safe plugin custom shortcuts (`PluginShortcutBinding`) automatically exposed to `KeyHintBar`.
 */
export function KeymapProvider({
  onExitComplete,
  children,
}: KeymapProviderProps): React.ReactElement {
  const { exit } = useApp();
  const { cycleTheme } = useTheme();

  const [pluginShortcuts, setPluginShortcutsState] = useState<
    readonly PluginShortcutBinding[]
  >([]);
  const [activeAction, setActiveAction] = useState<ActiveCancelableEntry | null>(null);
  const [backCount, setBackCount] = useState(0);
  const [isTextInputFocused, setTextInputFocusedState] = useState(false);

  const backStackRef = useRef<Array<() => void>>([]);
  const activeActionRef = useRef<ActiveCancelableEntry | null>(null);
  const shortcutsRef = useRef<readonly PluginShortcutBinding[]>([]);

  const requestExit = useCallback(
    (code = 0) => {
      onExitComplete?.(code);
      exit();
    },
    [exit, onExitComplete],
  );

  const setPluginShortcuts = useCallback(
    (shortcuts: readonly PluginShortcutBinding[]) => {
      shortcutsRef.current = shortcuts;
      setPluginShortcutsState(shortcuts);
    },
    [],
  );

  const registerCancelableAction = useCallback((entry: ActiveCancelableEntry) => {
    activeActionRef.current = entry;
    setActiveAction(entry);
    return () => {
      if (activeActionRef.current?.id === entry.id) {
        activeActionRef.current = null;
        setActiveAction(null);
      }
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

  useInput((input, key) => {
    if (key.escape) {
      // Level 1: Cancel running async action if present
      if (activeActionRef.current) {
        activeActionRef.current.abort();
        return;
      }
      // Level 2: Navigate back if back-stack has entries, otherwise exit root cleanly
      const topBack = backStackRef.current[backStackRef.current.length - 1];
      if (topBack) {
        topBack();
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

    if (input === 'q' && !activeActionRef.current) {
      requestExit(0);
      return;
    }

    const matchedShortcut = shortcutsRef.current.find((s) => s.key === input);
    if (matchedShortcut && !activeActionRef.current) {
      matchedShortcut.handler();
    }
  });

  const bindShortcutsRenderPass = useCallback(
    (shortcuts: readonly PluginShortcutBinding[]) => {
      shortcutsRef.current = shortcuts;
    },
    [],
  );

  const getEffectiveShortcuts = useCallback(
    () =>
      pluginShortcuts.length > 0 ? pluginShortcuts : shortcutsRef.current,
    [pluginShortcuts],
  );

  const value = useMemo<KeymapContextValue>(
    () => ({
      activePluginShortcuts: pluginShortcuts,
      getEffectiveShortcuts,
      bindShortcutsRenderPass,
      activeActionLabel: activeAction?.label ?? null,
      canNavigateBack: backCount > 0,
      isTextInputFocused,
      setPluginShortcuts,
      registerCancelableAction,
      pushBackHandler,
      setTextInputFocused: setTextInputFocusedState,
      requestExit,
    }),
    [
      pluginShortcuts,
      getEffectiveShortcuts,
      bindShortcutsRenderPass,
      activeAction,
      backCount,
      isTextInputFocused,
      setPluginShortcuts,
      registerCancelableAction,
      pushBackHandler,
      requestExit,
    ],
  );

  return <KeymapContext.Provider value={value}>{children}</KeymapContext.Provider>;
}
