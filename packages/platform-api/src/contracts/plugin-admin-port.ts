import type {
  CliError,
  PluginOrigin,
  PluginPermissions,
  Result,
  ResultAsync,
  TrustTier,
} from '@generic-cli/api';

export interface InstallRequestOptions {
  /** User confirmed trust for a community plugin (headless `--trust`). */
  readonly trust?: boolean;
  /** Overrides the npm registry for this operation (e.g. local Verdaccio). */
  readonly registry?: string;
}

/** A plugin physically present in the plugin home after npm install. */
export interface InstalledPackageInfo {
  readonly packageName: string;
  readonly version: string;
  readonly origin: PluginOrigin;
  /** Install spec or registry URL / tarball integrity, from the plugin-home lockfile. */
  readonly source?: string;
  /** Trust computed by the host — never read from the manifest. */
  readonly trustTier: TrustTier;
  /** Capabilities declared by the plugin's manifest. */
  readonly declaredPermissions: PluginPermissions;
}

export interface InstalledPluginView {
  readonly packageName: string;
  readonly version?: string;
  readonly origin?: PluginOrigin;
  /** Install spec or registry URL / tarball integrity, from the plugin-home lockfile. */
  readonly source?: string;
  readonly trustTier: TrustTier;
  readonly enabled: boolean;
  readonly installedAt?: string;
  readonly summary?: string;
  readonly catalogLabel?: string;
  readonly grantedPermissions?: PluginPermissions;
}

/**
 * Privileged plugin lifecycle administration. Only reachable via
 * `PlatformContext` — never from a domain plugin context.
 */
export interface PluginAdminPort {
  /**
   * Installs via npm into the plugin home, inspects the manifest (declared
   * permissions), computes trust and records the grant. For community plugins
   * without `trust`, fails with `UNTRUSTED_COMMUNITY_PLUGIN` (listing the
   * requested permissions) and rolls the install back.
   */
  install(spec: string, options?: InstallRequestOptions): ResultAsync<InstalledPackageInfo, CliError>;
  uninstall(packageName: string): ResultAsync<void, CliError>;
  update(packageName?: string, options?: InstallRequestOptions): ResultAsync<readonly InstalledPackageInfo[], CliError>;
  list(): readonly InstalledPluginView[];
  setPluginEnabled(packageName: string, enabled: boolean): Result<void, CliError>;
  /** Replaces the stored grant (revocation takes effect on next boot). */
  setPluginPermissions(
    packageName: string,
    permissions: { readonly auth?: boolean; readonly env?: readonly string[] },
  ): Result<void, CliError>;
}
