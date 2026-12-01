import {
  type CliError,
  type HeadlessOutput,
  type PluginContext,
  type Result,
  ok,
} from '@generic-cli/api';
import { OFFICIAL_MARKETPLACE } from '../domain/official-marketplace.js';

export interface ListedPluginView {
  readonly packageName: string;
  readonly version: string;
  readonly origin: 'marketplace-oficial' | 'npm-externo';
  readonly state: string;
  readonly summary: string;
}

export function execute(
  ctx: PluginContext,
): Result<HeadlessOutput<readonly ListedPluginView[]>, CliError> {
  const { installedPlugins } = ctx.config.getCliSettings();
  const installedMap = new Map(installedPlugins.map((p) => [p.packageName, p]));

  const merged: ListedPluginView[] = OFFICIAL_MARKETPLACE.map((item) => {
    const installed = installedMap.get(item.packageName);
    const state = installed
      ? installed.enabled
        ? 'instalado (ativo)'
        : 'instalado (inativo)'
      : item.preinstalled
        ? 'pré-instalado (ativo)'
        : 'disponível no marketplace';

    return {
      packageName: item.packageName,
      version: item.version,
      origin: 'marketplace-oficial',
      state,
      summary: item.summary,
    };
  });

  for (const persisted of installedPlugins) {
    if (!OFFICIAL_MARKETPLACE.some((m) => m.packageName === persisted.packageName)) {
      merged.push({
        packageName: persisted.packageName,
        version: 'npm',
        origin:
          persisted.trustTier === 'official' ? 'marketplace-oficial' : 'npm-externo',
        state: persisted.enabled ? 'instalado (ativo)' : 'instalado (inativo)',
        summary: 'Módulo NPM configurado em ~/.generic-cli/config.yaml',
      });
    }
  }

  ctx.telemetry.track('plugin.listed', { count: merged.length });

  return ok({
    data: merged,
    table: {
      columns: [
        { key: 'packageName', header: 'Pacote' },
        { key: 'version', header: 'Versão' },
        { key: 'origin', header: 'Origem' },
        { key: 'state', header: 'Estado' },
        { key: 'summary', header: 'Descrição' },
      ],
      rows: merged.map((p) => ({
        packageName: p.packageName,
        version: p.version,
        origin: p.origin,
        state: p.state,
        summary: p.summary,
      })),
    },
  });
}
