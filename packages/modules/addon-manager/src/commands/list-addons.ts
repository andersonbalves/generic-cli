import {
  type CliError,
  type HeadlessOutput,
  type Result,
  ok,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';

export interface ListedAddonView {
  readonly packageName: string;
  readonly version: string;
  readonly origin: string;
  readonly trustTier: string;
  readonly state: string;
  readonly summary: string;
}

/** Merges the official catalog (vitrine) with the installed addon registry. */
export function execute(
  ctx: PlatformContext,
): Result<HeadlessOutput<readonly ListedAddonView[]>, CliError> {
  const installed = ctx.platform.addons.list();

  const merged: ListedAddonView[] = ctx.platform.catalog.map((item) => {
    const record = installed.find((p) => p.packageName === item.packageName);
    const state = record
      ? record.enabled
        ? 'instalado (ativo)'
        : 'instalado (inativo)'
      : item.preinstalled
        ? 'pré-instalado (ativo)'
        : 'disponível no marketplace';

    return {
      packageName: item.packageName,
      version: record?.version ?? '—',
      origin: item.builtin ? 'built-in' : 'marketplace-oficial',
      trustTier: item.builtin ? 'builtin' : 'official',
      state,
      summary: item.summary ?? item.label,
    };
  });

  for (const record of installed) {
    const inCatalog = ctx.platform.catalog.some(
      (item) => item.packageName === record.packageName,
    );
    if (!inCatalog) {
      merged.push({
        packageName: record.packageName,
        version: record.version ?? '—',
        origin: record.origin ?? '—',
        trustTier: record.trustTier,
        state: record.enabled ? 'instalado (ativo)' : 'instalado (inativo)',
        summary: 'Módulo npm instalado em ~/.generic-cli/addons/',
      });
    }
  }

  ctx.telemetry.track('addon.listed', { count: merged.length });

  return ok({
    data: merged,
    table: {
      columns: [
        { key: 'packageName', header: 'Pacote' },
        { key: 'version', header: 'Versão' },
        { key: 'origin', header: 'Origem' },
        { key: 'trustTier', header: 'Confiança' },
        { key: 'state', header: 'Estado' },
        { key: 'summary', header: 'Descrição' },
      ],
      rows: merged.map((p) => ({
        packageName: p.packageName,
        version: p.version,
        origin: p.origin,
        trustTier: p.trustTier,
        state: p.state,
        summary: p.summary,
      })),
    },
  });
}
