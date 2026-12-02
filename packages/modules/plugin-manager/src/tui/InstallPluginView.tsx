import type { TuiViewProps } from '@generic-cli/api';
import {
  KeyHintBar,
  Panel,
  SelectList,
  Spinner,
  Stack,
  StatusAlert,
  Text,
  TextInput,
  useCancelableAction,
  useKeymap,
  useKeyboard,
  usePluginShortcuts,
} from '@generic-cli/components';
import React, { useEffect, useMemo, useState } from 'react';
import {
  type InstalledPluginResult,
  execute as installPluginHeadless,
} from '../commands/install-plugin.js';
import {
  OFFICIAL_MARKETPLACE,
  type OfficialMarketplaceEntry,
} from '../domain/official-marketplace.js';

export function View({ ctx, onExit }: TuiViewProps): React.ReactElement {
  const { pushBackHandler, requestExit } = useKeymap();
  const { isRunning, runCancelable } = useCancelableAction();

  const [npmInputMode, setNpmInputMode] = useState(false);
  const [npmPackageText, setNpmPackageText] = useState('');
  const [pendingConfirmNpm, setPendingConfirmNpm] = useState<string | null>(null);
  const [installed, setInstalled] = useState<InstalledPluginResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Register Level-2 `Esc` back handler when inside NPM input or confirmation sub-views
  useEffect(() => {
    if (!npmInputMode && !pendingConfirmNpm) return;
    return pushBackHandler(() => {
      setPendingConfirmNpm(null);
      setNpmInputMode(false);
      setErrorMsg(null);
    });
  }, [npmInputMode, pendingConfirmNpm, pushBackHandler]);

  const shortcuts = useMemo(
    () => [
      {
        key: 'n' as const,
        action: 'Configurar módulo NPM externo',
        handler: () => {
          setErrorMsg(null);
          setNpmInputMode(true);
        },
      },
    ],
    [],
  );

  usePluginShortcuts(shortcuts);

  useKeyboard((input, key) => {
    if (pendingConfirmNpm && (input === 'y' || key.return)) {
      const pkg = pendingConfirmNpm;
      setPendingConfirmNpm(null);
      void performInstall(pkg, true);
    } else if (pendingConfirmNpm && input === 'n') {
      setPendingConfirmNpm(null);
    } else if (installed && key.return && !isRunning) {
      onExit(0);
      requestExit(0);
    }
  });

  const performInstall = async (packageName: string, trust: boolean) => {
    setErrorMsg(null);
    const outcome = await runCancelable(`instalando ${packageName}`, async () => {
      return installPluginHeadless(ctx, {
        args: { packageName },
        options: { trust },
      });
    });

    if (outcome.cancelled) return;
    if (outcome.result.isOk()) {
      setInstalled(outcome.result.value.data);
      setNpmInputMode(false);
    } else {
      setErrorMsg(outcome.result.error.message);
    }
  };

  const handleNpmSubmit = (rawPkg: string) => {
    const trimmed = rawPkg.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('@generic-cli/')) {
      void performInstall(trimmed, true);
    } else {
      setNpmInputMode(false);
      setPendingConfirmNpm(trimmed);
    }
  };

  const { installedPlugins } = ctx.config.getCliSettings();
  const installedSet = new Set(installedPlugins.map((p) => p.packageName));

  return (
    <Stack gap={1} paddingY={1}>
      <Panel
        title="Marketplace Oficial de Plugins"
        subtitle={ctx.pluginId}
        borderColor="border.focus"
      >
        {isRunning ? (
          <Spinner label="Configurando plugin... (Esc para cancelar)" />
        ) : installed ? (
          <StatusAlert
            variant="success"
            title="Plugin configurado com sucesso!"
            message={`${installed.packageName} [${installed.trustTier} via ${installed.source}] salvo em ~/.generic-cli/config.yaml.`}
            hint="Pressione Enter ou Esc para concluir."
          />
        ) : pendingConfirmNpm ? (
          <StatusAlert
            variant="warning"
            title="Confirmar Módulo NPM Não-Oficial"
            message={`O pacote NPM "${pendingConfirmNpm}" não pertence ao Marketplace Oficial.`}
            hint="Pressione [y / Enter] para confiar e registrar em ~/.generic-cli/config.yaml, ou [Esc] para voltar."
          />
        ) : npmInputMode ? (
          <Stack gap={1}>
            <Text color="fg.secondary">
              Informe o nome do módulo NPM não-oficial para configurar:
            </Text>
            <TextInput
              label="Pacote NPM"
              placeholder="@meu-time/cli-plugin"
              value={npmPackageText}
              onChange={setNpmPackageText}
              onSubmit={handleNpmSubmit}
            />
          </Stack>
        ) : (
          <Stack gap={1}>
            <Text color="fg.secondary">
              Escolha um plugin oficial do Marketplace (alguns já vêm pré-instalados) ou pressione [n] para módulo NPM externo:
            </Text>
            <SelectList<OfficialMarketplaceEntry>
              items={OFFICIAL_MARKETPLACE.map((item) => {
                const alreadyInstalled =
                  item.preinstalled || installedSet.has(item.packageName);
                return {
                  id: item.packageName,
                  label: `${item.packageName} (v${item.version})`,
                  badge: alreadyInstalled ? 'INSTALADO' : item.category,
                  badgeVariant: alreadyInstalled ? 'success' : 'brand',
                  description: item.summary,
                  value: item,
                };
              })}
              onSelect={(selected) => {
                void performInstall(selected.value.packageName, true);
              }}
            />
          </Stack>
        )}

        {errorMsg ? (
          <StatusAlert variant="danger" title="Não foi possível instalar" message={errorMsg} />
        ) : null}
      </Panel>

      <KeyHintBar
        hints={[
          { keyLabel: '↑/↓', action: 'Navegar' },
          { keyLabel: 'Enter', action: 'Instalar' },
        ]}
      />
    </Stack>
  );
}
