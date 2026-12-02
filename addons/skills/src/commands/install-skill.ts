import {
  CliError,
  type HeadlessOutput,
  type AddonContext,
  type RawCommandInput,
  type ResultAsync,
  err,
  ok,
  parseSchema,
  safeTry,
} from '@generic-cli/api';
import * as z from 'zod';
import { SKILL_CATALOG } from '../domain/skill-catalog.js';

const InstallSkillInputSchema = z.object({
  skillName: z
    .string({ error: 'O argumento <skill-name> é obrigatório em modo headless.' })
    .min(1, 'O argumento <skill-name> é obrigatório em modo headless.')
    .regex(/^[a-z0-9-]+$/, 'Use apenas letras minúsculas, números e hifens.'),
  scope: z.enum(['local', 'global']).default('local'),
  agent: z.enum(['agy', 'claude', 'cursor']).default('agy'),
});

export interface InstalledSkillResult {
  readonly skillName: string;
  readonly version: string;
  readonly scope: 'local' | 'global';
  readonly agent: 'agy' | 'claude' | 'cursor';
  readonly installedBy: string;
}

export function execute(
  ctx: AddonContext,
  rawInput: RawCommandInput,
): ResultAsync<HeadlessOutput<InstalledSkillResult>, CliError> {
  return safeTry(async function* () {
    if (rawInput.signal?.aborted) {
      return err(CliError.cancelled());
    }

    const addonSettings = ctx.config.getAddonSettings<{
      defaultScope?: 'local' | 'global';
    }>();

    const candidate = {
      skillName: rawInput.args['skillName'],
      scope: rawInput.options['scope'] ?? addonSettings.defaultScope ?? 'local',
      agent: rawInput.options['agent'] ?? 'agy',
    };

    const input = yield* parseSchema(
      InstallSkillInputSchema,
      candidate,
      'INVALID_SKILL_INSTALL_INPUT',
    );
    const session = yield* ctx.auth.requireSession();

    const found = SKILL_CATALOG.find((item) => item.name === input.skillName);
    if (!found) {
      const available = SKILL_CATALOG.map((s) => s.name).join(', ');
      return err(
        CliError.notFound(
          'SKILL_NOT_FOUND',
          `A skill "${input.skillName}" não existe no catálogo.`,
          {
            hint: `Skills disponíveis: ${available}`,
          },
        ),
      );
    }

    ctx.logger.info('Instalando skill (fila em background)', {
      skill: found.name,
      scope: input.scope,
      agent: input.agent,
    });
    ctx.telemetry.track('skill.installed', {
      skill: found.name,
      scope: input.scope,
      agent: input.agent,
    });

    const payload: InstalledSkillResult = {
      skillName: found.name,
      version: found.version,
      scope: input.scope,
      agent: input.agent,
      installedBy: session.userName,
    };

    return ok({
      data: payload,
      message: `✔ Skill "${found.name}" (v${found.version}) instalada com sucesso no escopo "${input.scope}" para o agente "${input.agent}".`,
    });
  });
}
