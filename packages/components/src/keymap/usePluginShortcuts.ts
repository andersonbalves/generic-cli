import type { PluginShortcutBinding } from '@generic-cli/api';
import { useEffect } from 'react';
import { useKeymap } from './useKeymap.js';

/**
 * Registers non-reserved plugin keyboard shortcuts for the active TUI screen.
 * Synchronizes on frame 0 (preventing footer layout flicker) and cleans up on unmount.
 */
export function usePluginShortcuts(
  shortcuts: readonly PluginShortcutBinding[],
): void {
  const { bindShortcutsRenderPass, setPluginShortcuts } = useKeymap();

  bindShortcutsRenderPass(shortcuts);

  useEffect(() => {
    setPluginShortcuts(shortcuts);
    return () => {
      bindShortcutsRenderPass([]);
      setPluginShortcuts([]);
    };
  }, [bindShortcutsRenderPass, setPluginShortcuts, shortcuts]);
}
