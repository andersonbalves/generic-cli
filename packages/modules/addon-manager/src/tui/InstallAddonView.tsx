import type { PlatformTuiViewProps } from '@generic-cli/platform-api';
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
  useAddonShortcuts,
} from '@generic-cli/components';
import React, { useEffect, useMemo, useState } from 'react';
import {
  type InstalledAddonResult,
  execute as installAddonHeadless,
} from '../commands/install-addon.js';
import type { CatalogEntry } from '@generic-cli/platform-api';

export function View({ ctx, onExit }: PlatformTuiViewProps): React.ReactElement {
  const { pushBackHandler, requestExit } = useKeymap();
  const { isRunning, runCancelable } = useCancelableAction();

  const [npmInputMode, setNpmInputMode] = useState(false);
  const [npmPackageText, setNpmPackageText] = useState('');
  const [pendingConfirmNpm, setPendingConfirmNpm] = useState<string | null>(null);
  const [installed, setInstalled] = useState<InstalledAddonResult | null>(null);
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

  // Disable `[n]` shortcut while confirmation/input/result states are active
  // so pressing `n` in the confirmation dialog only means "no" (no ambiguity).
  const shortcuts = useMemo(
    () =>
      pendingConfirmNpm || npmInputMode || installed
        ? []
        : [
            {
              key: 'n' as const,
              action: 'Instalar módulo npm externo (.tgz ou registry)',
              handler: () => {
                setErrorMsg(null);
                setNpmInputMode(true);
              },
            },
          ],
    [pendingConfirmNpm, npmInputMode, installed],
  );

  useAddonShortcuts(shortcuts);

  const performInstall = async (packageName: string, trust: boolean) => {
    setErrorMsg(null);
    const outcome = await runCancelable(`instalando ${packageName}`, async () => {
      return installAddonHeadless(ctx, {
        args: { packageName },
        options: { trust },
      });
    });

    if (outcome.cancelled) return;
    if (outcome.result.isOk()) {
      setInstalled(outcome.result.value.data);
      setNpmInputMode(false);
      setPendingConfirmNpm(null);
    } else {
      setErrorMsg(outcome.result.error.message);
    }
  };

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

  const handleNpmSubmit = (rawPkg: string) => {
    const trimmed = rawPkg.trim();
    if (!trimmed) return;
    setNpmInputMode(false);
    setPendingConfirmNpm(trimmed);
  };

  const catalog = ctx.platform.catalog;
  const installedList = ctx.platform.addons.list();
  const installedMap = new Map(installedList.map((p) => [p.packageName, p]));

  return (
    <Stack gap={1} paddingY={1}>
      <Panel
        title="Marketplace Oficial de Addons"
        subtitle={ctx.moduleId}
        borderColor="border.focus"
      >
        {isRunning ? (
          <Spinner label="Instalando via npm no addon home... (Esc para cancelar)" />
        ) : installed ? (
          <StatusAlert
            variant="success"
            title="Addon instalado com sucesso!"
            message={`${installed.packageName} v${installed.version} [${installed.trustTier} via ${installed.origin}] instalado em ~/.generic-cli/addons/.`}
            hint="Pressione Enter ou Esc para concluir."
          />
        ) : pendingConfirmNpm ? (
          <StatusAlert
            variant="warning"
            title="Instalar módulo npm não-oficial?"
            message={`O pacote "${pendingConfirmNpm}" não consta no catálogo oficial e será instalado via npm (sem scripts, sem git).`}
            hint="Pressione [y / Enter] para confiar e instalar, ou [n / Esc] para cancelar."
          />
        ) : npmInputMode ? (
          <Stack gap={1}>
            <Text color="fg.secondary">
              Nome do pacote npm (@escopo/nome[@versão]) ou caminho de um .tgz local:
            </Text>
            <TextInput
              label="Pacote"
              placeholder="@meu-time/addon@1.2.0 ou ./dist/pacote-1.2.0.tgz"
              value={npmPackageText}
              onChange={setNpmPackageText}
              onSubmit={handleNpmSubmit}
            />
          </Stack>
        ) : (
          <Stack gap={1}>
            <Text color="fg.secondary">
              Escolha um addon oficial do catálogo ou pressione [n] para instalar um módulo npm externo:
            </Text>
            <SelectList<CatalogEntry>
              items={catalog.map((item) => {
                const record = installedMap.get(item.packageName);
                const alreadyInstalled = item.preinstalled || record !== undefined;
                return {
                  id: item.packageName,
                  label: `${item.label} (${item.packageName})`,
                  badge: alreadyInstalled ? 'INSTALADO' : item.category,
                  badgeVariant: alreadyInstalled ? 'success' : 'brand',
                  description: item.summary ?? '',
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
