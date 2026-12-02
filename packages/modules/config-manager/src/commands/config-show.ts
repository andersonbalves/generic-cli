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
  readonly addons: Readonly<Record<string, unknown>>;
}

export function execute(
  ctx: PlatformContext,
): Result<HeadlessOutput<ConfigSummaryData>, CliError> {
  const settings = ctx.platform.settings;
  const availableThemes = settings.listAvailableThemeNames();
  const addonRoots = settings.getAllAddonRootSettings();
  const cliSettings = settings.getCliSettings();

  const payload: ConfigSummaryData = {
    configPath: settings.getConfigPath(),
    themesDir: settings.getThemesDir(),
    availableThemes,
    cli: cliSettings,
    trustedRegistries: cliSettings.trustedRegistries,
    addons: addonRoots,
  };

  return ok({
    data: payload,
    message: [
      `Arquivo de configuração: ${settings.getConfigPath()}`,
      `Temas customizados:      ${settings.getThemesDir()}/*.yaml`,
      `Temas disponíveis:       ${availableThemes.join(', ')}`,
      `Registries confiáveis:   ${cliSettings.trustedRegistries.length > 0 ? cliSettings.trustedRegistries.join(', ') : '(qualquer registry para addons do catálogo)'}`,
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
          key: 'allowAddonInstall',
          value: cliSettings.allowAddonInstall,
          description: 'Permite instalar novos addons (Marketplace / npm)',
        },
        {
          key: 'allowCommunityAddons',
          value: cliSettings.allowCommunityAddons,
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
          description: 'Hosts de registry aptos a certificar addons oficiais',
        },
        {
          key: 'installedAddons',
          value: cliSettings.installedAddons
            .map((p) => `${p.packageName}${p.enabled ? '' : ' (inativo)'}`)
            .join(', '),
          description: 'Addons registrados na CLI (built-ins vêm do catálogo)',
        },
      ],
    },
  });
}
