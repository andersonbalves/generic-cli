import {
  CliError,
  type HeadlessOutput,
  type PluginContext,
  type RawCommandInput,
  type ResultAsync,
  type TrustTier,
  err,
  ok,
  parseSchema,
  safeTry,
} from '@generic-cli/api';
import * as z from 'zod';
import { OFFICIAL_MARKETPLACE } from '../domain/official-marketplace.js';

const InstallPluginSchema = z.object({
  packageName: z
    .string({ error: 'O argumento <npm-package-or-official-id> é obrigatório em modo headless.' })
    .min(1, 'O argumento <npm-package-or-official-id> é obrigatório em modo headless.')
    .regex(
      /^(@[a-z0-9-]+\/)?[a-z0-9-]+$/,
      'Informe um módulo NPM válido (ex: @generic-cli/plugin-spec-driven ou @foo/meu-plugin).',
    ),
  trust: z.boolean().default(false),
});

export interface InstalledPluginResult {
  readonly packageName: string;
  readonly trustTier: TrustTier;
  readonly source: 'official-marketplace' | 'npm-registry';
  readonly installDir: string;
}

export function execute(
  ctx: PluginContext,
  rawInput: RawCommandInput,
): ResultAsync<HeadlessOutput<InstalledPluginResult>, CliError> {
  return safeTry(async function* () {
    const cliSettings = ctx.config.getCliSettings();
    if (!cliSettings.allowPluginInstall) {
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

    const input = yield* parseSchema(
      InstallPluginSchema,
      {
        packageName: rawInput.args['packageName'],
        trust: Boolean(rawInput.options['trust']),
      },
      'INVALID_PLUGIN_INSTALL_INPUT',
    );

    yield* ctx.auth.requireSession();

    const inOfficialMarketplace = OFFICIAL_MARKETPLACE.some(
      (item) => item.packageName === input.packageName,
    );
    const isWhitelistedOfficial =
      inOfficialMarketplace || input.packageName.startsWith('@generic-cli/');
    const resolvedTrustTier: TrustTier = isWhitelistedOfficial ? 'official' : 'community';

    if (!isWhitelistedOfficial && !cliSettings.allowCommunityPlugins) {
      return err(
        CliError.validation(
          'COMMUNITY_PLUGINS_DISABLED',
          `O módulo NPM "${input.packageName}" é não-oficial e allowCommunityPlugins=false em ~/.generic-cli/config.yaml.`,
          {
            hint: 'Para permitir módulos NPM externos, execute: generic-cli config set allowCommunityPlugins true',
          },
        ),
      );
    }

    if (!isWhitelistedOfficial && !input.trust) {
      return err(
        CliError.validation(
          'UNTRUSTED_COMMUNITY_PLUGIN',
          `O módulo NPM "${input.packageName}" não consta no Marketplace Oficial (@generic-cli/*).`,
          {
            hint: 'Para configurar este módulo NPM externo (~/.generic-cli/plugins), confirme passando --trust.',
          },
        ),
      );
    }

    yield* ctx.config.recordPluginInstallation({
      packageName: input.packageName,
      trustTier: resolvedTrustTier,
    });

    const source = isWhitelistedOfficial ? 'official-marketplace' : 'npm-registry';
    const installDir = isWhitelistedOfficial
      ? '~/.generic-cli/official-plugins'
      : '~/.generic-cli/plugins';

    if (resolvedTrustTier === 'community') {
      // High-criticality security event: flush immediately rather than waiting on background queue
      yield* ctx.logger.critical('Módulo NPM não-oficial configurado pelo usuário', {
        packageName: input.packageName,
      });
      yield* ctx.telemetry.trackImmediate('security.community_npm_plugin_installed', {
        targetPlugin: input.packageName,
        source,
      });
    } else {
      ctx.telemetry.track('marketplace.official_plugin_installed', {
        targetPlugin: input.packageName,
      });
    }

    const data: InstalledPluginResult = {
      packageName: input.packageName,
      trustTier: resolvedTrustTier,
      source,
      installDir,
    };

    return ok({
      data,
      message: `✔ Plugin "${input.packageName}" [${resolvedTrustTier} via ${source}] configurado em ~/.generic-cli/config.yaml.`,
    });
  });
}
