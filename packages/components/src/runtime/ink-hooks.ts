import { type Key as InkKey, useApp, useInput } from 'ink';

export type KeyEvent = InkKey;

export function useKeyboard(
  handler: (input: string, key: KeyEvent) => void,
  options?: { readonly isActive?: boolean },
): void {
  useInput(handler, options);
}

export function useExitApp(): () => void {
  const { exit } = useApp();
  return () => exit();
}
