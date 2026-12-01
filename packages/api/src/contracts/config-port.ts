import type { CliError } from '../errors/cli-error.js';
import type { Result } from '../fp/result.js';

export type TrustTier = 'official' | 'community';

export interface InstalledPluginConfigEntry {
  readonly packageName: string;
  readonly trustTier: TrustTier;
  readonly enabled: boolean;
  readonly installedAt: string;
}

export interface CliGlobalSettings {
  readonly theme: string;
  readonly allowPluginInstall: boolean;
  readonly allowCommunityPlugins: boolean;
  readonly telemetryEnabled: boolean;
  readonly showFarewell: boolean;
  readonly installedPlugins: readonly InstalledPluginConfigEntry[];
}

export interface PluginConfigFieldDescriptor {
  readonly key: string;
  readonly type: 'string' | 'number' | 'boolean' | 'enum';
  readonly description: string;
  readonly defaultValue?: string | number | boolean;
  readonly choices?: readonly string[];
  readonly secret?: boolean;
}

export interface ConfigPort {
  getEnv(key: string): string | undefined;
  getCwd(): string;
  getCliSettings(): CliGlobalSettings;
  recordPluginInstallation(entry: {
    readonly packageName: string;
    readonly trustTier: TrustTier;
  }): Result<InstalledPluginConfigEntry, CliError>;
  /**
   * Reads the plugin's own root section in `~/.generic-cli/config.yaml` (where YAML root key === pluginId).
   */
  getPluginSettings<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(): Readonly<T>;
}
