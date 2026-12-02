# AGENTS.md — `@generic-cli/cli`

Diretrizes obrigatórias para agentes de IA mantendo o Host executável da CLI.

## Regras Arquiteturais

1. **Zero Imports Estáticos de Extensões:** Este pacote NÃO importa `@generic-cli/plugin-manager`, `@generic-cli/config-manager`, `@generic-cli/plugin-skills` nem nenhum plugin no topo de nenhum arquivo. Descoberta: catálogo oficial (`src/plugins/official-catalog.ts`) + registro do plugin home; carregamento: `import()` dinâmico (`src/builtin/load-builtins.ts` e `load-installed-plugin` no core). As dependências desses pacotes em `package.json` existem apenas para empacotamento.
2. **Catálogo Único (Whitelist):** `src/plugins/official-catalog.ts` é a única fonte de "plugin oficial" (whitelist + marketplace + built-ins). O match é pelo `name` do `package.json` instalado — nunca pelo `id` declarado no manifesto do plugin.
3. **Lazy Loading Estrito de UI:** `src/commander/build-program.ts` e `src/bin.ts` nunca têm imports estáticos de `react`, `ink`, `@generic-cli/components` ou `src/tui/*`. O motor TUI só é carregado via `await import('../tui/tui-launcher.js')` quando a rota resolvida for `'tui'`.
4. **Proibição de Import Direto do `ink`:** Utilize apenas os wrappers exportados por `@generic-cli/components` (`mountTui`, `renderTuiToString`, `ThemeProvider`, `KeymapProvider`, `PluginErrorBoundary`).
5. **Instância Única de `react`:** Antes de carregar qualquer extensão, instale o redirect de peer dependencies (`installPeerDependencyRedirect`) para que imports de `react`/`ink`/SDK vindos do plugin home resolvam para as cópias do host.
6. **Host Sem Domínio:** Comandos nativos não existem aqui — `config` é um PlatformModule (`@generic-cli/config-manager`). Este pacote só compõe: runtime + registro + Commander + TUI shell.
7. **Regra do Splash de Despedida:** Nunca exiba o splash quando `exitCode !== 0` nem com `--json` ativo. Erros de validação do Commander saem com exit 2 (VALIDATION).
8. **Uma Tela por Arquivo:** Cada tela TUI do Host fica em seu próprio arquivo em `src/tui/views/`.

## Verificação

```bash
pnpm --filter @generic-cli/cli run build
node --test dist/__tests__/*.test.js
```
