import type { AddonShortcutBinding } from '@generic-cli/api';
import { useEffect } from 'react';
import { useKeymap } from './useKeymap.js';

/**
 * Registers non-reserved addon keyboard shortcuts for the active TUI screen.
 * Synchronizes on frame 0 (preventing footer layout flicker) and cleans up on unmount.
 */
export function useAddonShortcuts(
  shortcuts: readonly AddonShortcutBinding[],
): void {
  const { bindShortcutsRenderPass, setAddonShortcuts } = useKeymap();

  bindShortcutsRenderPass(shortcuts);

  useEffect(() => {
    setAddonShortcuts(shortcuts);
    return () => {
      bindShortcutsRenderPass([]);
      setAddonShortcuts([]);
    };
  }, [bindShortcutsRenderPass, setAddonShortcuts, shortcuts]);
}
