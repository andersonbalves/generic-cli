import type {
  AddonConfigFieldDescriptor,
  CliError,
  CliGlobalSettings,
  Result,
} from '@generic-cli/api';

export interface AddonSettingsView {
  readonly addonId: string;
  readonly fields: readonly AddonConfigFieldDescriptor[];
  /** Validated effective values (with `secret: true` values masked for display). */
  readonly values: Readonly<Record<string, unknown>>;
  readonly secretKeys: readonly string[];
}

export interface AddonSettingUpdateResult {
  readonly addonId: string;
  readonly key: string;
  readonly value: unknown;
  readonly secret: boolean;
}

/**
 * Full global settings administration (including `installedAddons`,
 * `trustedRegistries`, and per-addon config/secret management).
 * Only for platform modules — the public `ConfigPort` exposes the restricted view.
 */
export interface SettingsAdminPort {
  getCliSettings(): CliGlobalSettings;
  setCliSetting(key: string, value: string | boolean): Result<CliGlobalSettings, CliError>;
  toggleInstalledAddon(packageName: string, enabled: boolean): Result<CliGlobalSettings, CliError>;
  resetCliSettings(): Result<CliGlobalSettings, CliError>;
  listAvailableThemeNames(): readonly string[];
  getConfigPath(): string;
  getThemesDir(): string;
  getAllAddonRootSettings(): Readonly<Record<string, Record<string, unknown>>>;
  getAddonSettingsView(addonId: string): Result<AddonSettingsView, CliError>;
  setAddonSetting(
    addonId: string,
    key: string,
    rawValue: string,
  ): Result<AddonSettingUpdateResult, CliError>;
}
