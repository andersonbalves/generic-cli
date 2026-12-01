# AGENTS.md — `@generic-cli/cli`

Diretrizes obrigatórias para agentes de IA mantendo o Host executável da CLI.

## Regras Arquiteturais

1. **Lazy Loading Estrito de UI:** `src/commander/build-program.ts` e `src/bin.ts` **nunca** podem ter imports estáticos de `react`, `ink`, `@generic-cli/components` ou `src/tui/*` no topo do arquivo. O motor TUI só pode ser carregado via `await import('../tui/tui-launcher.js')` quando a rota resolvida for efetivamente `'tui'`.
2. **Proibição de Import Direto do `ink`:** Utilize apenas os wrappers exportados por `@generic-cli/components` (`mountTui`, `renderTuiToString`, `ThemeProvider`, `KeymapProvider`, `PluginErrorBoundary`).
3. **Instância Única de `react`:** Este pacote é o provedor único da dependência `react` em runtime para todos os plugins com TUI.
4. **Regra do Splash de Despedida:** Nunca exiba o splash de despedida quando `exitCode !== 0` (em caso de erro, exiba apenas o erro formatado e a dica) nem quando `--json` estiver ativo (para não corromper parsers JSON em pipelines).
5. **Uma Tela por Arquivo:** Cada tela TUI do Host deve ficar em seu próprio arquivo em `src/tui/views/`.
