import type { OutputStreams } from './headless-formatter.js';

/**
 * Lightweight farewell splash for headless commands (avoids loading React/Ink in headless mode).
 * Only called when `exitCode === 0`, `showFarewell === true`, and `jsonMode === false`.
 */
export function writeHeadlessFarewell(streams: OutputStreams): void {
  streams.stdout('\n✦ Generic CLI • Operação finalizada com sucesso. Até logo!\n');
}
