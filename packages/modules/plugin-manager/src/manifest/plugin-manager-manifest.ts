import { CURRENT_API_VERSION, defineCommand, definePlugin } from '@generic-cli/api';

export const pluginManagerManifest = definePlugin({
  id: '@generic-cli/plugin-manager',
  name: 'CLI Plugin Platform Manager',
  version: '1.0.0',
  apiVersion: CURRENT_API_VERSION,
  description:
    'Módulo padrão da plataforma para gerenciar cli-plugins (Marketplace Oficial, módulos NPM externos e init cli-plugin).',
  commands: [
    defineCommand({
      path: ['init', 'cli-plugin'],
      summary:
        'Gera o scaffold completo de um novo plugin para a CLI (Wizard TUI interativo ou headless)',
      examples: [
        'generic-cli init cli-plugin',
        'generic-cli init cli-plugin @meu-time/plugin-deploy --command "deploy service" --dir ./plugins/deploy',
        'generic-cli init cli-plugin @meu-time/plugin-audit --headless-only --json',
      ],
      args: [
        {
          name: 'packageName',
          description:
            'Nome do pacote NPM do novo cli-plugin (se omitido em TTY, abre Wizard interativo)',
          required: false,
        },
      ],
      options: [
        {
          flags: '-p, --package <packageName>',
          name: 'package',
          description: 'Nome do pacote NPM (alternativa ao argumento posicional)',
        },
        {
          flags: '-n, --name <displayName>',
          name: 'name',
          description: 'Nome amigável de exibição do plugin',
        },
        {
          flags: '-d, --description <text>',
          name: 'description',
          description: 'Descrição curta do plugin',
        },
        {
          flags: '-c, --command <commandPath>',
          name: 'command',
          description: 'Caminho do comando inicial gerado (ex: "deploy service")',
        },
        {
          flags: '--dir <targetDir>',
          name: 'dir',
          description: 'Diretório onde o scaffold será criado',
        },
        {
          flags: '--headless-only',
          name: 'headlessOnly',
          description: 'Gera cli-plugin puramente headless (sem dependência de React/Ink)',
          defaultValue: false,
        },
        {
          flags: '-f, --force',
          name: 'force',
          description: 'Sobrescreve arquivos caso o diretório já contenha um package.json',
          defaultValue: false,
        },
      ],
      resolveMode: (input, env) => {
        const hasPkg = Boolean(input.args['packageName'] || input.options['package']);
        if (!hasPkg && env.isTTY && !env.isCI && !env.forceNoTui && !env.jsonOutput) {
          return 'tui';
        }
        return 'headless';
      },
      loadHeadless: () => import('../commands/init-cli-plugin.js'),
      loadTui: () => import('../tui/InitCliPluginWizardView.js'),
    }),
    defineCommand({
      path: ['install', 'cli-plugin'],
      summary: 'Abre o Marketplace Oficial de cli-plugins na TUI ou configura módulo NPM',
      examples: [
        'generic-cli install cli-plugin',
        'generic-cli install cli-plugin @generic-cli/plugin-spec-driven',
        'generic-cli install cli-plugin @foo/custom-plugin --trust',
      ],
      args: [
        {
          name: 'packageName',
          description: 'ID do Marketplace Oficial ou nome do módulo NPM não-oficial',
          required: false,
        },
      ],
      options: [
        {
          flags: '--trust',
          name: 'trust',
          description: 'Confirma instalação de módulo NPM não-oficial para a CLI',
          defaultValue: false,
        },
      ],
      resolveMode: (input, env) => {
        const hasPkg = Boolean(input.args['packageName']);
        if (!hasPkg && env.isTTY && !env.isCI && !env.forceNoTui && !env.jsonOutput) {
          return 'tui';
        }
        return 'headless';
      },
      loadHeadless: () => import('../commands/install-plugin.js'),
      loadTui: () => import('../tui/InstallPluginView.js'),
    }),
    defineCommand({
      path: ['list', 'cli-plugin'],
      summary: 'Lista o Marketplace Oficial da CLI e os módulos NPM instalados',
      examples: ['generic-cli list cli-plugin', 'generic-cli list cli-plugin --json'],
      loadHeadless: () => import('../commands/list-plugins.js'),
    }),
  ],
});
