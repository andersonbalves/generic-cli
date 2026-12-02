import {
  CliError,
  type HeadlessOutput,
  type RawCommandInput,
  type Result,
  err,
  ok,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';

export interface AddonPermissionsData {
  readonly packageName: string;
  readonly grant: { readonly auth?: boolean; readonly env?: readonly string[] };
  readonly note: string;
}

/**
 * Lists (no flags) or adjusts (—grant/--revoke auth) the recorded grant of an
 * installed addon. Effective permissions are always grant ∩ declared,
 * recomputed at boot.
 */
export function execute(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput<AddonPermissionsData>, CliError> {
  const packageName =
    typeof rawInput.args['packageName'] === 'string' ? rawInput.args['packageName'] : '';
  // Commander maps `--grant-auth` to `grantAuth` in the parsed options object.
  const grantAuth = rawInput.options['grantAuth'] === true;
  const revokeAuth = rawInput.options['revokeAuth'] === true;

  const settings = ctx.platform.settings.getCliSettings();
  const entry = settings.installedAddons.find((p) => p.packageName === packageName);
  if (!entry) {
    return err(CliError.notFound(
      'INSTALLED_ADDON_NOT_FOUND',
      `Addon "${packageName}" não consta no registro de addons instalados.`,
      { hint: 'Consulte "generic-cli list addon --json".' }),
    );
  }

  const currentGrant = {
    auth: entry.permissions?.auth === true,
    env: entry.permissions?.env ?? [],
  };

  if (!grantAuth && !revokeAuth) {
    return ok({
      data: { packageName, grant: currentGrant, note: 'concessão atual' },
      message: `Permissões concedidas a "${packageName}": auth=${String(currentGrant.auth)}; env=${currentGrant.env.length > 0 ? currentGrant.env.join(', ') : '(nenhuma)'}. Alterações valem no próximo boot.`,
      table: {
        columns: [
          { key: 'capability', header: 'Capacidade' },
          { key: 'granted', header: 'Concedida' },
        ],
        rows: [
          { capability: 'auth', granted: currentGrant.auth },
          { capability: 'env', granted: currentGrant.env.join(', ') || '(nenhuma)' },
        ],
      },
    });
  }

  const nextGrant = { ...currentGrant, auth: grantAuth ? true : revokeAuth ? false : currentGrant.auth };
  const saved = ctx.platform.addons.setAddonPermissions(packageName, nextGrant);
  if (saved.isErr()) return err(saved.error);

  return ok({
    data: { packageName, grant: nextGrant, note: 'concessão atualizada' },
    message: `✔ Concessão de "${packageName}" atualizada para auth=${String(nextGrant.auth)}. Vale no próximo boot.`,
  });
}
