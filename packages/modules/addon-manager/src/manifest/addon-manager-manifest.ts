import { CURRENT_API_VERSION } from '@generic-cli/api';
import { definePlatformModule } from '@generic-cli/platform-api';

/**
 * PlatformModule (privileged context). Registered by the host CLI itself.
 * Stage 1 pure manifest: no heavy imports at the top — only lazy `import()`.
 */
export const addonManagerManifest = definePlatformModule({
  id: '@generic-cli/addon-manager',
  name: 'CLI Addon Platform Manager',
  version: '1.0.0',
  apiVersion: CURRENT_API_VERSION,
  description:
    'Módulo padrão da plataforma para gerenciar addons (Marketplace Oficial, módulos npm externos e init addon).',
  commands: [
    ({
      path: ['init', 'addon'],
      summary:
        'Gera o scaffold completo de um novo addon para a CLI (Wizard TUI interativo ou headless)',
      examples: [
        'generic-cli init addon',
        'generic-cli init addon @meu-time/addon-deploy --command "deploy service" --dir ./addons/deploy',
        'generic-cli init addon @meu-time/addon-audit --headless-only --json',
      ],
      args: [
        {
          name: 'packageName',
          description:
            'Nome do pacote npm do novo addon (se omitido em TTY, abre Wizard interativo)',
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
          description: 'Nome amigável de exibição do addon',
        },
        {
          flags: '-d, --description <text>',
          name: 'description',
          description: 'Descrição curta do addon',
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
          description: 'Gera addon puramente headless (sem dependência de React/Ink)',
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
      loadHeadless: () => import('../commands/init-addon.js'),
      loadTui: () => import('../tui/InitAddonWizardView.js'),
    }),
    ({
      path: ['install', 'addon'],
      summary: 'Instala de verdade via npm (registry ou .tgz) e registra o addon na CLI',
      examples: [
        'generic-cli install addon',
        'generic-cli install addon @generic-cli/addon-spec-driven',
        'generic-cli install addon @acme/custom-addon --trust',
        'generic-cli install addon ./dist/acme-x-1.2.0.tgz --trust',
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
      loadHeadless: () => import('../commands/install-addon.js'),
      loadTui: () => import('../tui/InstallAddonView.js'),
    }),
    ({
      path: ['uninstall', 'addon'],
      summary: 'Remove um addon do addon home (npm) e do registro da CLI',
      examples: ['generic-cli uninstall addon @acme/addon-x'],
      args: [
        { name: 'packageName', description: 'Nome do pacote npm do addon', required: true },
      ],
      loadHeadless: () => import('../commands/uninstall-addon.js'),
    }),
    ({
      path: ['update', 'addon'],
      summary: 'Atualiza addons para a versão mais recente do registry',
      examples: [
        'generic-cli update addon',
        'generic-cli update addon @acme/addon-x',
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
      loadHeadless: () => import('../commands/update-addon.js'),
    }),
    ({
      path: ['list', 'addon'],
      summary: 'Lista o catálogo oficial da CLI e os módulos npm instalados',
      examples: ['generic-cli list addon', 'generic-cli list addon --json'],
      loadHeadless: () => import('../commands/list-addons.js'),
    }),
  ],
});

/** Type-compat alias for hosts that store modules and addons together. */
export const addonManagerModule = addonManagerManifest;
