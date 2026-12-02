import type { OutputStreams } from './headless-formatter.js';

/**
 * Lightweight farewell splash for headless commands (avoids loading React/Ink in headless mode).
 * Written to `stderr` so `stdout` stays clean for pipes even without `--json`.
 * Only called when `exitCode === 0`, `showFarewell === true`, and `jsonMode === false`.
 */
export function writeHeadlessFarewell(streams: OutputStreams): void {
  streams.stderr('\n✦ Generic CLI • Operação finalizada com sucesso. Até logo!\n');
}
