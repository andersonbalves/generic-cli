import type {
  CliError,
  AddonOrigin,
  AddonPermissions,
  Result,
  ResultAsync,
  TrustTier,
} from '@generic-cli/api';

export interface InstallRequestOptions {
  /** User confirmed trust for a community addon (headless `--trust`). */
  readonly trust?: boolean;
  /** Overrides the npm registry for this operation (e.g. local Verdaccio). */
  readonly registry?: string;
}

/** A addon physically present in the addon home after npm install. */
export interface InstalledPackageInfo {
  readonly packageName: string;
  readonly version: string;
  readonly origin: AddonOrigin;
  /** Install spec or registry URL / tarball integrity, from the addon-home lockfile. */
  readonly source?: string;
  /** Trust computed by the host — never read from the manifest. */
  readonly trustTier: TrustTier;
  /** Capabilities declared by the addon's manifest. */
  readonly declaredPermissions: AddonPermissions;
}

export interface InstalledAddonView {
  readonly packageName: string;
  readonly version?: string;
  readonly origin?: AddonOrigin;
  /** Install spec or registry URL / tarball integrity, from the addon-home lockfile. */
  readonly source?: string;
  readonly trustTier: TrustTier;
  readonly enabled: boolean;
  readonly installedAt?: string;
  readonly summary?: string;
  readonly catalogLabel?: string;
  readonly grantedPermissions?: AddonPermissions;
}

/**
 * Privileged addon lifecycle administration. Only reachable via
 * `PlatformContext` — never from a domain addon context.
 */
export interface AddonAdminPort {
  /**
   * Installs via npm into the addon home, inspects the manifest (declared
   * permissions), computes trust and records the grant. For community addons
   * without `trust`, fails with `UNTRUSTED_COMMUNITY_ADDON` (listing the
   * requested permissions) and rolls the install back.
   */
  install(spec: string, options?: InstallRequestOptions): ResultAsync<InstalledPackageInfo, CliError>;
  uninstall(packageName: string): ResultAsync<void, CliError>;
  update(packageName?: string, options?: InstallRequestOptions): ResultAsync<readonly InstalledPackageInfo[], CliError>;
  list(): readonly InstalledAddonView[];
  setAddonEnabled(packageName: string, enabled: boolean): Result<void, CliError>;
  /** Replaces the stored grant (revocation takes effect on next boot). */
  setAddonPermissions(
    packageName: string,
    permissions: { readonly auth?: boolean; readonly env?: readonly string[] },
  ): Result<void, CliError>;
}
