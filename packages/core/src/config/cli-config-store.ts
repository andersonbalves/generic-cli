import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  CliError,
  type CliGlobalSettings,
  type InstalledPluginConfigEntry,
  type Result,
  type TrustTier,
  err,
  ok,
  parseSchema,
} from '@generic-cli/api';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { CORE_THEME_PRESETS, YamlThemeSchema } from '../themes/core-theme-presets.js';
import { discoverUserThemes } from '../themes/discover-user-themes.js';
import { type CliPaths, resolveCliPaths } from './cli-paths.js';
import {
  CliSectionSchema,
  EDITABLE_CLI_SETTING_KEYS,
  type EditableCliSettingKey,
  createDefaultCliSettings,
} from './config-schemas.js';

function parseBooleanInput(raw: string | boolean): Result<boolean, CliError> {
  if (typeof raw === 'boolean') return ok(raw);
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return ok(true);
  if (normalized === 'false' || normalized === '0') return ok(false);
  return err(
    CliError.validation(
      'INVALID_BOOLEAN_VALUE',
      `Valor booleano inválido: "${raw}". Use "true" ou "false".`,
    ),
  );
}

export class CliConfigStore {
  readonly paths: CliPaths;

  private cliSettings: CliGlobalSettings;
  private pluginRootSections: Record<string, Record<string, unknown>> = {};
  private loadWarning?: string;

  constructor(options?: { readonly homeDir?: string; readonly env?: NodeJS.ProcessEnv }) {
    this.paths = resolveCliPaths(options);
    this.cliSettings = createDefaultCliSettings();
    this.reload();
  }

  get homeDir(): string {
    return this.paths.homeDir;
  }

  get configPath(): string {
    return this.paths.configPath;
  }

  get themesDir(): string {
    return this.paths.themesDir;
  }

  reload(): void {
    this.loadWarning = undefined;
    if (!existsSync(this.configPath)) {
      this.cliSettings = createDefaultCliSettings();
      this.pluginRootSections = {};
      return;
    }

    try {
      const rawText = readFileSync(this.configPath, 'utf8');
      const parsedDoc: unknown = parseYaml(rawText) ?? {};

      if (typeof parsedDoc !== 'object' || parsedDoc === null || Array.isArray(parsedDoc)) {
        this.loadWarning = `Formato inválido em "${this.configPath}" (esperado mapa YAML na raiz). Usando padrões.`;
        this.cliSettings = createDefaultCliSettings();
        this.pluginRootSections = {};
        return;
      }

      const recordDoc = parsedDoc as Record<string, unknown>;
      const rawCliSection = recordDoc['cli'] ?? {};
      const cliValidated = parseSchema(
        CliSectionSchema,
        rawCliSection,
        'INVALID_CLI_CONFIG_YAML',
      );

      if (cliValidated.isErr()) {
        this.loadWarning = `Configuração inválida em "${this.configPath}" (${cliValidated.error.message}). Usando padrões.`;
        this.cliSettings = createDefaultCliSettings();
      } else {
        this.cliSettings = cliValidated.value;
      }

      const extractedPluginRoots: Record<string, Record<string, unknown>> = {};
      for (const [rootKey, rootVal] of Object.entries(recordDoc)) {
        if (rootKey === 'cli') continue;
        if (typeof rootVal === 'object' && rootVal !== null && !Array.isArray(rootVal)) {
          extractedPluginRoots[rootKey] = rootVal as Record<string, unknown>;
        }
      }
      this.pluginRootSections = extractedPluginRoots;
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : String(cause);
      this.loadWarning = `Falha ao ler "${this.configPath}" (${msg}). Usando padrões.`;
      this.cliSettings = createDefaultCliSettings();
      this.pluginRootSections = {};
    }
  }

  getLoadWarning(): string | undefined {
    return this.loadWarning;
  }

  getCliSettings(): CliGlobalSettings {
    return this.cliSettings;
  }

  getPluginRootSettings<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(pluginId: string): Readonly<T> {
    return (this.pluginRootSections[pluginId] ?? {}) as Readonly<T>;
  }

  getAllPluginRootSettings(): Readonly<Record<string, Record<string, unknown>>> {
    return this.pluginRootSections;
  }

  listAvailableThemeNames(): readonly string[] {
    const discovered = discoverUserThemes(this.themesDir);
    const names = new Set<string>([
      ...Object.keys(CORE_THEME_PRESETS),
      ...discovered.themes.map((t) => t.name),
    ]);
    return Array.from(names);
  }

