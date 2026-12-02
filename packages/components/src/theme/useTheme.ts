import { useContext } from 'react';
import {
  DEFAULT_THEME_CONTEXT,
  ThemeContext,
  type ThemeContextValue,
} from './ThemeProvider.js';

let warnedMissingThemeProvider = false;

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (ctx !== null) return ctx;

  if (
    !warnedMissingThemeProvider &&
    process.env['NODE_ENV'] !== 'production'
  ) {
    warnedMissingThemeProvider = true;
    process.stderr.write(
      '[WARN] useTheme() chamado fora de <ThemeProvider>; usando tema padrão "dark".\n',
    );
  }
  return DEFAULT_THEME_CONTEXT;
}
