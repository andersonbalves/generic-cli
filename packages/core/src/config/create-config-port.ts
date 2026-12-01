import { CliError, type ConfigPort, type TrustTier, err } from '@generic-cli/api';
import type { CliConfigStore } from './cli-config-store.js';

export function createConfigPort(options: {
  readonly pluginId: string;
  readonly trustTier: TrustTier;
  readonly configStore: CliConfigStore;
  readonly env?: NodeJS.ProcessEnv;
  readonly cwd?: string;
}): ConfigPort {
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();

  return {
    getEnv: (key) => env[key],
    getCwd: () => cwd,
    getCliSettings: () => options.configStore.getCliSettings(),
    recordPluginInstallation: (entry) => {
      if (options.trustTier !== 'official') {
        return err(
          CliError.auth(
            'INSUFFICIENT_TRUST_TIER',
            `O plugin "${options.pluginId}" [community] não tem permissão para registrar novos plugins.`,
          ),
        );
      }
      return options.configStore.recordPluginInstallation(entry);
    },
    getPluginSettings: <T extends Record<string, unknown>>() =>
      options.configStore.getPluginRootSettings<T>(options.pluginId),
  };
}
