import * as z from 'zod';

/** Valid npm package name for addon scaffolding (lowercase, hyphens, optional @scope/). */
export const PACKAGE_NAME_PATTERN = /^(@[a-z0-9-]+\/)?[a-z0-9-]+$/;

/** Valid command path words (lowercase hyphen tokens separated by single spaces). */
export const COMMAND_PATH_PATTERN = /^[a-z0-9-]+(\s+[a-z0-9-]+)*$/;

export const ScaffoldAddonInputSchema = z.object({
  packageName: z
    .string({
      error:
        'Informe o nome do pacote NPM (ex: @meu-time/addon-deploy) ou omita em TTY para abrir o modo interativo.',
    })
    .min(1, 'O nome do pacote NPM é obrigatório.')
    .regex(
      PACKAGE_NAME_PATTERN,
      'Nome de pacote NPM inválido. Use letras minúsculas, números e hifens (ex: @meu-time/addon-deploy).',
    ),
  displayName: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  commandPath: z
    .string()
    .min(1)
    .regex(
      COMMAND_PATH_PATTERN,
      'Caminho de comando inválido. Use palavras em minúsculas separadas por espaço (ex: "deploy service").',
    )
    .default('hello-addon'),
  includeTui: z.boolean().default(true),
  targetDir: z.string().min(1).optional(),
  force: z.boolean().default(false),
});

export type ValidatedScaffoldInput = z.output<typeof ScaffoldAddonInputSchema>;

export function deriveAddonSlug(packageName: string): string {
  const withoutScope = packageName.includes('/')
    ? packageName.split('/')[1]!
    : packageName;
  return withoutScope.replace(/^addon-/, '') || 'custom-addon';
}

export function toPascalCase(kebabOrSpace: string): string {
  return kebabOrSpace
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}
