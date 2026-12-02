export interface SkillCatalogItem {
  readonly name: string;
  readonly version: string;
  readonly category: 'Produtividade' | 'Qualidade' | 'Arquitetura' | 'Segurança';
  readonly summary: string;
  readonly installedByDefault: boolean;
  readonly defaultScope: 'local' | 'global';
}

export const SKILL_CATALOG: readonly SkillCatalogItem[] = [
  {
    name: 'git-commit',
    version: '1.4.0',
    category: 'Produtividade',
    summary: 'Gera mensagens Conventional Commits semânticas a partir do git diff',
    installedByDefault: true,
    defaultScope: 'global',
  },
  {
    name: 'pr-review',
    version: '2.1.0',
    category: 'Qualidade',
    summary: 'Revisa Pull Requests checando segurança, contratos funcionais e testes',
    installedByDefault: true,
    defaultScope: 'local',
  },
  {
    name: 'spec-writer',
    version: '1.0.2',
    category: 'Arquitetura',
    summary: 'Transforma requisitos em especificações Markdown e diagramas Mermaid',
    installedByDefault: false,
    defaultScope: 'local',
  },
  {
    name: 'cve-guardian',
    version: '3.0.1',
    category: 'Segurança',
    summary: 'Audita dependências NPM e sugere atualizações sem breaking changes',
    installedByDefault: false,
    defaultScope: 'global',
  },
];
