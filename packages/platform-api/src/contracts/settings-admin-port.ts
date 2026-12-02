import type {
  CliError,
  CliGlobalSettings,
  Result,
} from '@generic-cli/api';

/**
 * Full global settings administration (including `installedAddons` and
 * `trustedRegistries`). Only for platform modules — the public `ConfigPort`
 * exposes the restricted view without these fields.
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
}
