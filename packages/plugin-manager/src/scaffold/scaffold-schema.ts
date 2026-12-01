import * as z from 'zod';

export const ScaffoldPluginInputSchema = z.object({
  packageName: z
    .string({
      error:
        'Informe o nome do pacote NPM (ex: @meu-time/plugin-deploy) ou omita em TTY para abrir o modo interativo.',
    })
    .min(1, 'O nome do pacote NPM é obrigatório.')
    .regex(
      /^(@[a-z0-9-]+\/)?[a-z0-9-]+$/,
      'Nome de pacote NPM inválido. Use letras minúsculas, números e hifens (ex: @meu-time/plugin-deploy).',
    ),
  displayName: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  commandPath: z
    .string()
    .min(1)
    .regex(
      /^[a-z0-9-]+(\s+[a-z0-9-]+)*$/,
      'Caminho de comando inválido. Use palavras em minúsculas separadas por espaço (ex: "deploy service").',
    )
    .default('hello-plugin'),
  includeTui: z.boolean().default(true),
  targetDir: z.string().min(1).optional(),
  force: z.boolean().default(false),
});

export type ValidatedScaffoldInput = z.output<typeof ScaffoldPluginInputSchema>;

export function derivePluginSlug(packageName: string): string {
  const withoutScope = packageName.includes('/')
    ? packageName.split('/')[1]!
    : packageName;
  return withoutScope.replace(/^plugin-/, '') || 'custom-plugin';
}

export function toPascalCase(kebabOrSpace: string): string {
  return kebabOrSpace
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}
