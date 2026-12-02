import { CURRENT_API_VERSION, defineCommand, definePlugin } from '@generic-cli/api';

export const skillsManifest = definePlugin({
  id: '@generic-cli/plugin-skills',
  name: 'SkillFlow Manager',
  version: '1.0.0',
  apiVersion: CURRENT_API_VERSION,
  description: 'Gerenciamento de skills para agentes de IA (listagem em árvore/tabela e instalação).',
  // Builtin plugin: the auth capability is auto-granted by the host policy.
  // Community installs would require user confirmation during install.
  permissions: {
    auth: true,
  },
  configFields: [
    {
      key: 'defaultScope',
      type: 'enum',
      choices: ['local', 'global'],
      defaultValue: 'local',
      description: 'Escopo padrão para instalação de novas skills',
    },
  ],
  commands: [
    defineCommand({
      path: ['install', 'skill'],
      summary: 'Instala skills no escopo local ou global (MultiSelect TUI ou headless)',
      examples: [
        'generic-cli install skill',
        'generic-cli install skill git-commit --scope global',
      ],
      args: [
        {
          name: 'skillName',
          description: 'Nome da skill (se omitido em terminal TTY, abre MultiSelect TUI)',
          required: false,
        },
      ],
      options: [
        {
          flags: '-s, --scope <scope>',
          name: 'scope',
          description: 'Escopo de instalação (local ou global)',
          defaultValue: 'local',
          choices: ['local', 'global'],
        },
        {
          flags: '-a, --agent <agent>',
          name: 'agent',
          description: 'Agente alvo (agy, claude ou cursor)',
          defaultValue: 'agy',
          choices: ['agy', 'claude', 'cursor'],
        },
      ],
      resolveMode: (input, env) => {
        const hasSkillArg = Boolean(input.args['skillName']);
        if (!hasSkillArg && env.isTTY && !env.isCI && !env.forceNoTui && !env.jsonOutput) {
          return 'tui';
        }
        return 'headless';
      },
      loadHeadless: () => import('../commands/install-skill.js'),
      loadTui: () => import('../tui/InstallSkillView.js'),
    }),
    defineCommand({
      path: ['list', 'skill'],
      summary: 'Lista as skills disponíveis por escopo (tabela ou TreeView interativa)',
      examples: [
        'generic-cli list skill',
        'generic-cli list skill --scope global --json',
        'generic-cli list skill --interactive',
      ],
      options: [
        {
          flags: '-s, --scope <scope>',
          name: 'scope',
          description: 'Filtrar por escopo (all, local ou global)',
          defaultValue: 'all',
          choices: ['all', 'local', 'global'],
        },
        {
          flags: '-i, --interactive',
          name: 'interactive',
          description: 'Abre explorador TUI (TreeView expansível com Space / Tabela)',
          defaultValue: false,
        },
      ],
      resolveMode: (input, env) =>
        Boolean(input.options['interactive']) && env.isTTY && !env.forceNoTui
          ? 'tui'
          : 'headless',
      loadHeadless: () => import('../commands/list-skills.js'),
      loadTui: () => import('../tui/ListSkillsView.js'),
    }),
  ],
});
