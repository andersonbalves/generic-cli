import type {
  CatalogEntry,
  InstalledPluginView,
  PluginAdminPort,
  SettingsAdminPort,
} from '@generic-cli/platform-api';
import type { CliConfigStore } from '../config/cli-config-store.js';
import type { PluginInstaller } from '../plugins/plugin-installer.js';

export function buildPluginAdminPort(
  installer: PluginInstaller,
  configStore: CliConfigStore,
): PluginAdminPort {
  return {
    install: (spec, options) => installer.install(spec, options),
    uninstall: (packageName) => installer.uninstall(packageName),
    update: (packageName, options) => installer.update(packageName, options),
    list: (): readonly InstalledPluginView[] => installer.listInstalled(),
    setPluginEnabled: (packageName, enabled) =>
      configStore.toggleInstalledPlugin(packageName, enabled).map(() => undefined),
    setPluginPermissions: (packageName, permissions) =>
      configStore.setPluginPermissions(packageName, permissions).map(() => undefined),
  };
}

export function buildSettingsAdminPort(
  configStore: CliConfigStore,
): SettingsAdminPort {
  return {
    getCliSettings: () => configStore.getCliSettings(),
    setCliSetting: (key, value) => configStore.setCliSetting(key, value),
    toggleInstalledPlugin: (packageName, enabled) =>
      configStore.toggleInstalledPlugin(packageName, enabled),
    resetCliSettings: () => configStore.resetCliSettings(),
    listAvailableThemeNames: () => configStore.listAvailableThemeNames(),
    getConfigPath: () => configStore.configPath,
    getThemesDir: () => configStore.themesDir,
    getAllPluginRootSettings: () => configStore.getAllPluginRootSettings(),
  };
}

export function catalogFor(
  catalog: readonly CatalogEntry[],
  packageName: string,
): CatalogEntry | null {
  return catalog.find((entry) => entry.packageName === packageName) ?? null;
}
