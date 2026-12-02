import {
  type CliError,
  type HeadlessOutput,
  type Result,
  ok,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';

export interface ConfigSummaryData {
  readonly configPath: string;
  readonly themesDir: string;
  readonly availableThemes: readonly string[];
  readonly cli: unknown;
  readonly trustedRegistries: readonly string[];
  readonly plugins: Readonly<Record<string, unknown>>;
}

export function execute(
  ctx: PlatformContext,
): Result<HeadlessOutput<ConfigSummaryData>, CliError> {
  const settings = ctx.platform.settings;
  const availableThemes = settings.listAvailableThemeNames();
  const pluginRoots = settings.getAllPluginRootSettings();
  const cliSettings = settings.getCliSettings();

  const payload: ConfigSummaryData = {
    configPath: settings.getConfigPath(),
    themesDir: settings.getThemesDir(),
    availableThemes,
    cli: cliSettings,
    trustedRegistries: cliSettings.trustedRegistries,
    plugins: pluginRoots,
  };

  return ok({
    data: payload,
    message: [
      `Arquivo de configuração: ${settings.getConfigPath()}`,
      `Temas customizados:      ${settings.getThemesDir()}/*.yaml`,
      `Temas disponíveis:       ${availableThemes.join(', ')}`,
      `Registries confiáveis:   ${cliSettings.trustedRegistries.length > 0 ? cliSettings.trustedRegistries.join(', ') : '(qualquer registry para plugins do catálogo)'}`,
    ].join('\n'),
    table: {
      columns: [
        { key: 'key', header: 'Chave (cli.*)' },
        { key: 'value', header: 'Valor Atual' },
        { key: 'description', header: 'Descrição' },
      ],
      rows: [
        {
          key: 'theme',
          value: cliSettings.theme,
          description: 'Tema padrão (preset ou nome em ~/.generic-cli/themes/*.yaml)',
        },
        {
          key: 'allowPluginInstall',
          value: cliSettings.allowPluginInstall,
          description: 'Permite instalar novos plugins (Marketplace / npm)',
        },
        {
          key: 'allowCommunityPlugins',
          value: cliSettings.allowCommunityPlugins,
          description: 'Permite módulos npm não-oficiais',
        },
        {
          key: 'telemetryEnabled',
          value: cliSettings.telemetryEnabled,
          description: 'Habilita coleta de telemetria em fila e eventos imediatos',
        },
        {
          key: 'showFarewell',
          value: cliSettings.showFarewell,
          description: 'Exibe splash de despedida quando a CLI finaliza sem erros',
        },
        {
          key: 'trustedRegistries',
          value: cliSettings.trustedRegistries.join(', ') || '(qualquer)',
          description: 'Hosts de registry aptos a certificar plugins oficiais',
        },
        {
          key: 'installedPlugins',
          value: cliSettings.installedPlugins
            .map((p) => `${p.packageName}${p.enabled ? '' : ' (inativo)'}`)
            .join(', '),
          description: 'Plugins registrados na CLI (built-ins vêm do catálogo)',
        },
      ],
    },
  });
}
