import { readFileSync } from 'node:fs';
import { type ThemeDefinition, parseSchema } from '@generic-cli/api';
import { parse as parseYaml } from 'yaml';
import { CORE_THEME_PRESETS, YamlThemeSchema } from './core-theme-presets.js';
import { discoverUserThemes } from './discover-user-themes.js';

export interface ThemeLoadResult {
  readonly theme: ThemeDefinition;
  readonly customThemes: readonly ThemeDefinition[];
  readonly fallbackWarning?: string;
}

export function loadThemeWithFallback(
  specifier?: string,
  options?: { readonly themesDir?: string },
): ThemeLoadResult {
  const defaultTheme = CORE_THEME_PRESETS['dark']!;
  const discovered = discoverUserThemes(options?.themesDir);

  if (!specifier) {
    return { theme: defaultTheme, customThemes: discovered.themes };
  }

  const preset = CORE_THEME_PRESETS[specifier];
  if (preset) {
    return { theme: preset, customThemes: discovered.themes };
  }

  const userCustom = discovered.byKey[specifier];
  if (userCustom) {
    return { theme: userCustom, customThemes: discovered.themes };
  }

  const looksLikeYaml =
    specifier.endsWith('.yaml') ||
    specifier.endsWith('.yml') ||
    specifier.includes('/') ||
    specifier.includes('\\');

  if (!looksLikeYaml) {
    const availableNames = [
      ...Object.keys(CORE_THEME_PRESETS),
      ...discovered.themes.map((t) => t.name),
    ];
    return {
      theme: defaultTheme,
      customThemes: discovered.themes,
      fallbackWarning: `Tema "${specifier}" não encontrado nos presets nem em ~/.generic-cli/themes/*.yaml. Usando fallback "dark". (Disponíveis: ${availableNames.join(', ')})`,
    };
  }

  try {
    const rawText = readFileSync(specifier, 'utf8');
    const parsedYaml: unknown = parseYaml(rawText);
    const validated = parseSchema(YamlThemeSchema, parsedYaml, 'INVALID_THEME_YAML');

    if (validated.isErr()) {
      return {
        theme: defaultTheme,
        customThemes: discovered.themes,
        fallbackWarning: `Tema YAML inválido em "${specifier}" (${validated.error.message}). Usando fallback "dark".`,
      };
    }

    return {
      theme: validated.value,
      customThemes: [...discovered.themes, validated.value],
    };
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    return {
      theme: defaultTheme,
      customThemes: discovered.themes,
      fallbackWarning: `Não foi possível ler o arquivo de tema "${specifier}" (${reason}). Usando fallback "dark".`,
    };
  }
}
