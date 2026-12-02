# AGENTS.md — Workspace Raiz (`poc-ink`)

Guia mestre para agentes de IA operando neste workspace (Node.js 26 LTS + TypeScript 7 `tsc`).

## Visão Geral do Ecossistema (Polyrepo-Ready)

Mesmo estando em um único workspace PNPM durante a POC, **cada projeto NPM foi projetado para residir em repositório dedicado**:
- **Públicos (SDK):** `packages/api` (`@generic-cli/api`) e `packages/components` (`@generic-cli/components`).
- **Plataforma Interna:** `packages/core` (`@generic-cli/core`) e `packages/cli` (`@generic-cli/cli`).
- **Contrato Privilegiado (interno):** `packages/platform-api` (`@generic-cli/platform-api`) — consumo exclusivo de PlatformModules.
- **PlatformModules (padrão da plataforma):** `packages/modules/addon-manager` (`@generic-cli/addon-manager`) e `packages/modules/config-manager` (`@generic-cli/config-manager`).
- **Addons de Domínio Dedicados:** `addons/skills` (`@generic-cli/addon-skills`) e `examples/community-hello` (`@community/addon-hello`).

Antes de alterar qualquer pacote, **leia obrigatoriamente o arquivo `AGENTS.md` local daquele pacote**.

## Regras Globais Inegociáveis

1. **Zero Imports Relativos Entre Pacotes:** Nunca use `../../packages/...`. Use exclusivamente os nomes de pacotes NPM e seus `exports`.
2. **Duplo Desacoplamento:** O host não importa estaticamente nenhum addon/módulo (descoberta pelo catálogo oficial e pelo addon home); addons só falam com `@generic-cli/api` + `@generic-cli/components` (nunca com `core`, `cli` ou `platform-api`).
3. **Confiança e Permissões são do Host:** `trustTier` (`builtin`/`official`/`community`) é calculado pelo host (catálogo + origem + lockfile), nunca lido do manifesto ou do `config.yaml`. Capacidades (`auth`, `env`) seguem `capability-policy.ts`; portas negadas devolvem `CAPABILITY_DENIED`.
4. **Organização por Domínio e Responsabilidade Única:** Nunca despeje múltiplos componentes, contratos ou serviços num único arquivo em `src/`. Separe em subdiretórios semânticos com 1 responsabilidade por arquivo.
5. **Paradigma Funcional (`Result` / `ResultAsync`):** Addons nunca devem lançar exceções (`throw`); retornam `Result`/`ResultAsync` com `CliError`.
6. **Teclas Globais vs Atalhos de Addon:**
   - `Esc` cancela ações assíncronas ativas (`useCancelableAction`) antes de voltar na pilha de telas (`pushBackHandler`).
   - `Space` marca/desmarca em `MultiSelectList` e expande/recolhe nós em `TreeView`.
   - Atalhos customizados de addons usam apenas `useAddonShortcuts` com teclas não-reservadas.
7. **Espaço de Comandos:** `config` é raiz reservada de PlatformModules; `install`/`list`/`init`/`uninstall`/`update` são grupos governados (um substantivo por addon); fora deles, o addon declara `commandPrefix` exclusivo.
8. **Despacho Híbrido de Serviços:** Use `track` / `logger.info` para fila não-bloqueante em background (`OutboxDispatcher` + `node:worker_threads`) e `trackImmediate` / `logger.critical` para eventos críticos que exigem confirmação imediata.
9. **Splash de Despedida:** Só deve aparecer quando `exitCode === 0`, `showFarewell === true` e fora de modos de máquina (`--json`, `--help`, `--version`).

## Comandos de Validação

```bash
pnpm run build
pnpm test
```
