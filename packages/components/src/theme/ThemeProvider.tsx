import type { SemanticColorToken, ThemeDefinition } from '@generic-cli/api';
import React, { createContext, useCallback, useMemo, useState } from 'react';
import { BUILT_IN_THEMES } from './built-in-palettes.js';
import { resolveSemanticTokens } from './resolve-tokens.js';

export interface ThemeContextValue {
  readonly theme: ThemeDefinition;
  readonly tokens: Readonly<Record<SemanticColorToken, string>>;
  readonly resolveColor: (token?: SemanticColorToken) => string | undefined;
  readonly availableThemeNames: readonly string[];
  readonly setTheme: (name: string) => void;
  readonly cycleTheme: () => void;
}

const defaultTheme = BUILT_IN_THEMES['dark']!;

export const DEFAULT_THEME_CONTEXT: ThemeContextValue = {
  theme: defaultTheme,
  tokens: resolveSemanticTokens(defaultTheme.palette),
  resolveColor: (token) =>
    token ? resolveSemanticTokens(defaultTheme.palette)[token] : undefined,
  availableThemeNames: Object.keys(BUILT_IN_THEMES),
  setTheme: () => {},
  cycleTheme: () => {},
};

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  readonly initialTheme?: ThemeDefinition;
  readonly customThemes?: readonly ThemeDefinition[];
  readonly children: React.ReactNode;
}

export function ThemeProvider({
  initialTheme = defaultTheme,
  customThemes = [],
  children,
}: ThemeProviderProps): React.ReactElement {
  // Same precedence as `@generic-cli/core` (`loadThemeWithFallback`): built-in
  // presets take precedence over custom themes with the same name.
  const allThemes = useMemo(() => {
    const map: Record<string, ThemeDefinition> = { ...BUILT_IN_THEMES };
    for (const custom of customThemes) {
      if (!(custom.name in BUILT_IN_THEMES)) {
        map[custom.name] = custom;
      }
    }
    if (!(initialTheme.name in map)) {
      map[initialTheme.name] = initialTheme;
    }
    return map;
  }, [initialTheme, customThemes]);

  const themeNames = useMemo(() => Object.keys(allThemes), [allThemes]);
  const [activeThemeName, setActiveThemeName] = useState<string>(initialTheme.name);

  const setTheme = useCallback(
    (name: string) => {
      if (name in allThemes) {
        setActiveThemeName(name);
      }
    },
    [allThemes],
  );

  const cycleTheme = useCallback(() => {
    setActiveThemeName((current) => {
      const idx = themeNames.indexOf(current);
      const nextIdx = (idx + 1) % themeNames.length;
      return themeNames[nextIdx] ?? initialTheme.name;
    });
  }, [themeNames, initialTheme.name]);

  const activeTheme = allThemes[activeThemeName] ?? initialTheme;
  const tokens = useMemo(
    () => resolveSemanticTokens(activeTheme.palette),
    [activeTheme.palette],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: activeTheme,
      tokens,
      resolveColor: (token) => (token ? tokens[token] : undefined),
      availableThemeNames: themeNames,
      setTheme,
      cycleTheme,
    }),
    [activeTheme, tokens, themeNames, setTheme, cycleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
