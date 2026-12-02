import {
  chmodSync,
  existsSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import {
  CliError,
  type CliGlobalSettings,
  type InstalledAddonConfigEntry,
  type AddonPermissions,
  type Result,
  err,
  ok,
  parseSchema,
} from '@generic-cli/api';
import { parse as parseYaml, parseDocument, stringify as stringifyYaml, type Document } from 'yaml';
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

function atomicWriteYaml(configPath: string, yamlText: string): Result<void, CliError> {
  try {
    mkdirSync(dirname(configPath), { recursive: true });
    const tmpPath = `${configPath}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
    writeFileSync(tmpPath, yamlText, { encoding: 'utf8', mode: 0o600 });
    renameSync(tmpPath, configPath);
    return ok(undefined);
  } catch (cause) {
    const msg = cause instanceof Error ? cause.message : String(cause);
    return err(
      CliError.internal(
        'CONFIG_WRITE_FAILED',
        `Falha ao salvar configuração em "${configPath}": ${msg}`,
        { cause },
      ),
    );
  }
}

/**
 * Single YAML store for CLI preferences, the installed-addon registry and the
 * per-addon root sections. Invariants:
 * - A structurally invalid `cli:` section BLOCKS every write (with a backup)
 *   instead of silently overwriting user data with defaults;
 * - comments and non-`cli` root keys are preserved on save (document edits);
 * - in-memory state only changes after a successful persist.
 */
export class CliConfigStore {
  readonly paths: CliPaths;

  private cliSettings: CliGlobalSettings;
  private addonRootSections: Record<string, unknown> = {};
  private loadWarning?: string;
  private configInvalid = false;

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

  get isConfigInvalid(): boolean {
    return this.configInvalid;
  }

  reload(): void {
    this.loadWarning = undefined;
    this.configInvalid = false;
    if (!existsSync(this.configPath)) {
      this.cliSettings = createDefaultCliSettings();
      this.addonRootSections = {};
      return;
    }

    try {
      const rawText = readFileSync(this.configPath, 'utf8');
      const doc = parseDocument(rawText);
      const parsedDoc: unknown = doc.toJS();

      if (
        typeof parsedDoc !== 'object' ||
        parsedDoc === null ||
        Array.isArray(parsedDoc)
      ) {
        this.configInvalid = true;
        this.backupCorruptFile();
        this.loadWarning = `Formato inválido em "${this.configPath}" (esperado mapa YAML na raiz). Escritas bloqueadas até correção manual.`;
        this.cliSettings = createDefaultCliSettings();
        this.addonRootSections = {};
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
        this.configInvalid = true;
        this.backupCorruptFile();
        this.loadWarning = `Configuração inválida em "${this.configPath}" (${cliValidated.error.message}). Escritas bloqueadas até correção manual; nada foi sobrescrito.`;
        this.cliSettings = createDefaultCliSettings();
      } else {
        this.cliSettings = cliValidated.value;
      }

      const extractedRoots: Record<string, unknown> = {};
      for (const [rootKey, rootVal] of Object.entries(recordDoc)) {
        if (rootKey === 'cli') continue;
        extractedRoots[rootKey] = rootVal;
      }
      this.addonRootSections = extractedRoots;
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : String(cause);
      this.configInvalid = true;
      this.backupCorruptFile();
      this.loadWarning = `Falha ao ler "${this.configPath}" (${msg}). Escritas bloqueadas até correção manual; nada foi sobrescrito.`;
      this.cliSettings = createDefaultCliSettings();
      this.addonRootSections = {};
    }
  }

  private backupCorruptFile(): void {
    try {
      if (existsSync(this.configPath)) {
        copyFileSync(this.configPath, `${this.configPath}.bak-${Date.now()}`);
      }
    } catch {
      // Best-effort backup; the block-on-invalid policy is the real safety.
    }
  }

  getLoadWarning(): string | undefined {
    return this.loadWarning;
  }

  getCliSettings(): CliGlobalSettings {
    return this.cliSettings;
  }

  getAddonRootSettings<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(addonId: string): Readonly<T> {
    const section = this.addonRootSections[addonId];
    return section && typeof section === 'object' && !Array.isArray(section)
      ? (section as Readonly<T>)
      : ({} as Readonly<T>);
  }

  getAllAddonRootSettings(): Readonly<Record<string, Record<string, unknown>>> {
    const result: Record<string, Record<string, unknown>> = {};
    for (const [key, value] of Object.entries(this.addonRootSections)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        result[key] = value as Record<string, unknown>;
      }
    }
    return result;
  }

  /**
   * Persists a single non-secret setting under the addon's root key in
   * `~/.generic-cli/config.yaml`, preserving comments and all other roots.
   */
  setAddonRootSetting(
    addonId: string,
    key: string,
    value: unknown,
  ): Result<void, CliError> {
    const writable = this.assertWritable();
    if (writable.isErr()) return err(writable.error);

    if (addonId === 'cli') {
      return err(
        CliError.validation(
          'RESERVED_CONFIG_ROOT',
          'A raiz "cli" é reservada para preferências globais da CLI.',
        ),
      );
    }

    let doc: Document;
    try {
      if (existsSync(this.configPath)) {
        doc = parseDocument(readFileSync(this.configPath, 'utf8'));
        if (doc.toJS() === null || typeof doc.toJS() !== 'object') {
          doc = parseDocument('');
        }
      } else {
        doc = parseDocument('');
      }
    } catch {
      doc = parseDocument('');
    }

    if (!doc.has('cli')) {
      doc.set('cli', this.cliSettings);
    }
    doc.setIn([addonId, key], value);

    const saved = atomicWriteYaml(this.configPath, `${doc.toString()}`);
    if (saved.isErr()) return err(saved.error);

    const prevSection = this.addonRootSections[addonId];
    const prevObj =
      prevSection && typeof prevSection === 'object' && !Array.isArray(prevSection)
        ? (prevSection as Record<string, unknown>)
        : {};
    this.addonRootSections[addonId] = {
      ...prevObj,
      [key]: value,
    };
    return ok(undefined);
  }

  listAvailableThemeNames(): readonly string[] {
    const discovered = discoverUserThemes(this.themesDir);
    const names = new Set<string>([
      ...Object.keys(CORE_THEME_PRESETS),
      ...discovered.themes.map((t) => t.name),
    ]);
    return Array.from(names);
  }

  private assertWritable(): Result<void, CliError> {
    if (this.configInvalid) {
      return err(
        CliError.internal(
          'CONFIG_INVALID',
          `O arquivo "${this.configPath}" tem conteúdo inválido e escritas estão bloqueadas para não perder suas configurações.`,
          {
            hint: `Corrija manualmente (um backup automático foi criado junto ao arquivo) ou remova o arquivo e execute "generic-cli config reset".`,
          },
        ),
      );
    }
    return ok(undefined);
  }

  setCliSetting(
    key: string,
    rawValue: string | boolean,
  ): Result<CliGlobalSettings, CliError> {
    const writable = this.assertWritable();
    if (writable.isErr()) return err(writable.error);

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
      const next: CliGlobalSettings = { ...this.cliSettings, theme: themeVal };
      return this.persist(next);
    }

    const boolRes = parseBooleanInput(rawValue);
    if (boolRes.isErr()) return err(boolRes.error);

    const next: CliGlobalSettings = {
      ...this.cliSettings,
      [typedKey]: boolRes.value,
    };
    return this.persist(next);
  }

  toggleInstalledAddon(
    packageName: string,
    enabled: boolean,
  ): Result<CliGlobalSettings, CliError> {
    const writable = this.assertWritable();
    if (writable.isErr()) return err(writable.error);

    const exists = this.cliSettings.installedAddons.some(
      (p) => p.packageName === packageName,
    );
    if (!exists) {
      return err(
        CliError.notFound(
          'INSTALLED_ADDON_NOT_FOUND',
          `Addon "${packageName}" não consta na lista de addons instalados.`,
        ),
      );
    }

    const next: CliGlobalSettings = {
      ...this.cliSettings,
      installedAddons: this.cliSettings.installedAddons.map((p) =>
        p.packageName === packageName ? { ...p, enabled } : p,
      ),
    };
    return this.persist(next);
  }

  /** Upserts the registry entry of an installed addon (host-side operation). */
  upsertInstalledAddon(
    entry: InstalledAddonConfigEntry,
  ): Result<InstalledAddonConfigEntry, CliError> {
    const writable = this.assertWritable();
    if (writable.isErr()) return err(writable.error);

    const withoutExisting = this.cliSettings.installedAddons.filter(
      (p) => p.packageName !== entry.packageName,
    );
    const next: CliGlobalSettings = {
      ...this.cliSettings,
      installedAddons: [...withoutExisting, entry],
    };
    const saved = this.persist(next);
    if (saved.isErr()) return err(saved.error);
    return ok(entry);
  }

  removeInstalledAddon(packageName: string): Result<void, CliError> {
    const writable = this.assertWritable();
    if (writable.isErr()) return err(writable.error);

    const exists = this.cliSettings.installedAddons.some(
      (p) => p.packageName === packageName,
    );
    if (!exists) {
      return err(
        CliError.notFound(
          'INSTALLED_ADDON_NOT_FOUND',
          `Addon "${packageName}" não consta na lista de addons instalados.`,
        ),
      );
    }

    const next: CliGlobalSettings = {
      ...this.cliSettings,
      installedAddons: this.cliSettings.installedAddons.filter(
        (p) => p.packageName !== packageName,
      ),
    };
    const saved = this.persist(next);
    return saved.isErr() ? err(saved.error) : ok(undefined);
  }

  setAddonPermissions(
    packageName: string,
    permissions: AddonPermissions,
  ): Result<InstalledAddonConfigEntry, CliError> {
    const writable = this.assertWritable();
    if (writable.isErr()) return err(writable.error);

    const existing = this.cliSettings.installedAddons.find(
      (p) => p.packageName === packageName,
    );
    if (!existing) {
      return err(
        CliError.notFound(
          'INSTALLED_ADDON_NOT_FOUND',
          `Addon "${packageName}" não consta na lista de addons instalados.`,
        ),
      );
    }

    const updated: InstalledAddonConfigEntry = {
      ...existing,
      permissions: {
        auth: permissions.auth,
        env: permissions.env ? [...permissions.env] : undefined,
      },
    };
    const next: CliGlobalSettings = {
      ...this.cliSettings,
      installedAddons: this.cliSettings.installedAddons.map((p) =>
        p.packageName === packageName ? updated : p,
      ),
    };
    const saved = this.persist(next);
    if (saved.isErr()) return err(saved.error);
    return ok(updated);
  }

  resetCliSettings(): Result<CliGlobalSettings, CliError> {
    const writable = this.assertWritable();
    if (writable.isErr()) return err(writable.error);
    return this.persist(createDefaultCliSettings());
  }

  isAddonEnabled(packageName: string): boolean {
    const entry = this.cliSettings.installedAddons.find(
      (p) => p.packageName === packageName,
    );
    return entry ? entry.enabled : true;
  }

  getInstalledAddonEntry(packageName: string): InstalledAddonConfigEntry | undefined {
    return this.cliSettings.installedAddons.find((p) => p.packageName === packageName);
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

  /**
   * Persists by editing the YAML document (comments + non-`cli` roots kept),
   * atomically (tmp + rename, mode 0600). In-memory state changes only here,
   * after the write succeeds.
   */
  private persist(next: CliGlobalSettings): Result<CliGlobalSettings, CliError> {
    let doc: Document;
    try {
      if (existsSync(this.configPath)) {
        doc = parseDocument(readFileSync(this.configPath, 'utf8'));
        if (doc.toJS() === null || typeof doc.toJS() !== 'object') {
          doc = parseDocument('');
        }
      } else {
        doc = parseDocument('');
      }
    } catch {
      doc = parseDocument('');
    }

    doc.set('cli', next);

    const header =
      doc.commentBefore ??
      '# Generic CLI User Configuration (~/.generic-cli/config.yaml)\n# Custom themes can be placed in ~/.generic-cli/themes/*.yaml\n';
    if (!doc.commentBefore) {
      doc.commentBefore = header;
    }

    const yamlText = `${doc.toString()}`;
    const saved = atomicWriteYaml(this.configPath, yamlText);
    if (saved.isErr()) return err(saved.error);

    this.cliSettings = next;
    return ok(next);
  }
}
