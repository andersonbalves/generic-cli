# AGENTS.md — Workspace Raiz (`poc-ink`)

Guia mestre para agentes de IA operando neste workspace (Node.js 26 LTS + TypeScript 7 `tsc`).

## Visão Geral do Ecossistema (Polyrepo-Ready)

Mesmo estando em um único workspace PNPM durante a POC, **cada projeto NPM foi projetado para residir em repositório dedicado**:
- **Públicos (SDK):** `packages/api` (`@generic-cli/api`) e `packages/components` (`@generic-cli/components`).
- **Plataforma Interna / Padrão:** `packages/core` (`@generic-cli/core`), `packages/plugin-manager` (`@generic-cli/plugin-manager`) e `packages/cli` (`@generic-cli/cli`).
- **Plugins de Domínio Dedicados:** `plugins/skills` (`@generic-cli/plugin-skills`) e `examples/community-hello` (`@community/plugin-hello`).

Antes de alterar qualquer pacote, **leia obrigatoriamente o arquivo `AGENTS.md` local daquele pacote**.

## Regras Globais Inegociáveis

1. **Zero Imports Relativos Entre Pacotes:** Nunca use `../../packages/...`. Use exclusivamente os nomes de pacotes NPM e seus `exports`.
2. **Organização por Domínio e Responsabilidade Única:** Nunca despeje múltiplos componentes, contratos ou serviços num único arquivo em `src/`. Separe em subdiretórios semânticos com 1 responsabilidade por arquivo.
3. **Paradigma Funcional (`Result` / `ResultAsync`):** Plugins nunca devem lançar exceções (`throw`); retornam `Result`/`ResultAsync` com `CliError`.
4. **Teclas Globais vs Atalhos de Plugin:**
   - `Esc` cancela ações assíncronas ativas (`useCancelableAction`) antes de voltar na pilha de telas (`pushBackHandler`).
   - `Space` marca/desmarca em `MultiSelectList` e expande/recolhe nós em `TreeView`.
   - Atalhos customizados de plugins usam apenas `usePluginShortcuts` com teclas não-reservadas.
5. **Despacho Híbrido de Serviços:** Use `track` / `logger.info` para fila não-bloqueante em background (`OutboxDispatcher` + `node:worker_threads`) e `trackImmediate` / `logger.critical` para eventos críticos que exigem confirmação imediata.
6. **Splash de Despedida:** Só deve aparecer quando `exitCode === 0`, `showFarewell === true` e fora de modos de máquina (`--json`, `--help`, `--version`).

## Comandos de Validação

```bash
pnpm run build
pnpm test
```
