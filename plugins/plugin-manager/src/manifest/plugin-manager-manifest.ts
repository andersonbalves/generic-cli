import { CURRENT_API_VERSION, defineCommand, definePlugin } from '@generic-cli/api';

export const pluginManagerManifest = definePlugin({
  id: '@generic-cli/plugin-manager',
  name: 'Official Plugin Marketplace',
  version: '1.0.0',
  apiVersion: CURRENT_API_VERSION,
  description: 'Marketplace de plugins oficiais e configuração de módulos NPM externos.',
  commands: [
    defineCommand({
      path: ['install', 'plugin'],
      summary: 'Abre o Marketplace Oficial na TUI ou configura um módulo NPM por nome',
      examples: [
        'generic-cli install plugin',
        'generic-cli install plugin @generic-cli/plugin-spec-driven',
        'generic-cli install plugin @foo/custom-plugin --trust',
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
          description: 'Confirma instalação de módulo NPM não-oficial',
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
      path: ['list', 'plugin'],
      summary: 'Lista o Marketplace Oficial e os módulos NPM instalados pelo usuário',
      examples: ['generic-cli list plugin', 'generic-cli list plugin --json'],
      loadHeadless: () => import('../commands/list-plugins.js'),
    }),
  ],
});
