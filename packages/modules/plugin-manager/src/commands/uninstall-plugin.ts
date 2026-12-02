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

export interface UninstalledPluginResult {
  readonly packageName: string;
  readonly uninstalledBy: string;
}

export function execute(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): ResultAsync<HeadlessOutput<UninstalledPluginResult>, CliError> {
  return safeTry(async function* () {
    const input = yield* parseSchema(
      UninstallSchema,
      { packageName: rawInput.args['packageName'] },
      'INVALID_PLUGIN_UNINSTALL_INPUT',
    );

    yield* ctx.auth.requireSession();
    yield* ctx.platform.plugins.uninstall(input.packageName);

    ctx.telemetry.track('plugin.uninstalled', { targetPlugin: input.packageName });

    return ok({
      data: {
        packageName: input.packageName,
        uninstalledBy: ctx.pluginId,
      },
      message: `✔ Plugin "${input.packageName}" removido do plugin home e do registro. Ele não será mais carregado no boot.`,
    });
  });
}
