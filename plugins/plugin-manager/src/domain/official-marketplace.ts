export interface OfficialMarketplaceEntry {
  readonly packageName: string;
  readonly version: string;
  readonly category: string;
  readonly summary: string;
  readonly preinstalled: boolean;
}

/**
 * Curated Official Marketplace: lists exclusively whitelisted `@generic-cli/*` plugins.
 * Unofficial plugins are installed directly via their NPM module name (`@scope/pkg`).
 */
export const OFFICIAL_MARKETPLACE: readonly OfficialMarketplaceEntry[] = [
  {
    packageName: '@generic-cli/plugin-skills',
    version: '1.0.0',
    category: 'Assets & IA',
    summary: 'Gerenciamento de skills para agentes de IA (pré-instalado)',
    preinstalled: true,
  },
  {
    packageName: '@generic-cli/plugin-manager',
    version: '1.0.0',
    category: 'Core Marketplace',
    summary: 'Marketplace oficial e instalador de módulos NPM da CLI (pré-instalado)',
    preinstalled: true,
  },
  {
    packageName: '@generic-cli/plugin-spec-driven',
    version: '1.2.0',
    category: 'Engenharia',
    summary: 'Geração e validação de especificações técnicas orientadas a contratos',
    preinstalled: false,
  },
  {
    packageName: '@generic-cli/plugin-observability',
    version: '1.1.0',
    category: 'SRE & Telemetria',
    summary: 'Inspeção de métricas locais, diagnósticos e trilhas de auditoria',
    preinstalled: false,
  },
];
