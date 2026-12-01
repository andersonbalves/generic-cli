import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { type ThemeDefinition, parseSchema } from '@generic-cli/api';
import { parse as parseYaml } from 'yaml';
import { YamlThemeSchema } from './core-theme-presets.js';

export interface DiscoveredUserThemes {
  readonly themes: readonly ThemeDefinition[];
  readonly byKey: Readonly<Record<string, ThemeDefinition>>;
  readonly warnings: readonly string[];
}

export function discoverUserThemes(themesDir?: string): DiscoveredUserThemes {
  if (!themesDir || !existsSync(themesDir)) {
    return { themes: [], byKey: {}, warnings: [] };
  }

  const themes: ThemeDefinition[] = [];
  const byKey: Record<string, ThemeDefinition> = {};
  const warnings: string[] = [];

  try {
    const entries = readdirSync(themesDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = extname(entry.name).toLowerCase();
      if (ext !== '.yaml' && ext !== '.yml') continue;

      const fullPath = resolve(themesDir, entry.name);
      const fileStem = basename(entry.name, ext);
      try {
        const rawText = readFileSync(fullPath, 'utf8');
        const parsed: unknown = parseYaml(rawText);
        const validated = parseSchema(YamlThemeSchema, parsed, 'INVALID_THEME_YAML');
        if (validated.isOk()) {
          themes.push(validated.value);
          byKey[validated.value.name] = validated.value;
          byKey[fileStem] = validated.value;
        } else {
          warnings.push(`Tema ignorado em "${fullPath}": ${validated.error.message}`);
        }
      } catch (err) {
        warnings.push(
          `Erro ao ler tema "${fullPath}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  } catch (err) {
    warnings.push(
      `Não foi possível listar "${themesDir}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return { themes, byKey, warnings };
}
