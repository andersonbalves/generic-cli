import type { AddonShortcutBinding } from '@generic-cli/api';
import { useEffect, useId } from 'react';
import { useKeymap } from './useKeymap.js';

/**
 * Registers non-reserved addon keyboard shortcuts scoped to the calling component.
 * Multiple components can register shortcuts concurrently without overwriting each other.
 */
export function useAddonShortcuts(
  shortcuts: readonly AddonShortcutBinding[],
): void {
  const ownerId = useId();
  const { bindShortcutsRenderPass, setAddonShortcuts, unregisterAddonShortcuts } =
    useKeymap();

  bindShortcutsRenderPass(ownerId, shortcuts);

  useEffect(() => {
    setAddonShortcuts(ownerId, shortcuts);
    return () => {
      unregisterAddonShortcuts(ownerId);
    };
  }, [ownerId, setAddonShortcuts, unregisterAddonShortcuts, shortcuts]);
}
