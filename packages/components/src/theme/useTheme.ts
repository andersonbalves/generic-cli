import { useContext } from 'react';
import { ThemeContext, type ThemeContextValue } from './ThemeProvider.js';

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
