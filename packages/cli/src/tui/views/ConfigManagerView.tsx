import {
  Badge,
  KeyHintBar,
  Panel,
  Row,
  type SelectItem,
  SelectList,
  Stack,
  StatusAlert,
  Text,
  useTheme,
} from '@generic-cli/components';
import type { CoreRuntime } from '@generic-cli/core';
import React, { useState } from 'react';

type ConfigActionItem =
  | { readonly kind: 'cycle_theme' }
  | {
      readonly kind: 'toggle_bool';
      readonly key:
        | 'allowPluginInstall'
        | 'allowCommunityPlugins'
        | 'telemetryEnabled'
        | 'showFarewell';
    }
  | {
      readonly kind: 'toggle_plugin';
      readonly packageName: string;
      readonly currentEnabled: boolean;
    };

export function ConfigManagerView({
  runtime,
}: {
  readonly runtime: CoreRuntime;
}): React.ReactElement {
  const { cycleTheme } = useTheme();
  const [, setRevision] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const settings = runtime.configStore.getCliSettings();
  const availableThemes = runtime.configStore.listAvailableThemeNames();
  const pluginRootCount = Object.keys(
    runtime.configStore.getAllPluginRootSettings(),
  ).length;

  const handleAction = (action: ConfigActionItem) => {
    setErrorMessage(null);
    if (action.kind === 'cycle_theme') {
      const idx = availableThemes.indexOf(settings.theme);
      const nextTheme = availableThemes[(idx + 1) % availableThemes.length] ?? 'dark';
      const res = runtime.configStore.setCliSetting('theme', nextTheme);
      if (res.isOk()) {
        cycleTheme();
        setStatusMessage(`Tema padrão salvo em config.yaml: "${nextTheme}"`);
        setRevision((r) => r + 1);
      } else {
        setErrorMessage(res.error.message);
      }
      return;
    }

    if (action.kind === 'toggle_bool') {
      const nextVal = !settings[action.key];
      const res = runtime.configStore.setCliSetting(action.key, nextVal);
      if (res.isOk()) {
        setStatusMessage(`Preferência "${action.key}" atualizada para ${String(nextVal)}.`);
        setRevision((r) => r + 1);
      } else {
        setErrorMessage(res.error.message);
      }
      return;
    }

    if (action.kind === 'toggle_plugin') {
      const nextEnabled = !action.currentEnabled;
      const res = runtime.configStore.toggleInstalledPlugin(
        action.packageName,
        nextEnabled,
      );
      if (res.isOk()) {
        setStatusMessage(
          `Plugin "${action.packageName}" ${nextEnabled ? 'ativado' : 'desativado'} em config.yaml.`,
        );
        setRevision((r) => r + 1);
      } else {
        setErrorMessage(res.error.message);
      }
    }
  };

  const items: SelectItem<ConfigActionItem>[] = [
    {
      id: 'cli.theme',
      label: 'cli.theme',
      badge: settings.theme,
      badgeVariant: 'brand',
      description: `Alternar tema padrão (disponíveis: ${availableThemes.join(', ')})`,
      value: { kind: 'cycle_theme' },
    },
    {
      id: 'cli.allowPluginInstall',
      label: 'cli.allowPluginInstall',
      badge: settings.allowPluginInstall ? 'TRUE' : 'FALSE',
      badgeVariant: settings.allowPluginInstall ? 'success' : 'danger',
      description: 'Permitir instalar novos plugins (Marketplace / NPM)',
      value: { kind: 'toggle_bool', key: 'allowPluginInstall' },
    },
    {
      id: 'cli.allowCommunityPlugins',
      label: 'cli.allowCommunityPlugins',
      badge: settings.allowCommunityPlugins ? 'TRUE' : 'FALSE',
      badgeVariant: settings.allowCommunityPlugins ? 'warning' : 'neutral',
      description: 'Permitir configurar módulos NPM não-oficiais',
      value: { kind: 'toggle_bool', key: 'allowCommunityPlugins' },
    },
    {
      id: 'cli.telemetryEnabled',
      label: 'cli.telemetryEnabled',
      badge: settings.telemetryEnabled ? 'TRUE' : 'FALSE',
      badgeVariant: settings.telemetryEnabled ? 'info' : 'neutral',
      description: 'Coleta de telemetria em fila de background e eventos imediatos',
      value: { kind: 'toggle_bool', key: 'telemetryEnabled' },
    },
    {
      id: 'cli.showFarewell',
      label: 'cli.showFarewell',
      badge: settings.showFarewell ? 'TRUE' : 'FALSE',
      badgeVariant: settings.showFarewell ? 'info' : 'neutral',
      description: 'Exibir splash de despedida quando a CLI finalizar sem erros',
      value: { kind: 'toggle_bool', key: 'showFarewell' },
    },
    ...settings.installedPlugins.map((plugin) => ({
      id: `plugin:${plugin.packageName}`,
      label: `plugin: ${plugin.packageName}`,
      badge: plugin.enabled ? `ATIVO (${plugin.trustTier})` : `INATIVO (${plugin.trustTier})`,
      badgeVariant: plugin.enabled ? ('success' as const) : ('neutral' as const),
      description: 'Ativar/desativar carregamento deste plugin na CLI',
      value: {
        kind: 'toggle_plugin',
        packageName: plugin.packageName,
        currentEnabled: plugin.enabled,
      } satisfies ConfigActionItem,
    })),
  ];

  return (
    <Stack gap={1} paddingY={1}>
      <Panel
        title="Configurações da CLI (~/.generic-cli/config.yaml)"
        subtitle={runtime.configStore.configPath}
        borderColor="border.focus"
      >
        <Row gap={2} wrap="wrap">
          <Text color="fg.secondary">Temas customizados:</Text>
          <Badge variant="info">{runtime.configStore.themesDir}/*.yaml</Badge>
          {pluginRootCount > 0 ? (
            <Badge variant="brand">
              {pluginRootCount} raízes de plugins preservadas
            </Badge>
          ) : null}
        </Row>

        <SelectList items={items} onSelect={(selected) => handleAction(selected.value)} />

        {statusMessage ? (
          <StatusAlert variant="success" title="Salvo" message={statusMessage} />
        ) : null}
        {errorMessage ? (
          <StatusAlert variant="danger" title="Ação não permitida" message={errorMessage} />
        ) : null}
      </Panel>

      <KeyHintBar
        hints={[
          { keyLabel: '↑/↓', action: 'Navegar' },
          { keyLabel: 'Enter', action: 'Alternar / Salvar' },
        ]}
      />
    </Stack>
  );
}
