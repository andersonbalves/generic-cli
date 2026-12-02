# `@generic-cli/api`

SDK público de contratos, primitivos funcionais e utilitários de teste para desenvolvimento de addons da **Generic CLI** em modelo InnerSource / Polyrepo.

## Responsabilidade

Fornecer contratos estáveis e tipados entre a plataforma (`core`/`cli`) e os addons, sem acoplar autores de addons a bibliotecas de CLI (`commander`) ou TUI (`ink`/`react`).

## Estrutura de Diretórios

```text
src/
├── contracts/       # Interfaces de AddonManifest, CommandDefinition, AddonContext e Ports
├── errors/          # CliError imutável e tabela de códigos de saída POSIX
├── fp/              # Fachada funcional (Result, ResultAsync, safeTry, match) e parseSchema (StandardSchemaV1)
├── keyboard/        # Tipos de teclas reservadas da plataforma vs atalhos livres para addons
├── theme/           # Tipos da Paleta Primitiva e SemanticColorToken
├── testing/         # Harness público createTestContext() exportado em @generic-cli/api/testing
└── __tests__/       # Testes unitários do contrato
```

## Uso Rápido

```typescript
import * as z from 'zod';
import {
  CURRENT_API_VERSION,
  defineAddon,
  defineCommand,
  safeTry,
  ok,
  parseSchema,
} from '@generic-cli/api';

const InputSchema = z.object({ name: z.string().min(1) });

export const manifest = defineAddon({
  id: '@meu-time/meu-addon',
  name: 'Meu Addon',
  version: '1.0.0',
  apiVersion: CURRENT_API_VERSION,
  description: 'Exemplo de addon desacoplado',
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
