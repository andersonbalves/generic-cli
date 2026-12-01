import {
  type CliError,
  type HeadlessOutput,
  type PluginContext,
  type RawCommandInput,
  type Result,
  ok,
  parseSchema,
  safeTry,
} from '@generic-cli/api';
import * as z from 'zod';
import { SKILL_CATALOG, type SkillCatalogItem } from '../domain/skill-catalog.js';

const ListSkillOptionsSchema = z.object({
  scope: z.enum(['all', 'local', 'global']).default('all'),
});

export function execute(
  ctx: PluginContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput<readonly SkillCatalogItem[]>, CliError> {
  return safeTry(function* () {
    const { scope } = yield* parseSchema(
      ListSkillOptionsSchema,
      { scope: rawInput.options['scope'] ?? 'all' },
      'INVALID_SKILL_LIST_OPTIONS',
    );

    const filtered = SKILL_CATALOG.filter((skill) =>
      scope === 'all' ? true : skill.defaultScope === scope,
    );

    ctx.telemetry.track('skill.listed', { scope, count: filtered.length });

    return ok({
      data: filtered,
      table: {
        columns: [
          { key: 'name', header: 'Skill' },
          { key: 'version', header: 'Versão' },
          { key: 'category', header: 'Categoria' },
          { key: 'scope', header: 'Escopo' },
          { key: 'status', header: 'Status' },
          { key: 'summary', header: 'Descrição' },
        ],
        rows: filtered.map((item) => ({
          name: item.name,
          version: item.version,
          category: item.category,
          scope: item.defaultScope,
          status: item.installedByDefault ? 'instalada' : 'disponível',
          summary: item.summary,
        })),
      },
    });
  });
}
