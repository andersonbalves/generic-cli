import type {
  AddonConfigFieldDescriptor,
  AddonOrigin,
  ConfigPort,
  GrantedPermissions,
  TrustTier,
} from '@generic-cli/api';
import type { AddonSecretsStore } from './addon-secrets-store.js';
import { resolveValidatedAddonSettings } from './addon-settings-validator.js';
import type { CliConfigStore } from './cli-config-store.js';

export interface ConfigPortAuditHooks {
  /** Emitted (at most once per key) when the addon reads a non-granted env var. */
  readonly onEnvDenied?: (key: string) => void;
}

export function createConfigPort(options: {
  readonly addonId: string;
  readonly trustTier: TrustTier;
  readonly origin?: AddonOrigin;
  readonly grantedPermissions: GrantedPermissions;
  readonly configStore: CliConfigStore;
  readonly secretsStore?: AddonSecretsStore;
  readonly configFields?: readonly AddonConfigFieldDescriptor[];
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
    // Public view: no installedAddons, no trustedRegistries.
    getCliSettings: () => {
      const full = options.configStore.getCliSettings();
      return {
        theme: full.theme,
        allowAddonInstall: full.allowAddonInstall,
        allowCommunityAddons: full.allowCommunityAddons,
        telemetryEnabled: full.telemetryEnabled,
        showFarewell: full.showFarewell,
      };
    },
    getAddonSettings: <T extends Record<string, unknown>>() => {
      const rawConfig = options.configStore.getAddonRootSettings<Record<string, unknown>>(
        options.addonId,
      );
      const rawSecrets = options.secretsStore
        ? options.secretsStore.getAddonSecrets(options.addonId)
        : {};
      return resolveValidatedAddonSettings<T>(
        rawConfig,
        rawSecrets,
        options.configFields,
      );
    },
  };
}
