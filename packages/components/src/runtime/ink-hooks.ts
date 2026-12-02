import { type Key as InkKey, useApp, useInput } from 'ink';
import { useCallback, useState } from 'react';
import { useAddonBoundaryReporter } from '../boundary/AddonErrorBoundary.js';

export type KeyEvent = InkKey;

/**
 * Safe keyboard hook: isolates exceptions thrown inside addon key handlers and
 * routes them to the nearest `<AddonErrorBoundary>` so a buggy handler never
 * crashes the CLI process.
 */
export function useKeyboard(
  handler: (input: string, key: KeyEvent) => void,
  options?: { readonly isActive?: boolean },
): void {
  const boundary = useAddonBoundaryReporter();
  const [unhandledError, setUnhandledError] = useState<unknown>(null);

  if (unhandledError !== null) {
    throw unhandledError;
  }

  useInput((input, key) => {
    try {
      handler(input, key);
    } catch (err) {
      if (boundary) {
        boundary.reportError(err);
      } else {
        setUnhandledError(err);
      }
    }
  }, options);
}

export function useExitApp(): () => void {
  const { exit } = useApp();
  return useCallback(() => exit(), [exit]);
}
