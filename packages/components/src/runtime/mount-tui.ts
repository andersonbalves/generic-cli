import { render as inkRender } from 'ink';
import type React from 'react';

export interface MountTuiOptions {
  /**
   * When false (default in the host), Ink does not swallow Ctrl+C with exit 0;
   * KeymapProvider intercepts it and exits with code 130 without the farewell splash.
   */
  readonly exitOnCtrlC?: boolean;
}

export async function mountTui(
  element: React.ReactElement,
  options: MountTuiOptions = {},
): Promise<void> {
  const instance = inkRender(element, {
    exitOnCtrlC: options.exitOnCtrlC ?? false,
  });
  await instance.waitUntilExit();
}
