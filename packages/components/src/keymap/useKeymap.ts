import { useContext } from 'react';
import {
  DEFAULT_KEYMAP_CONTEXT,
  KeymapContext,
  type KeymapContextValue,
} from './KeymapProvider.js';

let warnedMissingKeymapProvider = false;

export function useKeymap(): KeymapContextValue {
  const ctx = useContext(KeymapContext);
  if (ctx !== null) return ctx;

  if (
    !warnedMissingKeymapProvider &&
    process.env['NODE_ENV'] !== 'production'
  ) {
    warnedMissingKeymapProvider = true;
    process.stderr.write(
      '[WARN] useKeymap() chamado fora de <KeymapProvider>; atalhos e Esc estarão inativos.\n',
    );
  }
  return DEFAULT_KEYMAP_CONTEXT;
}
