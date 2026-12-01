import { render as inkRender } from 'ink';
import type React from 'react';

export async function mountTui(element: React.ReactElement): Promise<void> {
  const instance = inkRender(element);
  await instance.waitUntilExit();
}
