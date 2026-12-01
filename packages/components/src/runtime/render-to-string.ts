import { renderToString as inkRenderToString } from 'ink';
import type React from 'react';

export function renderTuiToString(
  element: React.ReactElement,
  columns = 110,
): string {
  return inkRenderToString(element, { columns });
}
