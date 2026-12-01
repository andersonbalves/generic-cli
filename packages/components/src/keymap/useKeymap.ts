import { useContext } from 'react';
import { KeymapContext, type KeymapContextValue } from './KeymapProvider.js';

export function useKeymap(): KeymapContextValue {
  return useContext(KeymapContext);
}
