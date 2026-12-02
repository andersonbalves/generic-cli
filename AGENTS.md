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
pnpm lint           # oxlint (.oxlintrc.json codifica as fronteiras destas regras)
pnpm format:check   # Prettier para md/yaml/json
```

## Convenções de Engenharia

1. **Variáveis de ambiente com prefixo único `GENERIC_CLI_*`** (ex.: `GENERIC_CLI_HOME`, `GENERIC_CLI_DEV_ADDONS`, `GENERIC_CLI_AUTH_TOKEN`, `GENERIC_CLI_UNAUTHENTICATED`, `GENERIC_CLI_LOG_LEVEL`, `GENERIC_CLI_DEBUG_TELEMETRY`, `GENERIC_CLI_THEME`, `GENERIC_CLI_AUTH_SCOPES`). Nunca introduza variáveis `CLI_*` novas.
2. **Fronteiras de importação garantidas por lint:** `.oxlintrc.json` proíbe `ink`/`commander` fora da CLI, `@generic-cli/core`/`cli` em addons, `react`/`ink` em `bin.ts`/`build-program.ts` (Estágio 1) e `neverthrow`/`ts-pattern` diretos em extensões (use a fachada de `@generic-cli/api`).
3. **Fonte única por conceito:** paletas de tema (`@generic-cli/api`), larguras de tabela (`computeColumnWidths`), defaults de configuração (schema zod), regex de scaffold (`scaffold-schema.ts`) e padrões de redação de segredos (`pii-sanitizer.ts`) não devem ser duplicados.
4. **Versões `0.x`:** pacotes do workspace seguem versionamento `0.x` enquanto a POC não estabilizar; mudanças incompatíveis de contrato exigem nova `apiVersion`.
5. **Hooks de Git (lefthook):** pre-commit (lint-staged + testes), commit-msg (commitlint) e pre-push (build + cobertura com thresholds) são instalados pelo `pnpm install` e devem passar antes de qualquer merge; `git commit --no-verify` é válvula de escape pontual, nunca rotina. Addons gerados pelo scaffold trazem o mesmo conjunto.
