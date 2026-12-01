import { CURRENT_API_VERSION, type TrustTier } from '@generic-cli/api';

const OFFICIAL_SCOPE_PREFIXES = ['@generic-cli/'] as const;

export type ApiCompatibilityStatus =
  | { readonly state: 'ACTIVE' }
  | { readonly state: 'DEPRECATED'; readonly sunsetDate: string; readonly notice: string }
  | { readonly state: 'UNSUPPORTED'; readonly reason: string };

export function checkApiVersion(apiVersion: number): ApiCompatibilityStatus {
  if (apiVersion === CURRENT_API_VERSION) {
    return { state: 'ACTIVE' };
  }
  if (apiVersion === 1) {
    return {
      state: 'DEPRECATED',
      sunsetDate: '2027-06-01',
      notice:
        'Plugin utiliza apiVersion 1 (depreciada, sunset em 2027-06-01). Atualize para apiVersion 2.',
    };
  }
  return {
    state: 'UNSUPPORTED',
    reason: `apiVersion ${apiVersion} não é suportada (suportadas: 2 [ativa], 1 [depreciada]).`,
  };
}

export function inferTrustTier(pluginId: string): TrustTier {
  const isOfficial = OFFICIAL_SCOPE_PREFIXES.some((prefix) =>
    pluginId.startsWith(prefix),
  );
  return isOfficial ? 'official' : 'community';
}
