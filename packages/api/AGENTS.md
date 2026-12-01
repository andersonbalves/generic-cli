# AGENTS.md — `@generic-cli/api`

Diretrizes obrigatórias para agentes de IA trabalhando neste pacote (repositório público de contratos).

## Fronteiras Arquiteturais Estritas

1. **Zero Dependência de Runtime Visual ou CLI:** É terminantemente **proibido** adicionar `ink`, `react`, `commander`, `@generic-cli/core` ou `@generic-cli/cli` em `dependencies`, `peerDependencies` ou `devDependencies`.
2. **Estabilidade de Contrato (Sem Breaking Changes):** Qualquer mudança incompatível em `PluginManifest` ou `PluginContext` exige incremento de `CURRENT_API_VERSION` e preservação do tipo anterior (`LegacyPluginManifestV*`) para que o `@generic-cli/core` possa fornecer adaptadores na janela de depreciação.
3. **Validação Agnóstica (`StandardSchemaV1`):** Nunca exponha tipos nominais internos de validadores específicos (ex.: `z.ZodType`) nas assinaturas públicas; utilize sempre `StandardSchemaV1` em `src/fp/schema-parser.ts` para evitar conflito de versões entre repositórios distintos.
4. **Uma Responsabilidade por Arquivo:** Mantenha cada porta, erro ou tipo em seu arquivo dedicado dentro das pastas de domínio (`contracts/`, `errors/`, `fp/`, `keyboard/`, `theme/`, `testing/`). Evite lógica de implementação em `src/index.ts`.
5. **Zero `throw`:** Funções utilitárias deste pacote nunca devem lançar exceções; retorne sempre `Result<T, CliError>` ou `ResultAsync<T, CliError>`.

## Verificação

Sempre valide alterações rodando:
```bash
pnpm --filter @generic-cli/api run build
node --test dist/__tests__/*.test.js
```
