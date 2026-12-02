import type {
  ConfigPort,
  GrantedPermissions,
  PluginOrigin,
  TrustTier,
} from '@generic-cli/api';
import type { CliConfigStore } from './cli-config-store.js';

export interface ConfigPortAuditHooks {
  /** Emitted (at most once per key) when the plugin reads a non-granted env var. */
  readonly onEnvDenied?: (key: string) => void;
}

export function createConfigPort(options: {
  readonly pluginId: string;
  readonly trustTier: TrustTier;
  readonly origin?: PluginOrigin;
  readonly grantedPermissions: GrantedPermissions;
  readonly configStore: CliConfigStore;
  readonly env?: NodeJS.ProcessEnv;
  readonly cwd?: string;
  readonly auditHooks?: ConfigPortAuditHooks;
}): ConfigPort {
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const allowedEnvKeys = new Set(options.grantedPermissions.env);
  const deniedEnvReported = new Set<string>();

  return {
    getEnv: (key) => {
      if (!allowedEnvKeys.has(key)) {
        if (!deniedEnvReported.has(key)) {
          deniedEnvReported.add(key);
          options.auditHooks?.onEnvDenied?.(key);
        }
        return undefined;
      }
      return env[key];
    },
    getCwd: () => cwd,
    // Public view: no installedPlugins, no trustedRegistries.
    getCliSettings: () => {
      const full = options.configStore.getCliSettings();
      return {
        theme: full.theme,
        allowPluginInstall: full.allowPluginInstall,
        allowCommunityPlugins: full.allowCommunityPlugins,
        telemetryEnabled: full.telemetryEnabled,
        showFarewell: full.showFarewell,
      };
    },
    getPluginSettings: <T extends Record<string, unknown>>() =>
      options.configStore.getPluginRootSettings<T>(options.pluginId),
  };
}
