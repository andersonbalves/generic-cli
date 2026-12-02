import type { CatalogEntry } from '@generic-cli/platform-api';
import type { PluginOrigin, TrustTier } from '@generic-cli/api';

export interface TrustInput {
  readonly packageName: string;
  readonly origin: PluginOrigin;
  /** Registry URL from the plugin-home lockfile (`resolved`). */
  readonly resolvedUrl?: string;
  readonly builtin?: boolean;
  readonly catalogEntry?: CatalogEntry | null;
  /** Registry hostnames allowed to certify `official` packages (empty = any). */
  readonly trustedRegistries: readonly string[];
}

export interface TrustDecision {
  readonly trustTier: TrustTier;
  readonly reason: string;
}

function registryHostAllowed(resolvedUrl: string, trustedRegistries: readonly string[]): boolean {
  if (trustedRegistries.length === 0) return true;
  let hostname: string | undefined;
  try {
    hostname = new URL(resolvedUrl).hostname;
  } catch {
    return false;
  }
  return trustedRegistries.some((entry) => {
    const allowedHost = entry.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    return allowedHost === hostname;
  });
}

/**
 * Trust is computed by the host from sources it controls: the official catalog
 * (whitelist), the package name read from disk and the lockfile `resolved`
 * host. A plugin can never declare its own tier.
 */
export function computeTrustTier(input: TrustInput): TrustDecision {
  if (input.builtin) {
    return { trustTier: 'builtin', reason: 'built-in da plataforma' };
  }

  const inCatalog = input.catalogEntry !== null && input.catalogEntry !== undefined;
  const fromRegistry = input.origin === 'registry';

  if (inCatalog && fromRegistry && registryHostAllowed(input.resolvedUrl ?? '', input.trustedRegistries)) {
    return { trustTier: 'official', reason: 'no catálogo oficial e instalado de registry confiável' };
  }

  if (inCatalog && !fromRegistry) {
    return {
      trustTier: 'community',
      reason: `no catálogo, mas instalado de origem "${input.origin}"`,
    };
  }

  if (inCatalog && !registryHostAllowed(input.resolvedUrl ?? '', input.trustedRegistries)) {
    return {
      trustTier: 'community',
      reason: 'no catálogo, mas registry de origem fora de cli.trustedRegistries',
    };
  }

  return { trustTier: 'community', reason: 'fora do catálogo oficial' };
}
