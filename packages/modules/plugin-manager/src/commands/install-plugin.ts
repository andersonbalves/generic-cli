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

const InstallPluginSchema = z.object({
  packageName: z
    .string({ error: 'O argumento <npm-package-or-official-id> é obrigatório em modo headless.' })
    .min(1, 'O argumento <npm-package-or-official-id> é obrigatório em modo headless.'),
  trust: z.boolean().default(false),
  registry: z.string().min(1).optional(),
});

export interface InstalledPluginResult {
  readonly packageName: string;
  readonly trustTier: InstalledPackageInfo['trustTier'];
  readonly origin: InstalledPackageInfo['origin'];
  readonly version: string;
  readonly source?: string;
  readonly requestedPermissions: string;
}

function describePermissions(permissions: {
  auth?: boolean;
  env?: readonly string[];
}): string {
  const parts: string[] = [];
  if (permissions.auth === true) parts.push('auth');
  if (permissions.env && permissions.env.length > 0) {
    parts.push(`env: ${permissions.env.join(', ')}`);
  }
  return parts.length > 0 ? parts.join('; ') : 'nenhuma declarada';
}

export function execute(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): ResultAsync<HeadlessOutput<InstalledPluginResult>, CliError> {
  return safeTry(async function* () {
    const input = yield* parseSchema(
      InstallPluginSchema,
      {
        packageName: rawInput.args['packageName'],
        trust: Boolean(rawInput.options['trust']),
        registry:
          typeof rawInput.options['registry'] === 'string'
            ? rawInput.options['registry']
            : undefined,
      },
      'INVALID_PLUGIN_INSTALL_INPUT',
    );

    const settings = ctx.platform.settings.getCliSettings();
    if (!settings.allowPluginInstall) {
      return err(
        CliError.validation(
          'PLUGIN_INSTALL_DISABLED',
          'A instalação de novos plugins está desativada nas configurações da CLI (allowPluginInstall=false).',
          {
            hint: 'Ative executando: generic-cli config set allowPluginInstall true',
          },
        ),
      );
    }

    yield* ctx.auth.requireSession();

    // Real npm install into the plugin home (rolled back when trust is missing).
    const info = yield* ctx.platform.plugins.install(input.packageName, {
      trust: input.trust,
      registry: input.registry,
    });

    if (info.trustTier === 'community') {
      // High-criticality security event: flush immediately rather than waiting
      // on the background queue.
      yield* ctx.logger.critical('Módulo npm não-oficial instalado e confiável', {
        packageName: info.packageName,
        origin: info.origin,
        version: info.version,
      });
      yield* ctx.telemetry.trackImmediate('security.community_npm_plugin_installed', {
        targetPlugin: info.packageName,
        origin: info.origin,
      });
    } else {
      ctx.telemetry.track('marketplace.official_plugin_installed', {
        targetPlugin: info.packageName,
        origin: info.origin,
      });
    }

    const data: InstalledPluginResult = {
      packageName: info.packageName,
      trustTier: info.trustTier,
      origin: info.origin,
      version: info.version,
      source: info.source,
      requestedPermissions: describePermissions(info.declaredPermissions),
    };

    return ok({
      data,
      message: `✔ Plugin "${info.packageName}" v${info.version} [${info.trustTier} via ${info.origin}] instalado em ~/.generic-cli/plugins/ e registrado.`,
    });
  });
}
