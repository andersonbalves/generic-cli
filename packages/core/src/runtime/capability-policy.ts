import type { GrantedPermissions, PluginOrigin, PluginPermissions, TrustTier } from '@generic-cli/api';

export interface CapabilityPolicyInput {
  readonly trustTier: TrustTier;
  readonly origin?: PluginOrigin;
  readonly declared?: PluginPermissions | undefined;
  /** Grant recorded at install time (user confirmation). */
  readonly grant?: { readonly auth?: boolean; readonly env?: readonly string[] } | undefined;
}

/**
 * Default capability matrix (trust tier × install origin):
 * - builtin/official: declared capabilities are granted automatically;
 * - community: requires the user grant recorded at install;
 * - tarball origin: `auth` is ALWAYS denied (no registry pipeline vouched for it);
 * - `env`: allowed keys are declared ∩ granted.
 *
 * Cooperative model — a guard for consent + audit, not a sandbox.
 */
export function resolveGrantedPermissions(input: CapabilityPolicyInput): GrantedPermissions {
  const declared = input.declared ?? {};
  const autoApprove = input.trustTier === 'builtin' || input.trustTier === 'official';

  const authHardDenied = input.origin === 'tarball';
  const auth =
    declared.auth === true && !authHardDenied && (autoApprove || input.grant?.auth === true);

  const declaredEnv = declared.env ?? [];
  const grantEnv = input.grant?.env ?? [];
  const env = declaredEnv.filter((key) => autoApprove || grantEnv.includes(key));

  return { auth, env };
}
