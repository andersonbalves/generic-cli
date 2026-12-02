export interface OfficialMarketplaceEntry {
  readonly packageName: string;
  readonly version: string;
  readonly category: string;
  readonly summary: string;
  readonly preinstalled: boolean;
}

/**
 * Curated Official Marketplace of optional `@generic-cli/*` CLI plugins.
 * Note: `@generic-cli/plugin-manager` itself is a standard platform package in `packages/`,
 * so only optional feature/domain CLI plugins appear here.
 */
export const OFFICIAL_MARKETPLACE: readonly OfficialMarketplaceEntry[] = [
  {
    packageName: '@generic-cli/plugin-skills',
    version: '1.0.0',
    category: 'SkillFlow',
    summary: 'Gerenciamento de skills para agentes de IA (pré-instalado)',
    preinstalled: true,
  },
  {
    packageName: '@generic-cli/plugin-agent-assets',
    version: '1.0.0',
    category: 'SkillFlow',
    summary: 'Gerenciamento de plugins e MCPs de agentes de IA (domínio de negócio)',
    preinstalled: false,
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
