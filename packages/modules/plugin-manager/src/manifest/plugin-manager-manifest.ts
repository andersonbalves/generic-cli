import { CURRENT_API_VERSION } from '@generic-cli/api';
import { definePlatformModule } from '@generic-cli/platform-api';

/**
 * PlatformModule (privileged context). Registered by the host CLI itself.
 * Stage 1 pure manifest: no heavy imports at the top — only lazy `import()`.
 */
export const pluginManagerManifest = definePlatformModule({
  id: '@generic-cli/plugin-manager',
  name: 'CLI Plugin Platform Manager',
  version: '1.0.0',
  apiVersion: CURRENT_API_VERSION,
  description:
    'Módulo padrão da plataforma para gerenciar cli-plugins (Marketplace Oficial, módulos npm externos e init cli-plugin).',
  commands: [
    ({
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
            'Nome do pacote npm do novo cli-plugin (se omitido em TTY, abre Wizard interativo)',
          required: false,
        },
      ],
      options: [
        {
          flags: '-p, --package <packageName>',
          name: 'package',
          description: 'Nome do pacote npm (alternativa ao argumento posicional)',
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
    ({
      path: ['install', 'cli-plugin'],
      summary: 'Instala de verdade via npm (registry ou .tgz) e registra o plugin na CLI',
      examples: [
        'generic-cli install cli-plugin',
        'generic-cli install cli-plugin @generic-cli/plugin-spec-driven',
        'generic-cli install cli-plugin @acme/custom-plugin --trust',
        'generic-cli install cli-plugin ./dist/acme-x-1.2.0.tgz --trust',
      ],
      args: [
        {
          name: 'packageName',
          description: 'ID do catálogo oficial, spec npm (@escopo/nome[@versão]) ou .tgz local',
          required: false,
        },
      ],
      options: [
        {
          flags: '--trust',
          name: 'trust',
          description: 'Confirma a instalação de um módulo npm não-oficial (community)',
          defaultValue: false,
        },
        {
          flags: '--registry <url>',
          name: 'registry',
          description: 'Sobrescreve o registry npm para esta instalação (ex.: Verdaccio local)',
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
    ({
      path: ['uninstall', 'cli-plugin'],
      summary: 'Remove um cli-plugin do plugin home (npm) e do registro da CLI',
      examples: ['generic-cli uninstall cli-plugin @acme/plugin-x'],
      args: [
        { name: 'packageName', description: 'Nome do pacote npm do cli-plugin', required: true },
      ],
      loadHeadless: () => import('../commands/uninstall-plugin.js'),
    }),
    ({
      path: ['update', 'cli-plugin'],
      summary: 'Atualiza cli-plugins para a versão mais recente do registry',
      examples: [
        'generic-cli update cli-plugin',
        'generic-cli update cli-plugin @acme/plugin-x',
      ],
      args: [
        { name: 'packageName', description: 'Pacote específico (opcional; padrão: todos)', required: false },
      ],
      options: [
        {
          flags: '--registry <url>',
          name: 'registry',
          description: 'Sobrescreve o registry npm para esta atualização',
        },
      ],
      loadHeadless: () => import('../commands/update-plugin.js'),
    }),
    ({
      path: ['list', 'cli-plugin'],
      summary: 'Lista o catálogo oficial da CLI e os módulos npm instalados',
      examples: ['generic-cli list cli-plugin', 'generic-cli list cli-plugin --json'],
      loadHeadless: () => import('../commands/list-plugins.js'),
    }),
  ],
});

/** Type-compat alias for hosts that store modules and plugins together. */
export const pluginManagerModule = pluginManagerManifest;
