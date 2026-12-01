import { CliError } from '@generic-cli/api';
import { type CoreRuntime, EDITABLE_CLI_SETTING_KEYS } from '@generic-cli/core';
import type { Command } from 'commander';
import {
  type OutputStreams,
  writeHeadlessError,
  writeHeadlessSuccess,
} from '../../commander/headless-formatter.js';

export interface ConfigCommandRegistrationContext {
  readonly program: Command;
  readonly runtime: CoreRuntime;
  readonly streams: OutputStreams;
  readonly env: NodeJS.ProcessEnv;
  readonly isTTYOverride?: boolean;
  readonly getGlobalFlags: () => {
    readonly json?: boolean;
    readonly tui?: boolean;
    readonly simulateTui?: boolean;
    readonly theme?: string;
  };
  readonly onResult: (exitCode: number, mode: 'headless' | 'tui') => void;
}

function renderConfigSummary(
  runtime: CoreRuntime,
  jsonMode: boolean,
  streams: OutputStreams,
): void {
  const settings = runtime.configStore.getCliSettings();
  const availableThemes = runtime.configStore.listAvailableThemeNames();
  const pluginRoots = runtime.configStore.getAllPluginRootSettings();

  const payload = {
    configPath: runtime.configStore.configPath,
    themesDir: runtime.configStore.themesDir,
    availableThemes,
    cli: settings,
    plugins: pluginRoots,
  };

  writeHeadlessSuccess(
    {
      data: payload,
      message: [
        `Arquivo de configuração: ${runtime.configStore.configPath}`,
        `Temas customizados:      ${runtime.configStore.themesDir}/*.yaml`,
        `Temas disponíveis:       ${availableThemes.join(', ')}`,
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
            value: settings.theme,
            description: 'Tema padrão (preset ou nome em ~/.generic-cli/themes/*.yaml)',
          },
          {
            key: 'allowPluginInstall',
            value: settings.allowPluginInstall,
            description: 'Permite instalar novos plugins (Marketplace / NPM)',
          },
          {
            key: 'allowCommunityPlugins',
            value: settings.allowCommunityPlugins,
            description: 'Permite módulos NPM não-oficiais',
          },
          {
            key: 'telemetryEnabled',
            value: settings.telemetryEnabled,
            description: 'Habilita coleta de telemetria em fila e eventos imediatos',
          },
          {
            key: 'showFarewell',
            value: settings.showFarewell,
            description: 'Exibe splash de despedida quando a CLI finaliza sem erros',
          },
          {
            key: 'installedPlugins',
            value: settings.installedPlugins
              .map((p) => `${p.packageName}${p.enabled ? '' : ' (inativo)'}`)
              .join(', '),
            description: 'Plugins configurados na CLI',
          },
        ],
      },
    },
    jsonMode,
    streams,
  );
}

