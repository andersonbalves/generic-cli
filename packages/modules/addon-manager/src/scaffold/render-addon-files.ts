import { GOVERNED_GROUPS } from '@generic-cli/api';
import type { LiveSdkVersions } from './introspect-sdk-versions.js';
import { type ValidatedScaffoldInput, deriveAddonSlug, toPascalCase } from './scaffold-schema.js';

export interface GeneratedScaffoldFile {
  readonly relativePath: string;
  readonly content: string;
}

export function renderScaffoldFiles(
  input: ValidatedScaffoldInput,
  versions: LiveSdkVersions,
): readonly GeneratedScaffoldFile[] {
  const slug = deriveAddonSlug(input.packageName);
  const pascalSlug = toPascalCase(slug);
  const displayName = input.displayName ?? `${pascalSlug} Addon`;
  const description = input.description ?? `Addon modular ${displayName} para Generic CLI`;
  // Embedded user strings must survive quotes/backslashes/newlines (JSON.stringify
  // produces a valid TS string literal for any input).
  const displayNameLit = JSON.stringify(displayName);
  const descriptionLit = JSON.stringify(description);
  const packageNameLit = JSON.stringify(input.packageName);

  const commandSegments = input.commandPath.trim().split(/\s+/).filter(Boolean);
  const firstSegment = commandSegments[0] ?? '';
  // Commands outside the governed verbs need the addon's own prefix (apiVersion 3 rule).
  const prefixLiteral =
    firstSegment && !GOVERNED_GROUPS.includes(firstSegment)
      ? `\n  commandPrefix: '${firstSegment}',`
      : '';
  const cmdSlug = commandSegments.join('-');
  const cmdPascal = toPascalCase(cmdSlug);
  const pathTupleLiteral = `[${commandSegments.map((s) => `'${s}'`).join(', ')}]`;
  const fullCmdStr = commandSegments.join(' ');

  const peerDependencies: Record<string, string> = {
    '@generic-cli/api': versions.apiPkgVersion,
  };

  if (input.includeTui) {
    peerDependencies['@generic-cli/components'] = versions.componentsPkgVersion;
    peerDependencies['react'] = '>=19.0.0';
  }

  const packageJsonObj = {
    name: input.packageName,
    version: '0.1.0',
    description,
    type: 'module',
    engines: {
      node: versions.nodeMajor,
    },
    files: ['dist'],
    exports: {
      '.': {
        types: './dist/index.d.ts',
        default: './dist/index.js',
      },
    },
    scripts: {
      prepare: 'lefthook install',
      build: 'tsc -p tsconfig.json',
      typecheck: 'tsc -p tsconfig.json --noEmit',
      test: 'node --test dist/__tests__/*.test.js',
      'test:coverage':
        'node --test --experimental-test-coverage --test-coverage-lines=75 --test-coverage-functions=65 dist/__tests__/*.test.js',
      lint: 'oxlint --config .oxlintrc.json src',
      format:
        'prettier --write "src/**/*.{ts,tsx}" "*.json" "*.yaml" "*.mjs" "README.md" "AGENTS.md"',
      'format:check':
        'prettier --check "src/**/*.{ts,tsx}" "*.json" "*.yaml" "*.mjs" "README.md" "AGENTS.md"',
    },
    dependencies: {
      zod: versions.zodVersion,
    },
    peerDependencies,
    devDependencies: {
      '@commitlint/cli': versions.commitlintCliVersion,
      '@commitlint/config-conventional': versions.commitlintConfigVersion,
      '@generic-cli/api': versions.apiPkgVersion,
      '@types/node': versions.typesNodeVersion,
      lefthook: versions.lefthookVersion,
      'lint-staged': versions.lintStagedVersion,
      oxlint: versions.oxlintVersion,
      prettier: versions.prettierVersion,
      typescript: versions.typescriptVersion,
      ...(input.includeTui
        ? {
            '@generic-cli/components': versions.componentsPkgVersion,
            '@types/react': versions.reactVersion,
            react: versions.reactVersion,
          }
        : {}),
    },
  };

  const tsconfigObj = {
    compilerOptions: {
      target: 'ES2024',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      lib: ['ES2024'],
      types: ['node'],
      rootDir: './src',
      outDir: './dist',
      strict: true,
      noUncheckedIndexedAccess: true,
      noImplicitOverride: true,
      skipLibCheck: true,
      declaration: true,
      declarationMap: true,
      sourceMap: true,
      esModuleInterop: true,
      forceConsistentCasingInFileNames: true,
      verbatimModuleSyntax: true,
      jsx: 'react-jsx',
    },
    include: ['src/**/*'],
  };

  // Same boundaries as the host platform enforces for domain addons (AGENTS.md rule 2).
  const oxlintConfigObj = {
    rules: {
      'no-unused-vars': 'warn',
      eqeqeq: 'warn',
    },
    overrides: [
      {
        files: ['src/**'],
        rules: {
          'eslint/no-restricted-imports': [
            'error',
            {
              paths: [
                { name: 'ink', message: 'Use apenas os wrappers de @generic-cli/components.' },
                {
                  name: 'commander',
                  message: 'Addons nunca importam o parser de comandos do host.',
                },
                {
                  name: '@generic-cli/core',
                  message: 'Addons só falam com @generic-cli/api (+ components para TUI).',
                },
                { name: '@generic-cli/cli', message: 'Addons nunca importam o host.' },
                {
                  name: '@generic-cli/platform-api',
                  message: 'Contrato privilegiado é exclusivo de PlatformModules.',
                },
                {
                  name: 'neverthrow',
                  message:
                    'Use a fachada Result/ResultAsync de @generic-cli/api (instância única).',
                },
                {
                  name: 'ts-pattern',
                  message: 'Use a fachada de @generic-cli/api (instância única).',
                },
              ],
            },
          ],
        },
      },
    ],
    ignorePatterns: ['dist/**', 'node_modules/**'],
  };

  const prettierConfigObj = {
    printWidth: 100,
    singleQuote: true,
    semi: true,
    trailingComma: 'all',
  };

  const lintStagedConfigObj = {
    '*.{ts,tsx}': ['oxlint --config .oxlintrc.json --quiet', 'prettier --write'],
    '*.{md,yaml,yml,json}': ['prettier --write'],
  };

  const lefthookYaml = `# Hooks Git do addon — instalados automaticamente no \`pnpm install\` (script prepare).
# Válvula de escape pontual: git commit --no-verify (nunca em merges para a main).
pre-commit:
  commands:
    lint-staged:
      run: pnpm exec lint-staged
    tests:
      run: pnpm test
commit-msg:
  commands:
    commitlint:
      run: pnpm exec commitlint --edit {1}
pre-push:
  commands:
    build:
      run: pnpm run build
    coverage:
      run: pnpm test:coverage
    format:
      run: pnpm format:check
`;

  const commitlintConfigMjs = `/**
 * Conventional commits para este addon.
 * Tipos válidos: feat fix perf refactor test docs style chore ci build revert.
 */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'header-max-length': [2, 'always', 100],
    'subject-empty': [2, 'never'],
    'type-empty': [2, 'never'],
    'subject-full-stop': [2, 'never', '.'],
  },
};
`;

  const addonPnpmWorkspaceYaml = `# Aprova o postinstall do lefthook (instala os hooks Git) — pnpm >= 11.
allowBuilds:
  lefthook: true
`;

  const commandFileContent = `import {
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

const ${cmdPascal}InputSchema = z.object({
  target: z
    .string({ error: 'O argumento <target> é obrigatório em modo headless.' })
    .min(1, 'O argumento <target> não pode ser vazio.'),
  dryRun: z.boolean().default(false),
});

export interface ${cmdPascal}Result {
  readonly target: string;
  readonly dryRun: boolean;
  readonly executedBy: string;
}
// Para exigir a sessao corporativa, declare permissions { auth: true } no
// manifesto e adicione: const session = yield* ctx.auth.requireSession();

export function execute(
  ctx: AddonContext,
  rawInput: RawCommandInput,
): ResultAsync<HeadlessOutput<${cmdPascal}Result>, CliError> {
  return safeTry(async function* () {
    if (rawInput.signal?.aborted) {
      return err(CliError.cancelled());
    }

    const input = yield* parseSchema(
      ${cmdPascal}InputSchema,
      {
        target: rawInput.args['target'],
        dryRun: Boolean(rawInput.options['dryRun']),
      },
      'INVALID_${slug.toUpperCase().replace(/-/g, '_')}_INPUT',
    );

    ctx.logger.info('Executando ${fullCmdStr}', {
      target: input.target,
      dryRun: input.dryRun,
    });
    ctx.telemetry.track('${slug.replace(/-/g, '_')}.executed', {
      dryRun: input.dryRun,
    });

    const data: ${cmdPascal}Result = {
      target: input.target,
      dryRun: input.dryRun,
      executedBy: ctx.addonId,
    };

    return ok({
      data,
      message: \`✔ [${input.packageName}] Comando "${fullCmdStr}" executado para "\${input.target}" (dryRun=\${String(input.dryRun)}).\`,
    });
  });
}
`;

  const manifestFileContent = `import { CURRENT_API_VERSION, defineCommand, defineAddon${
    input.includeTui ? ', tuiWhenMissingArgs' : ''
  } } from '@generic-cli/api';

/**
 * Estágio 1 — Manifesto Puro:
 * Mantém zero imports de bibliotecas pesadas ou React/Ink no topo para garantir \`--help\` instantâneo.
 */
export const ${pascalSlug.charAt(0).toLowerCase() + pascalSlug.slice(1)}Manifest = defineAddon({
  id: ${packageNameLit},
  name: ${displayNameLit},
  version: '0.1.0',
  apiVersion: CURRENT_API_VERSION,
  description: ${descriptionLit},${prefixLiteral}
  commands: [
    defineCommand({
      path: ${pathTupleLiteral},
      summary: ${descriptionLit},
      examples: [
        ${input.includeTui ? `'generic-cli ${fullCmdStr}',\n        ` : ''}'generic-cli ${fullCmdStr} meu-alvo',
        'generic-cli ${fullCmdStr} meu-alvo --dry-run --json',
      ],
      args: [
        {
          name: 'target',
          description: '${
            input.includeTui
              ? 'Alvo da operação (se omitido em terminal TTY, abre modo interativo TUI)'
              : 'Alvo da operação'
          }',
          required: ${input.includeTui ? 'false' : 'true'},
        },
      ],
      options: [
        {
          flags: '-d, --dry-run',
          description: 'Simula a execução sem persistir efeitos colaterais',
          defaultValue: false,
        },
      ],${
        input.includeTui
          ? `
      resolveMode: tuiWhenMissingArgs(['target']),`
          : ''
      }
      loadHeadless: () => import('../commands/${cmdSlug}.js'),${
        input.includeTui ? `\n      loadTui: () => import('../tui/${cmdPascal}View.js'),` : ''
      }
    }),
  ],
});
`;

  const indexFileContent = `import { ${
    pascalSlug.charAt(0).toLowerCase() + pascalSlug.slice(1)
  }Manifest } from './manifest/${slug}-manifest.js';

export { ${pascalSlug.charAt(0).toLowerCase() + pascalSlug.slice(1)}Manifest as manifest };
export default ${pascalSlug.charAt(0).toLowerCase() + pascalSlug.slice(1)}Manifest;
`;

  const testFileContent = `import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTestContext } from '@generic-cli/api/testing';
import { execute } from '../commands/${cmdSlug}.js';

describe('${input.packageName} isolated unit tests', () => {
  it('executes headless handler with valid input and records queued telemetry', async () => {
    const ctx = createTestContext({ addonId: '${input.packageName}' });
    const res = await execute(ctx, {
      args: { target: 'demo-service' },
      options: { dryRun: true },
    });

    assert.equal(res.isOk(), true);
    if (res.isOk()) {
      assert.equal(res.value.data.target, 'demo-service');
      assert.equal(res.value.data.dryRun, true);
    }
    assert.equal(ctx.capturedTelemetry.length, 1);
  });

  it('returns VALIDATION CliError when required target is missing in headless mode', async () => {
    const ctx = createTestContext({ addonId: '${input.packageName}' });
    const res = await execute(ctx, { args: {}, options: {} });

    assert.equal(res.isErr(), true);
    if (res.isErr()) {
      assert.equal(res.error.category, 'VALIDATION');
    }
  });
});
`;

  const readmeContent = `# \`${input.packageName}\`

${description}

Gerado via \`generic-cli init addon\` sobre o contrato \`apiVersion: ${versions.apiVersion}\`.

## Desenvolvimento e Testes Locais

\`\`\`bash
pnpm install
pnpm run build
pnpm test

# Testar integrado à Generic CLI sem publicar no NPM:
GENERIC_CLI_DEV_ADDONS=. generic-cli --help
GENERIC_CLI_DEV_ADDONS=. generic-cli ${fullCmdStr} meu-alvo
\`\`\`

## Hooks de Git e Qualidade (lefthook)

Instalados automaticamente pelo \`pnpm install\` (script \`prepare\`):

| Hook | Verificações |
| :--- | :--- |
| **pre-commit** | \`oxlint\` + \`prettier\` nos arquivos staged (\`lint-staged\`) + suíte de testes |
| **commit-msg** | \`commitlint\` (conventional commits, cabeçalho ≤ 100 caracteres) |
| **pre-push** | \`build\` + \`test:coverage\` (thresholds: 75% linhas / 65% funções) + \`format:check\` |

Válvula de escape pontual: \`git commit --no-verify\` — use apenas em emergências.
`;

  const agentsContent = `# AGENTS.md — \`${input.packageName}\`

Diretrizes arquiteturais para agentes de IA trabalhando neste addon da **Generic CLI** (\`apiVersion: ${versions.apiVersion}\`).

## Regras Obrigatórias

1. **Fronteiras de Dependência:** Interaja com a plataforma exclusivamente via \`@generic-cli/api\`${
    input.includeTui ? ' e `@generic-cli/components`' : ''
  }. Nunca importe \`commander\`, \`ink\`, \`@generic-cli/core\` ou \`@generic-cli/cli\`.
2. **Estágio 1 Puro (\`src/manifest/\`):** O manifesto nunca deve importar \`zod\`, \`react\` ou código pesado no topo; mantenha \`loadHeadless\`${
    input.includeTui ? ' e `loadTui`' : ''
  } com \`() => import(...)\` dinâmico.
3. **Paradigma Funcional (Zero \`throw\`):** Retorne sempre \`Result\` / \`ResultAsync\` com \`CliError\` usando \`safeTry\` e \`parseSchema\`.
4. **Uma Responsabilidade por Arquivo:** Separe comandos em \`src/commands/\`${
    input.includeTui ? ', telas em `src/tui/`' : ''
  } e testes isolados em \`src/__tests__/\` usando \`@generic-cli/api/testing\`.
5. **Hooks de Git (lefthook):** pre-commit (oxlint + Prettier nos staged + testes), commit-msg (commitlint) e pre-push (build + cobertura) já configurados — não desabilite globalmente; \`--no-verify\` só em emergências.
`;

  const files: GeneratedScaffoldFile[] = [
    {
      relativePath: 'package.json',
      content: `${JSON.stringify(packageJsonObj, null, 2)}\n`,
    },
    {
      relativePath: 'tsconfig.json',
      content: `${JSON.stringify(tsconfigObj, null, 2)}\n`,
    },
    {
      relativePath: '.gitignore',
      content: 'node_modules/\ndist/\n*.tsbuildinfo\n.DS_Store\n',
    },
    {
      relativePath: '.oxlintrc.json',
      content: `${JSON.stringify(oxlintConfigObj, null, 2)}\n`,
    },
    {
      relativePath: '.prettierrc.json',
      content: `${JSON.stringify(prettierConfigObj, null, 2)}\n`,
    },
    {
      relativePath: '.lintstagedrc.json',
      content: `${JSON.stringify(lintStagedConfigObj, null, 2)}\n`,
    },
    {
      relativePath: 'lefthook.yml',
      content: lefthookYaml,
    },
    {
      relativePath: 'commitlint.config.mjs',
      content: commitlintConfigMjs,
    },
    {
      relativePath: 'pnpm-workspace.yaml',
      content: addonPnpmWorkspaceYaml,
    },
    {
      relativePath: 'README.md',
      content: readmeContent,
    },
    {
      relativePath: 'AGENTS.md',
      content: agentsContent,
    },
    {
      relativePath: `src/commands/${cmdSlug}.ts`,
      content: commandFileContent,
    },
    {
      relativePath: `src/manifest/${slug}-manifest.ts`,
      content: manifestFileContent,
    },
    {
      relativePath: 'src/index.ts',
      content: indexFileContent,
    },
    {
      relativePath: `src/__tests__/${slug}.test.ts`,
      content: testFileContent,
    },
  ];

  if (input.includeTui) {
    const tuiViewContent = `import type { TuiViewProps } from '@generic-cli/api';
import {
  Badge,
  KeyHintBar,
  Panel,
  Row,
  Spinner,
  Stack,
  StatusAlert,
  Text,
  TextInput,
  useCancelableAction,
  useKeymap,
  useKeyboard,
  useAddonShortcuts,
} from '@generic-cli/components';
import React, { useMemo, useState } from 'react';
import { type ${cmdPascal}Result, execute as runHeadless } from '../commands/${cmdSlug}.js';

export function View({ ctx, rawInput, onExit }: TuiViewProps): React.ReactElement {
  const { requestExit } = useKeymap();
  const { isRunning, wasCancelled, runCancelable } = useCancelableAction();

  const [target, setTarget] = useState('');
  const [dryRun, setDryRun] = useState(Boolean(rawInput.options['dryRun']));
  const [doneResult, setDoneResult] = useState<${cmdPascal}Result | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const shortcuts = useMemo(
    () => [
      {
        key: 'd' as const,
        action: 'Alternar Dry-Run',
        handler: () => setDryRun((prev) => !prev),
      },
    ],
    [],
  );

  useAddonShortcuts(shortcuts);

  useKeyboard((_input, key) => {
    if (doneResult && key.return && !isRunning) {
      onExit(0);
      requestExit(0);
    }
  });

  const handleSubmit = async (submittedTarget: string) => {
    setErrorMsg(null);
    const outcome = await runCancelable('executando ${fullCmdStr}', async (signal) => {
      return runHeadless(ctx, {
        args: { target: submittedTarget },
        options: { ...rawInput.options, dryRun },
        signal,
      });
    });

    if (outcome.cancelled) return;
    if (outcome.result.isOk()) {
      setDoneResult(outcome.result.value.data);
    } else {
      setErrorMsg(outcome.result.error.message);
    }
  };

  return (
    <Stack gap={1} paddingY={1}>
      <Panel
        title={${displayNameLit}}
        subtitle={ctx.addonId}
        borderColor="border.focus"
      >
        <Row gap={2}>
          <Text color="fg.secondary">Modo Dry-Run:</Text>
          <Badge variant={dryRun ? 'warning' : 'success'}>
            {dryRun ? 'SIMULAÇÃO' : 'EXECUÇÃO REAL'}
          </Badge>
        </Row>

        {isRunning ? (
          <Spinner label="Processando... (Esc para cancelar)" />
        ) : doneResult ? (
          <StatusAlert
            variant="success"
            title="Concluído!"
            message={\`Alvo "\${doneResult.target}" processado por \${doneResult.executedBy}.\`}
            hint="Pressione Enter ou Esc para sair."
          />
        ) : (
          <TextInput
            label="Alvo"
            placeholder="meu-servico"
            value={target}
            onChange={setTarget}
            onSubmit={(val) => {
              void handleSubmit(val);
            }}
          />
        )}

        {wasCancelled && !isRunning ? (
          <StatusAlert
            variant="warning"
            title="Cancelado (Esc)"
            message="A operação foi cancelada sem fechar a tela."
          />
        ) : null}

        {errorMsg ? (
          <StatusAlert variant="danger" title="Erro de Validação" message={errorMsg} />
        ) : null}
      </Panel>

      <KeyHintBar hints={[{ keyLabel: 'Enter', action: 'Executar' }]} />
    </Stack>
  );
}
`;
    files.push({
      relativePath: `src/tui/${cmdPascal}View.tsx`,
      content: tuiViewContent,
    });
  }

  return files;
}
