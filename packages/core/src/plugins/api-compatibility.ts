import { CURRENT_API_VERSION, type TrustTier } from '@generic-cli/api';

export type ApiCompatibilityStatus =
  | { readonly state: 'ACTIVE' }
  | { readonly state: 'DEPRECATED'; readonly sunsetDate: string; readonly notice: string }
  | { readonly state: 'UNSUPPORTED'; readonly reason: string };

const DEPRECATION_SUNSET = '2027-06-01';

/**
 * Compatibility matrix. Trust is NOT part of compatibility: it comes from the
 * official catalog + install origin (`trust.ts`), never from the plugin id.
 */
export function checkApiVersion(apiVersion: number): ApiCompatibilityStatus {
  if (apiVersion === CURRENT_API_VERSION) {
    return { state: 'ACTIVE' };
  }
  if (apiVersion === 2) {
    return {
      state: 'DEPRECATED',
      sunsetDate: DEPRECATION_SUNSET,
      notice:
        'Plugin utiliza apiVersion 2 (depreciada, sunset em ' +
        DEPRECATION_SUNSET +
        '). Atualize para a apiVersion ' +
        CURRENT_API_VERSION +
        '.',
    };
  }
  if (apiVersion === 1) {
    return {
      state: 'DEPRECATED',
      sunsetDate: DEPRECATION_SUNSET,
      notice:
        'Plugin utiliza apiVersion 1 (depreciada, sunset em ' +
        DEPRECATION_SUNSET +
        '). Atualize para a apiVersion ' +
        CURRENT_API_VERSION +
        '.',
    };
  }
  return {
    state: 'UNSUPPORTED',
    reason: `apiVersion ${apiVersion} não é suportada (suportadas: ${CURRENT_API_VERSION} [ativa], 2 e 1 [depreciadas]).`,
  };
}
