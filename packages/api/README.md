# `@generic-cli/api`

SDK público de contratos, primitivos funcionais e utilitários de teste para desenvolvimento de plugins da **Generic CLI** em modelo InnerSource / Polyrepo.

## Responsabilidade

Fornecer contratos estáveis e tipados entre a plataforma (`core`/`cli`) e os plugins, sem acoplar autores de plugins a bibliotecas de CLI (`commander`) ou TUI (`ink`/`react`).

## Estrutura de Diretórios

```text
src/
├── contracts/       # Interfaces de PluginManifest, CommandDefinition, PluginContext e Ports
├── errors/          # CliError imutável e tabela de códigos de saída POSIX
├── fp/              # Fachada funcional (Result, ResultAsync, safeTry, match) e parseSchema (StandardSchemaV1)
├── keyboard/        # Tipos de teclas reservadas da plataforma vs atalhos livres para plugins
├── theme/           # Tipos da Paleta Primitiva e SemanticColorToken
├── testing/         # Harness público createTestContext() exportado em @generic-cli/api/testing
└── __tests__/       # Testes unitários do contrato
```

## Uso Rápido

```typescript
import * as z from 'zod';
import {
  CURRENT_API_VERSION,
  definePlugin,
  defineCommand,
  safeTry,
  ok,
  parseSchema,
} from '@generic-cli/api';

const InputSchema = z.object({ name: z.string().min(1) });

export const manifest = definePlugin({
  id: '@meu-time/meu-plugin',
  name: 'Meu Plugin',
  version: '1.0.0',
  apiVersion: CURRENT_API_VERSION,
  description: 'Exemplo de plugin desacoplado',
  commands: [
    defineCommand({
      path: ['meu-comando'],
      summary: 'Executa ação funcional',
      loadHeadless: async () => ({
        execute: (ctx, raw) =>
          safeTry(function* () {
            const input = yield* parseSchema(InputSchema, raw.args);
            ctx.telemetry.track('meu_comando.executado');
            return ok({ data: input, message: `Olá, ${input.name}!` });
          }),
      }),
    }),
  ],
});
```

## Scripts

- `pnpm run build`: Compila TypeScript 7 (`.js` + `.d.ts`) em `dist/`
- `pnpm run typecheck`: Checagem estrita de tipos sem emitir artefatos