  setCliSetting(
    key: string,
    rawValue: string | boolean,
  ): Result<CliGlobalSettings, CliError> {
    if (!EDITABLE_CLI_SETTING_KEYS.includes(key as EditableCliSettingKey)) {
      return err(
        CliError.validation(
          'UNKNOWN_CONFIG_KEY',
          `Chave de configuração da CLI desconhecida: "${key}".`,
          {
            hint: `Chaves suportadas: ${EDITABLE_CLI_SETTING_KEYS.join(', ')}`,
          },
        ),
      );
    }

    const typedKey = key as EditableCliSettingKey;

    if (typedKey === 'theme') {
      const themeVal = String(rawValue).trim();
      const validationRes = this.validateThemeChoice(themeVal);
      if (validationRes.isErr()) return err(validationRes.error);
      this.cliSettings = { ...this.cliSettings, theme: themeVal };
      return this.persist();
    }

    const boolRes = parseBooleanInput(rawValue);
    if (boolRes.isErr()) return err(boolRes.error);

    this.cliSettings = {
      ...this.cliSettings,
      [typedKey]: boolRes.value,
    };
    return this.persist();
  }

  toggleInstalledPlugin(
    packageName: string,
    enabled: boolean,
  ): Result<CliGlobalSettings, CliError> {
    if (packageName === '@generic-cli/plugin-manager' && !enabled) {
      return err(
        CliError.validation(
          'CANNOT_DISABLE_CORE_MANAGER',
          'O plugin "@generic-cli/plugin-manager" não pode ser desativado.',
        ),
      );
    }

    const exists = this.cliSettings.installedPlugins.some(
      (p) => p.packageName === packageName,
    );
    if (!exists) {
      return err(
        CliError.notFound(
          'INSTALLED_PLUGIN_NOT_FOUND',
          `Plugin "${packageName}" não consta na lista de plugins instalados.`,
        ),
      );
    }

    this.cliSettings = {
      ...this.cliSettings,
      installedPlugins: this.cliSettings.installedPlugins.map((p) =>
        p.packageName === packageName ? { ...p, enabled } : p,
      ),
    };
    return this.persist();
  }

  recordPluginInstallation(entry: {
    readonly packageName: string;
    readonly trustTier: TrustTier;
  }): Result<InstalledPluginConfigEntry, CliError> {
    const newEntry: InstalledPluginConfigEntry = {
      packageName: entry.packageName,
      trustTier: entry.trustTier,
      enabled: true,
      installedAt: new Date().toISOString(),
    };

    const withoutExisting = this.cliSettings.installedPlugins.filter(
      (p) => p.packageName !== entry.packageName,
    );
    this.cliSettings = {
      ...this.cliSettings,
      installedPlugins: [...withoutExisting, newEntry],
    };

    const saved = this.persist();
    if (saved.isErr()) return err(saved.error);
    return ok(newEntry);
  }

  resetCliSettings(): Result<CliGlobalSettings, CliError> {
    this.cliSettings = createDefaultCliSettings();
    return this.persist();
  }

  isPluginEnabled(pluginId: string): boolean {
    const entry = this.cliSettings.installedPlugins.find(
      (p) => p.packageName === pluginId,
    );
    return entry ? entry.enabled : true;
  }

  private validateThemeChoice(themeVal: string): Result<void, CliError> {
    if (CORE_THEME_PRESETS[themeVal]) return ok(undefined);

    const discovered = discoverUserThemes(this.themesDir);
    if (discovered.byKey[themeVal]) return ok(undefined);

    const looksLikeFile =
      themeVal.endsWith('.yaml') ||
      themeVal.endsWith('.yml') ||
      themeVal.includes('/') ||
      themeVal.includes('\\');

    if (looksLikeFile && existsSync(themeVal)) {
      try {
        const parsed: unknown = parseYaml(readFileSync(themeVal, 'utf8'));
        const valid = parseSchema(YamlThemeSchema, parsed, 'INVALID_THEME_YAML');
        if (valid.isErr()) return err(valid.error);
        return ok(undefined);
      } catch (cause) {
        return err(
          CliError.validation(
            'UNREADABLE_THEME_FILE',
            `Arquivo de tema ilegível: "${themeVal}".`,
            { cause },
          ),
        );
      }
    }

    const available = this.listAvailableThemeNames().join(', ');
    return err(
      CliError.validation(
        'THEME_NOT_FOUND',
        `Tema "${themeVal}" não encontrado nos presets nativos nem em "${this.themesDir}/*.yaml".`,
        {
          hint: `Temas disponíveis: ${available} (ou adicione um arquivo .yaml em ${this.themesDir}).`,
        },
      ),
    );
  }

  private persist(): Result<CliGlobalSettings, CliError> {
    try {
      mkdirSync(dirname(this.configPath), { recursive: true });
      mkdirSync(this.themesDir, { recursive: true });

      const fullDocument: Record<string, unknown> = {
        cli: this.cliSettings,
        ...this.pluginRootSections,
      };

      const yamlText = `# Generic CLI User Configuration (~/.generic-cli/config.yaml)\n# Custom themes can be placed in ~/.generic-cli/themes/*.yaml\n${stringifyYaml(fullDocument)}`;
      writeFileSync(this.configPath, yamlText, 'utf8');
      return ok(this.cliSettings);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : String(cause);
      return err(
        CliError.internal(
          'CONFIG_WRITE_FAILED',
          `Falha ao salvar configuração em "${this.configPath}": ${msg}`,
          { cause },
        ),
      );
    }
  }
}