export function registerConfigCommands(regCtx: ConfigCommandRegistrationContext): void {
  const { program, runtime, streams, env, isTTYOverride, getGlobalFlags, onResult } =
    regCtx;

  const configCmd = program
    .command('config')
    .summary('Gerencia preferências da CLI (~/.generic-cli/config.yaml) e temas customizados')
    .description(
      'Gerencia configurações da CLI em ~/.generic-cli/config.yaml e descobre temas em ~/.generic-cli/themes/*.yaml, preservando raízes YAML por nome de plugin.',
    );

  configCmd.action(async () => {
    const globalOpts = getGlobalFlags();
    const effectiveTTY =
      Boolean(globalOpts.simulateTui) || (isTTYOverride ?? Boolean(process.stdout.isTTY));
    const isCI = env['CI'] === 'true' || env['CI'] === '1';

    if (effectiveTTY && globalOpts.tui !== false && !globalOpts.json && !isCI) {
      const { launchConfigManagerTui } = await import('../../tui/tui-launcher.js');
      const code = await launchConfigManagerTui(runtime, {
        themeSpecifier: globalOpts.theme,
        simulateSnapshot: Boolean(globalOpts.simulateTui),
        writeStdout: streams.stdout,
      });
      onResult(code, 'tui');
    } else {
      renderConfigSummary(runtime, Boolean(globalOpts.json), streams);
      onResult(0, 'headless');
    }
  });

  configCmd
    .command('show')
    .summary('Exibe as configurações atuais da CLI e diretórios (~/.generic-cli/)')
    .action(() => {
      const globalOpts = getGlobalFlags();
      renderConfigSummary(runtime, Boolean(globalOpts.json), streams);
      onResult(0, 'headless');
    });

  configCmd
    .command('get')
    .summary('Lê o valor de uma chave de configuração da CLI')
    .argument(
      '<key>',
      `Chave (${[...EDITABLE_CLI_SETTING_KEYS, 'installedPlugins'].join(', ')})`,
    )
    .action((key: string) => {
      const globalOpts = getGlobalFlags();
      const settings = runtime.configStore.getCliSettings();

      if (!(key in settings)) {
        writeHeadlessError(
          CliError.validation(
            'UNKNOWN_CONFIG_KEY',
            `Chave "${key}" não encontrada em cli.*.`,
            {
              hint: `Chaves válidas: ${Object.keys(settings).join(', ')}`,
            },
          ),
          Boolean(globalOpts.json),
          streams,
        );
        onResult(2, 'headless');
        return;
      }

      const value = settings[key as keyof typeof settings];
      writeHeadlessSuccess(
        {
          data: { key, value },
          message:
            typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value),
        },
        Boolean(globalOpts.json),
        streams,
      );
      onResult(0, 'headless');
    });

  configCmd
    .command('set')
    .summary('Atualiza uma preferência da CLI em ~/.generic-cli/config.yaml')
    .argument('<key>', `Chave (${EDITABLE_CLI_SETTING_KEYS.join(', ')})`)
    .argument('<value>', 'Novo valor (ex: dracula, true, false)')
    .action((key: string, value: string) => {
      const globalOpts = getGlobalFlags();
      const res = runtime.configStore.setCliSetting(key, value);

      if (res.isErr()) {
        writeHeadlessError(res.error, Boolean(globalOpts.json), streams);
        onResult(res.error.exitCode, 'headless');
        return;
      }

      writeHeadlessSuccess(
        {
          data: { key, cli: res.value, configPath: runtime.configStore.configPath },
          message: `✔ Configuração "cli.${key}" atualizada para "${value}" em ${runtime.configStore.configPath}.`,
        },
        Boolean(globalOpts.json),
        streams,
      );
      onResult(0, 'headless');
    });

  configCmd
    .command('plugin-enable')
    .summary('Ativa um plugin instalado em ~/.generic-cli/config.yaml')
    .argument('<packageName>', 'Nome do pacote do plugin')
    .action((packageName: string) => {
      const globalOpts = getGlobalFlags();
      const res = runtime.configStore.toggleInstalledPlugin(packageName, true);
      if (res.isErr()) {
        writeHeadlessError(res.error, Boolean(globalOpts.json), streams);
        onResult(res.error.exitCode, 'headless');
        return;
      }
      writeHeadlessSuccess(
        {
          data: { packageName, enabled: true },
          message: `✔ Plugin "${packageName}" ativado em ${runtime.configStore.configPath}.`,
        },
        Boolean(globalOpts.json),
        streams,
      );
      onResult(0, 'headless');
    });

  configCmd
    .command('plugin-disable')
    .summary('Desativa um plugin instalado sem removê-lo')
    .argument('<packageName>', 'Nome do pacote do plugin')
    .action((packageName: string) => {
      const globalOpts = getGlobalFlags();
      const res = runtime.configStore.toggleInstalledPlugin(packageName, false);
      if (res.isErr()) {
        writeHeadlessError(res.error, Boolean(globalOpts.json), streams);
        onResult(res.error.exitCode, 'headless');
        return;
      }
      writeHeadlessSuccess(
        {
          data: { packageName, enabled: false },
          message: `✔ Plugin "${packageName}" desativado em ${runtime.configStore.configPath}.`,
        },
        Boolean(globalOpts.json),
        streams,
      );
      onResult(0, 'headless');
    });

  configCmd
    .command('reset')
    .summary('Restaura as preferências globais da CLI para os valores padrão')
    .action(() => {
      const globalOpts = getGlobalFlags();
      const res = runtime.configStore.resetCliSettings();
      if (res.isErr()) {
        writeHeadlessError(res.error, Boolean(globalOpts.json), streams);
        onResult(res.error.exitCode, 'headless');
        return;
      }
      writeHeadlessSuccess(
        {
          data: res.value,
          message: `✔ Preferências da CLI restauradas aos padrões em ${runtime.configStore.configPath}.`,
        },
        Boolean(globalOpts.json),
        streams,
      );
      onResult(0, 'headless');
    });
}
