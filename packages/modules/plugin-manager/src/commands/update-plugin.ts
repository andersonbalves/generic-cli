import {
  CliError,
  type HeadlessOutput,
  type RawCommandInput,
  type ResultAsync,
  err,
  ok,
  parseSchema,
  safeTry,
} from '@generic-cli/api';
import type { InstalledPackageInfo, PlatformContext } from '@generic-cli/platform-api';
import * as z from 'zod';

const UpdateSchema = z.object({
  packageName: z.string().min(1).optional(),
  registry: z.string().min(1).optional(),
});

export interface UpdatedPluginResult {
  readonly updated: ReadonlyArray<{
    readonly packageName: string;
    readonly version: string;
    readonly origin: InstalledPackageInfo['origin'];
  }>;
}

export function execute(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): ResultAsync<HeadlessOutput<UpdatedPluginResult>, CliError> {
  return safeTry(async function* () {
    const input = yield* parseSchema(
      UpdateSchema,
      {
        packageName: rawInput.args['packageName'],
        registry:
          typeof rawInput.options['registry'] === 'string'
            ? rawInput.options['registry']
            : undefined,
      },
      'INVALID_PLUGIN_UPDATE_INPUT',
    );

    const settings = ctx.platform.settings.getCliSettings();
    if (!settings.allowPluginInstall) {
      return err(CliError.validation(
        'PLUGIN_INSTALL_DISABLED',
        'A atualização de plugins está desativada nas configurações da CLI (allowPluginInstall=false).',
        {
          hint: 'Ative executando: generic-cli config set allowPluginInstall true',
        },
        ),
      );
    }

    const updated = yield* ctx.platform.plugins.update(input.packageName, {
      registry: input.registry,
    });

    ctx.telemetry.track('plugin.updated', { count: updated.length });

    const names = updated
      .map((info) => `${info.packageName}@${info.version}`)
      .join(', ');

    return ok({
      data: {
        updated: updated.map((info) => ({
          packageName: info.packageName,
          version: info.version,
          origin: info.origin,
        })),
      },
      message:
        updated.length > 0
          ? `✔ Atualizados para as versões mais recentes: ${names}.`
          : 'Nenhum plugin instalado para atualizar.',
    });
  });
}
