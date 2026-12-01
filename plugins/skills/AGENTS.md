# AGENTS.md — `@generic-cli/plugin-skills`

Diretrizes obrigatórias para agentes de IA trabalhando neste plugin (pronto para repositório dedicado).

## Regras para Autores/Agentes de Plugin

1. **Dependências Permitidas:** Este plugin só interage com a plataforma via `@generic-cli/api` e `@generic-cli/components` (declarados em `peerDependencies`, junto com `react`). É **proibido** importar `ink`, `commander`, `@generic-cli/core` ou `@generic-cli/cli`.
2. **Estágio 1 Puro (`src/manifest/`):** O arquivo de manifesto não pode importar `zod`, `react`, `@generic-cli/components` nem arquivos de `commands/` ou `tui/` no topo. Use sempre `() => import(...)` em `loadHeadless` e `loadTui`.
3. **Zero `throw`:** Handlers em `src/commands/` devem retornar `Result` ou `ResultAsync` usando `safeTry` e `parseSchema`, nunca lançando exceções.
4. **Teclas e Atalhos TUI:**
   - Nunca capture `Esc` manualmente para sair; use `useCancelableAction()` para operações assíncronas canceláveis.
   - Registre atalhos específicos da tela exclusivamente via `usePluginShortcuts` para que apareçam automaticamente no `<KeyHintBar>`.
5. **Testes Isolados:** Escreva testes em `src/__tests__/` utilizando `createTestContext()` de `@generic-cli/api/testing`.
