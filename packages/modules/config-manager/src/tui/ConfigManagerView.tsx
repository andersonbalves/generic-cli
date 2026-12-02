import type { PlatformTuiViewProps } from '@generic-cli/platform-api';
import {
  Badge,
  KeyHintBar,
  Panel,
  Row,
  SelectList,
  Stack,
  StatusAlert,
  Text,
  useTheme,
} from '@generic-cli/components';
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

export function View({ ctx }: PlatformTuiViewProps): React.ReactElement {
  const { cycleTheme } = useTheme();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [, setRevision] = useState(0);

  const settings = ctx.platform.settings;
  const cliSettings = settings.getCliSettings();
  const availableThemes = settings.listAvailableThemeNames();
  const pluginRootCount = Object.keys(settings.getAllPluginRootSettings()).length;

  const handleAction = (action: ConfigActionItem) => {
    setErrorMessage(null);
    if (action.kind === 'cycle_theme') {
      const idx = availableThemes.indexOf(cliSettings.theme);
      const nextTheme = availableThemes[(idx + 1) % availableThemes.length] ?? 'dark';
      const res = settings.setCliSetting('theme', nextTheme);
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
      const nextVal = !cliSettings[action.key];
      const res = settings.setCliSetting(action.key, nextVal);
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
      const res = settings.toggleInstalledPlugin(action.packageName, nextEnabled);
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

  const items = [
    {
      id: 'cli.theme',
      label: 'cli.theme',
      badge: cliSettings.theme,
      badgeVariant: 'brand' as const,
      description: `Alternar tema padrão (disponíveis: ${availableThemes.join(', ')})`,
      value: { kind: 'cycle_theme' } as ConfigActionItem,
    },
    ...(
      [
        ['allowPluginInstall', 'Permitir instalar novos plugins (Marketplace / npm)'],
        ['allowCommunityPlugins', 'Permitir módulos npm não-oficiais'],
        ['telemetryEnabled', 'Coleta de telemetria em fila de background e eventos imediatos'],
        ['showFarewell', 'Exibir splash de despedida quando a CLI finalizar sem erros'],
      ] as const
    ).map(([key, description]) => ({
      id: `cli.${key}`,
      label: `cli.${key}`,
      badge: cliSettings[key] ? 'TRUE' : 'FALSE',
      badgeVariant: cliSettings[key]
        ? key === 'allowCommunityPlugins'
          ? ('warning' as const)
          : ('success' as const)
        : ('neutral' as const),
      description,
      value: { kind: 'toggle_bool', key } as ConfigActionItem,
    })),
    ...cliSettings.installedPlugins.map((plugin) => ({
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
        subtitle={settings.getConfigPath()}
        borderColor="border.focus"
      >
        <Row gap={2} wrap="wrap">
          <Text color="fg.secondary">Temas customizados:</Text>
          <Badge variant="info">{settings.getThemesDir()}/*.yaml</Badge>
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
      <Row gap={1}>
        <Text color="fg.muted">
          Pressione Esc para voltar ao menu anterior.
        </Text>
      </Row>
    </Stack>
  );
}
