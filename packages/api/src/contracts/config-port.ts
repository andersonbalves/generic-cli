import type { CliError } from '../errors/cli-error.js';
import type { Result } from '../fp/result.js';

/**
 * Trust tiers. `builtin` and `official` are decided by the host (official
 * catalog + install origin); a addon can never declare its own tier.
 */
export type TrustTier = 'builtin' | 'official' | 'community';

/** Where an installed addon came from. */
export type AddonOrigin = 'registry' | 'tarball' | 'local';

export interface InstalledAddonConfigEntry {
  readonly packageName: string;
  /** Never trusted from disk alone — recomputed at boot. Kept for display. */
  readonly trustTier: TrustTier;
  readonly enabled: boolean;
  readonly installedAt: string;
  readonly version?: string;
  readonly origin?: AddonOrigin;
  /** Install spec (name@version) or resolved registry URL / tarball sha512, from the lockfile. */
  readonly source?: string;
  /** Grant confirmed by the user (or automatic for builtins/officials). */
  readonly permissions?: {
    readonly auth?: boolean;
    readonly env?: readonly string[];
  };
}

/**
 * Global preferences visible to every addon (public view — no installed
 * addons list, no trust configuration).
 */
export interface PublicCliSettings {
  readonly theme: string;
  readonly allowAddonInstall: boolean;
  readonly allowCommunityAddons: boolean;
  readonly telemetryEnabled: boolean;
  readonly showFarewell: boolean;
}

/** Full settings, only for the host and privileged platform modules. */
export interface CliGlobalSettings extends PublicCliSettings {
  /** Registry hosts allowed to certify `official` addons (empty = any registry). */
  readonly trustedRegistries: readonly string[];
  readonly installedAddons: readonly InstalledAddonConfigEntry[];
}

export interface AddonConfigFieldDescriptor {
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
   * Reads the addon's own root section in `~/.generic-cli/config.yaml` (where YAML root key === addonId).
   */
  getAddonSettings<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(): Readonly<T>;
}
