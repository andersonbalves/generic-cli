import { CURRENT_API_VERSION, tuiWhenInteractive } from '@generic-cli/api';
import { definePlatformModule } from '@generic-cli/platform-api';

/**
 * PlatformModule dono da raiz reservada `config`. O manifesto é puro
 * (Estágio 1): handlers e views entram só via import() dinâmico.
 */
export const configManagerManifest = definePlatformModule({
  id: '@generic-cli/config-manager',
  name: 'CLI Config Manager',
  version: '1.0.0',
  apiVersion: CURRENT_API_VERSION,
  description:
    'Módulo padrão da plataforma para gerenciar ~/.generic-cli/config.yaml, temas, registro de addons e concessão de permissões.',
  commands: [
    {
      path: ['config'],
      summary:
        'Gerencia preferências da CLI (~/.generic-cli/config.yaml) e temas customizados',
      description:
        'Gerencia configurações da CLI em ~/.generic-cli/config.yaml e descobre temas em ~/.generic-cli/themes/*.yaml, preservando raízes YAML por nome de addon.',
      resolveMode: tuiWhenInteractive(),
      loadHeadless: () => import('../commands/config-show.js'),
      loadTui: () => import('../tui/ConfigManagerView.js'),
    },
    {
      path: ['config', 'show'],
      summary: 'Exibe as configurações atuais da CLI e diretórios (~/.generic-cli/)',
      loadHeadless: () => import('../commands/config-show.js'),
    },
    {
      path: ['config', 'get'],
      summary: 'Lê o valor de uma chave de configuração da CLI',
      args: [
        {
          name: 'key',
          description: 'Chave (theme, allowAddonInstall, allowCommunityAddons, telemetryEnabled, showFarewell, trustedRegistries, installedAddons)',
          required: true,
        },
      ],
      loadHeadless: () => import('../commands/config-get.js'),
    },
    {
      path: ['config', 'set'],
      summary: 'Atualiza uma preferência da CLI em ~/.generic-cli/config.yaml',
      args: [
        { name: 'key', description: 'Chave (theme, allowAddonInstall, allowCommunityAddons, telemetryEnabled, showFarewell)', required: true },
        { name: 'value', description: 'Novo valor (ex: dracula, true, false)', required: true },
      ],
      loadHeadless: () => import('../commands/config-set.js'),
    },
    {
      path: ['config', 'addon-enable'],
      summary: 'Ativa um addon instalado em ~/.generic-cli/config.yaml',
      args: [{ name: 'packageName', description: 'Nome do pacote do addon', required: true }],
      loadHeadless: () => import('../commands/config-addon-toggle.js').then((m) => ({ execute: m.executeEnable })),
    },
    {
      path: ['config', 'addon-disable'],
      summary: 'Desativa um addon instalado sem removê-lo',
      args: [{ name: 'packageName', description: 'Nome do pacote do addon', required: true }],
      loadHeadless: () => import('../commands/config-addon-toggle.js').then((m) => ({ execute: m.executeDisable })),
    },
    {
      path: ['config', 'addon-permissions'],
      summary: 'Lista ou ajusta as permissões concedidas a um addon instalado',
      description:
        'Sem flags lista a concessão atual; com --grant-auth/--revoke-auth ajusta a capacidade de auth (vale no próximo boot).',
      args: [{ name: 'packageName', description: 'Nome do pacote do addon', required: true }],
      options: [
        {
          flags: '--grant-auth',
          name: 'grantAuth',
          description: 'Concede a capacidade auth ao addon',
          defaultValue: false,
        },
        {
          flags: '--revoke-auth',
          name: 'revokeAuth',
          description: 'Revoga a capacidade auth do addon',
          defaultValue: false,
        },
      ],
      loadHeadless: () => import('../commands/config-addon-permissions.js'),
    },
    {
      path: ['config', 'addon', 'show'],
      summary: 'Exibe as configurações efetivas e campos declarados de um addon',
      args: [{ name: 'addonId', description: 'ID do addon (ex: @generic-cli/addon-skills)', required: true }],
      loadHeadless: () => import('../commands/config-addon.js').then((m) => ({ execute: m.executeShow })),
    },
    {
      path: ['config', 'addon', 'get'],
      summary: 'Lê o valor efetivo de um campo de configuração de um addon',
      args: [
        { name: 'addonId', description: 'ID do addon', required: true },
        { name: 'key', description: 'Nome do campo declarado em configFields', required: true },
      ],
      loadHeadless: () => import('../commands/config-addon.js').then((m) => ({ execute: m.executeGet })),
    },
    {
      path: ['config', 'addon', 'set'],
      summary: 'Define um campo de configuração de um addon (segredos vão para secrets.yaml 0600)',
      args: [
        { name: 'addonId', description: 'ID do addon', required: true },
        { name: 'key', description: 'Nome do campo declarado em configFields', required: true },
        { name: 'value', description: 'Valor a salvar (validado contra configFields)', required: true },
      ],
      loadHeadless: () => import('../commands/config-addon.js').then((m) => ({ execute: m.executeSet })),
    },
    {
      path: ['config', 'reset'],
      summary: 'Restaura as preferências globais da CLI para os valores padrão',
      loadHeadless: () => import('../commands/config-reset.js'),
    },
  ],
});
