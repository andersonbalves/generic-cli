import type { CatalogEntry } from '@generic-cli/platform-api';

/**
 * Single source of truth for official plugins: whitelist (trust), marketplace
 * showcase and built-in list in one file, owned by the host CLI.
 *
 * Trust matching is done against the npm package `name` read by the host from
 * disk — never against the plugin-declared manifest id.
 */
export const OFFICIAL_CATALOG: readonly CatalogEntry[] = [
  {
    packageName: '@generic-cli/plugin-skills',
    label: 'SkillFlow Manager',
    category: 'SkillFlow',
    summary: 'Gerenciamento de skills para agentes de IA (built-in, pré-instalado)',
    builtin: true,
    preinstalled: true,
  },
  {
    packageName: '@generic-cli/plugin-agent-assets',
    label: 'Agent Assets',
    category: 'SkillFlow',
    summary: 'Gerenciamento de plugins e MCPs de agentes de IA (domínio de negócio)',
    builtin: false,
    preinstalled: false,
  },
  {
    packageName: '@generic-cli/plugin-spec-driven',
    label: 'Spec Driven',
    category: 'Engenharia',
    summary: 'Geração e validação de especificações técnicas orientadas a contratos',
    builtin: false,
    preinstalled: false,
  },
  {
    packageName: '@generic-cli/plugin-observability',
    label: 'Observability',
    category: 'SRE & Telemetria',
    summary: 'Inspeção de métricas locais, diagnósticos e trilhas de auditoria',
    builtin: false,
    preinstalled: false,
  },
];

/**
 * PlatformModules shipped with the CLI (privileged context). Not marketplace
 * items — they are part of the platform itself.
 */
export const BUILTIN_PLATFORM_MODULES: readonly string[] = [
  '@generic-cli/plugin-manager',
  '@generic-cli/config-manager',
];
