import { CliError, err, ok } from '@generic-cli/api';
import type {
  AddonAdminPort,
  CatalogEntry,
  InstalledAddonView,
  SettingsAdminPort,
} from '@generic-cli/platform-api';
import type { AddonInstaller } from '../addons/addon-installer.js';
import type { AddonRegistry } from '../addons/addon-registry.js';
import type { AddonSecretsStore } from '../config/addon-secrets-store.js';
import {
  coerceAndValidateFieldValue,
  resolveValidatedAddonSettings,
} from '../config/addon-settings-validator.js';
import type { CliConfigStore } from '../config/cli-config-store.js';

export function buildAddonAdminPort(
  installer: AddonInstaller,
  configStore: CliConfigStore,
): AddonAdminPort {
  return {
    install: (spec, options) => installer.install(spec, options),
    uninstall: (packageName) => installer.uninstall(packageName),
    update: (packageName, options) => installer.update(packageName, options),
    list: (): readonly InstalledAddonView[] => installer.listInstalled(),
    setAddonEnabled: (packageName, enabled) =>
      configStore.toggleInstalledAddon(packageName, enabled).map(() => undefined),
    setAddonPermissions: (packageName, permissions) =>
      configStore.setAddonPermissions(packageName, permissions).map(() => undefined),
  };
}

export function buildSettingsAdminPort(
  configStore: CliConfigStore,
  secretsStore: AddonSecretsStore,
  registry: AddonRegistry,
): SettingsAdminPort {
  return {
    getCliSettings: () => configStore.getCliSettings(),
    setCliSetting: (key, value) => configStore.setCliSetting(key, value),
    toggleInstalledAddon: (packageName, enabled) =>
      configStore.toggleInstalledAddon(packageName, enabled),
    resetCliSettings: () => configStore.resetCliSettings(),
    listAvailableThemeNames: () => configStore.listAvailableThemeNames(),
    getConfigPath: () => configStore.configPath,
    getThemesDir: () => configStore.themesDir,
    getAllAddonRootSettings: () => configStore.getAllAddonRootSettings(),

    getAddonSettingsView: (addonId) => {
      const registered = registry.getAddon(addonId);
      if (!registered) {
        return err(
          CliError.notFound(
            'ADDON_NOT_FOUND',
            `Addon "${addonId}" não está registrado na CLI.`,
          ),
        );
      }
      const fields = registered.manifest.configFields ?? [];
      const rawConfig = configStore.getAddonRootSettings<Record<string, unknown>>(addonId);
      const rawSecrets = secretsStore.getAddonSecrets(addonId);
      const resolved = resolveValidatedAddonSettings<Record<string, unknown>>(
        rawConfig,
        rawSecrets,
        fields,
      );

      const secretKeys = fields.filter((f) => f.secret).map((f) => f.key);
      const masked: Record<string, unknown> = { ...resolved };
      for (const secretKey of secretKeys) {
        if (masked[secretKey] !== undefined) {
          masked[secretKey] = '••••••';
        }
      }

      return ok({
        addonId,
        fields,
        values: masked,
        secretKeys,
      });
    },

    setAddonSetting: (addonId, key, rawValue) => {
      const registered = registry.getAddon(addonId);
      if (!registered) {
        return err(
          CliError.notFound(
            'ADDON_NOT_FOUND',
            `Addon "${addonId}" não está registrado na CLI.`,
          ),
        );
      }
      const fields = registered.manifest.configFields ?? [];
      if (fields.length === 0) {
        return err(
          CliError.validation(
            'ADDON_HAS_NO_CONFIG_FIELDS',
            `O addon "${addonId}" não declara campos em "configFields".`,
          ),
        );
      }
      const field = fields.find((f) => f.key === key);
      if (!field) {
        return err(
          CliError.validation(
            'UNKNOWN_ADDON_CONFIG_KEY',
            `Campo "${key}" não existe em "${addonId}".`,
            { hint: `Campos declarados: ${fields.map((f) => f.key).join(', ')}` },
          ),
        );
      }

      const coerced = coerceAndValidateFieldValue(field, rawValue);
      if (coerced.isErr()) return err(coerced.error);

      if (field.secret) {
        const saved = secretsStore.setAddonSecret(addonId, key, String(coerced.value));
        if (saved.isErr()) return err(saved.error);
        return ok({ addonId, key, value: '••••••', secret: true });
      }

      const saved = configStore.setAddonRootSetting(addonId, key, coerced.value);
      if (saved.isErr()) return err(saved.error);
      return ok({ addonId, key, value: coerced.value, secret: false });
    },
  };
}

export function catalogFor(
  catalog: readonly CatalogEntry[],
  packageName: string,
): CatalogEntry | null {
  return catalog.find((entry) => entry.packageName === packageName) ?? null;
}
