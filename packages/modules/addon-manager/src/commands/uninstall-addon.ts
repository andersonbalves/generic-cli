import {
  CliError,
  type HeadlessOutput,
  type RawCommandInput,
  type ResultAsync,
  ok,
  parseSchema,
  safeTry,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';
import * as z from 'zod';

const UninstallSchema = z.object({
  packageName: z
    .string({ error: 'O argumento <packageName> é obrigatório.' })
    .min(1, 'O argumento <packageName> é obrigatório.'),
});

export interface UninstalledAddonResult {
  readonly packageName: string;
  readonly uninstalledBy: string;
}

export function execute(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): ResultAsync<HeadlessOutput<UninstalledAddonResult>, CliError> {
  return safeTry(async function* () {
    const input = yield* parseSchema(
      UninstallSchema,
      { packageName: rawInput.args['packageName'] },
      'INVALID_ADDON_UNINSTALL_INPUT',
    );

    yield* ctx.auth.requireSession();
    yield* ctx.platform.addons.uninstall(input.packageName);

    ctx.telemetry.track('addon.uninstalled', { targetAddon: input.packageName });

    return ok({
      data: {
        packageName: input.packageName,
        uninstalledBy: ctx.addonId,
      },
      message: `✔ Addon "${input.packageName}" removido do addon home e do registro. Ele não será mais carregado no boot.`,
    });
  });
}
