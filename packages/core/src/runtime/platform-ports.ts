import type {
  CatalogEntry,
  InstalledAddonView,
  AddonAdminPort,
  SettingsAdminPort,
} from '@generic-cli/platform-api';
import type { CliConfigStore } from '../config/cli-config-store.js';
import type { AddonInstaller } from '../addons/addon-installer.js';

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
  };
}

export function catalogFor(
  catalog: readonly CatalogEntry[],
  packageName: string,
): CatalogEntry | null {
  return catalog.find((entry) => entry.packageName === packageName) ?? null;
}
