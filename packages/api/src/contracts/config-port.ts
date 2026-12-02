import type { CliError } from '../errors/cli-error.js';
import type { Result } from '../fp/result.js';

/**
 * Trust tiers. `builtin` and `official` are decided by the host (official
 * catalog + install origin); a plugin can never declare its own tier.
 */
export type TrustTier = 'builtin' | 'official' | 'community';

/** Where an installed plugin came from. */
export type PluginOrigin = 'registry' | 'tarball' | 'local';

export interface InstalledPluginConfigEntry {
  readonly packageName: string;
  /** Never trusted from disk alone — recomputed at boot. Kept for display. */
  readonly trustTier: TrustTier;
  readonly enabled: boolean;
  readonly installedAt: string;
  readonly version?: string;
  readonly origin?: PluginOrigin;
  /** Install spec (name@version) or resolved registry URL / tarball sha512, from the lockfile. */
  readonly source?: string;
  /** Grant confirmed by the user (or automatic for builtins/officials). */
  readonly permissions?: {
    readonly auth?: boolean;
    readonly env?: readonly string[];
  };
}

/**
 * Global preferences visible to every plugin (public view — no installed
 * plugins list, no trust configuration).
 */
export interface PublicCliSettings {
  readonly theme: string;
  readonly allowPluginInstall: boolean;
  readonly allowCommunityPlugins: boolean;
  readonly telemetryEnabled: boolean;
  readonly showFarewell: boolean;
}

/** Full settings, only for the host and privileged platform modules. */
export interface CliGlobalSettings extends PublicCliSettings {
  /** Registry hosts allowed to certify `official` plugins (empty = any registry). */
  readonly trustedRegistries: readonly string[];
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
  /**
   * Reads an environment variable. Only keys both declared in the manifest
   * (`permissions.env`) and granted resolve; anything else returns `undefined`.
   */
  getEnv(key: string): string | undefined;
  getCwd(): string;
  getCliSettings(): PublicCliSettings;
  /**
   * Reads the plugin's own root section in `~/.generic-cli/config.yaml` (where YAML root key === pluginId).
   */
  getPluginSettings<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(): Readonly<T>;
}
