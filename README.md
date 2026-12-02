# Generic CLI — Modular InnerSource POC

POC de uma arquitetura de CLI modularizada em **Node.js 26 LTS** + **TypeScript 7 (`tsc` nativo em Go)** combinando **CommanderJS** (_headless_ + `--help` unificado) e **Ink 8 / React 19** (Design System TUI com Design Tokens, gerenciamento centralizado de teclas e _lazy loading_).

- Arquitetura detalhada: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Distribuição de addons via npm: [docs/ADDON_DISTRIBUTION.md](./docs/ADDON_DISTRIBUTION.md)
- Diagrama Mermaid: [docs/CLI_STRUCTURE.mmd](./docs/CLI_STRUCTURE.mmd)
- Diretrizes para agentes de IA: [AGENTS.md](AGENTS.md) (e `AGENTS.md` dedicado dentro de cada pacote NPM)

---

## Projetos NPM do Workspace

| Projeto                           | Pacote                        | Camada                                                                                    | Documentação                                                                                                  |
| :-------------------------------- | :---------------------------- | :---------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `packages/api`                    | `@generic-cli/api`            | SDK Público (Contratos `apiVersion 3`, `Result`, `StandardSchemaV1`, Permissões, Testing) | [README](./packages/api/README.md) • [AGENTS](./packages/api/AGENTS.md)                                       |
| `packages/components`             | `@generic-cli/components`     | SDK Público TUI (`KeymapProvider`, `MultiSelect`, `TreeView`, Tokens)                     | [README](./packages/components/README.md) • [AGENTS](./packages/components/AGENTS.md)                         |
| `packages/platform-api`           | `@generic-cli/platform-api`   | Contrato Interno Privilegiado (`PlatformContext`, portas de administração)                | [README](./packages/platform-api/README.md) • [AGENTS](./packages/platform-api/AGENTS.md)                     |
| `packages/core`                   | `@generic-cli/core`           | Plataforma (Addon Home + Installer npm, Confiança, Capacidades, `Outbox` + `Worker`)      | [README](./packages/core/README.md) • [AGENTS](./packages/core/AGENTS.md)                                     |
| `packages/modules/addon-manager`  | `@generic-cli/addon-manager`  | PlatformModule (`init/install/uninstall/update/list addon`)                               | [README](./packages/modules/addon-manager/README.md) • [AGENTS](./packages/modules/addon-manager/AGENTS.md)   |
| `packages/modules/config-manager` | `@generic-cli/config-manager` | PlatformModule (`config show/get/set/addon-permissions/…`)                                | [README](./packages/modules/config-manager/README.md) • [AGENTS](./packages/modules/config-manager/AGENTS.md) |
| `packages/cli`                    | `@generic-cli/cli`            | Executável Host (Catálogo Oficial + Commander + Roteador TUI + Splash)                    | [README](./packages/cli/README.md) • [AGENTS](./packages/cli/AGENTS.md)                                       |
| `addons/skills`                   | `@generic-cli/addon-skills`   | Addon built-in (`install/list skill`, atalhos `[s]`/`[a]`/`[v]`)                          | [README](./addons/skills/README.md) • [AGENTS](./addons/skills/AGENTS.md)                                     |
| `examples/community-hello`        | `@community/addon-hello`      | Exemplo de Módulo NPM Externo Legado (`apiVersion: 1`)                                    | [README](./examples/community-hello/README.md) • [AGENTS](./examples/community-hello/AGENTS.md)               |

---

## Como Compilar e Testar

```bash
pnpm run build        # build em paralelo (ordem topológica do workspace)
pnpm test             # 55+ testes (incl. ciclo de vida npm real e interação TUI)
pnpm test:coverage    # suíte completa com cobertura + thresholds (75% linhas / 65% funções)
pnpm lint             # oxlint com as fronteiras arquiteturais dos AGENTS.md
pnpm format:check     # Prettier para md/yaml/json
pnpm format           # aplica formatação Prettier (md/yaml/json)
```

## Hooks de Git (lefthook)

Instalados automaticamente pelo `pnpm install` (script `prepare`) em qualquer clone deste repositório:

| Hook           | Verificações                                                                        | Duração |
| :------------- | :---------------------------------------------------------------------------------- | :------ |
| **pre-commit** | `oxlint` + `prettier --write` nos arquivos staged (`lint-staged`) + suíte de testes | ~4s     |
| **commit-msg** | `commitlint` (conventional commits, cabeçalho ≤ 100 caracteres)                     | <1s     |
| **pre-push**   | `build` + `test:coverage` (thresholds com falha abaixo do mínimo) + `format:check`  | ~6s     |

Válvula de escape pontual: `git commit --no-verify` — apenas em emergências. Addons gerados pelo `init addon` vêm com o mesmo conjunto já configurado.

## Roteiro de Demonstração

### 1. Help Unificado e Execução Headless (com Splash de Despedida apenas no sucesso)

```bash
pnpm cli --help
pnpm cli install --help

# Sucesso -> exibe resultado + splash de despedida
pnpm cli install skill git-commit --scope global

# Modo JSON -> saída JSON limpa (sem splash)
pnpm cli install skill git-commit --json

# Erro -> exibe apenas o erro categorizado + dica (sem splash de despedida)
pnpm cli install skill inexistente
```

### 2. Gerenciamento de Extensões da CLI (`addon`) vs Addons de Domínio (`skill`)

- **`Esc` em 2 níveis:** Cancela operação assíncrona em andamento se houver; caso contrário, volta para a tela anterior ou encerra com o `<FarewellBanner>`.
- **`Space`:** Marca/desmarca múltiplos itens em `<MultiSelectList>` e expande/recolhe categorias em `<TreeView>`.
- **Atalhos de Addon no Footer:** Exibidos dinamicamente (`[s]`, `[a]`, `[v]`, `[n]`).

```bash
# Menu TUI Raiz (navegue com Esc entre subtelas sem fechar a CLI!)
pnpm cli

# MultiSelect de Skills (Space marca várias, [s] muda escopo, [a] muda agente, Esc cancela instalação em curso!)
pnpm cli install skill

# TreeView de Skills por categoria (Space expande/recolhe nós, [v] alterna Árvore <-> Tabela)
pnpm cli list skill --interactive

# Marketplace Oficial de addons na TUI (pressione [n] para configurar um módulo NPM não-oficial!)
pnpm cli install addon

# Configurar módulo NPM não-oficial via headless (dispara auditoria imediata em ~/.generic-cli/outbox/critical-immediate.jsonl)
pnpm cli install addon @acme/meu-addon --trust
```

### 3. Criar um Novo Addon (`init addon` — Wizard TUI ou Headless)

O gerador inspeciona automaticamente o `CURRENT_API_VERSION` e as versões reais instaladas do SDK, criando toda a estrutura modular (`manifest/`, `commands/`, `tui/`, `__tests__/`, `README.md` e `AGENTS.md`):

```bash
# Abre o Wizard TUI passo a passo (use Esc para voltar etapas anteriores!)
pnpm cli init addon

# Modo Headless completo (TUI + Headless)
pnpm cli init addon @meu-time/addon-deploy --command "deploy app" --dir ./addons/deploy

# Modo Headless enxuto (zero dependência de React/Ink)
pnpm cli init addon @meu-time/addon-audit --command "audit check" --headless-only --dir ./addons/audit
```

### 4. Configurações (`~/.generic-cli/config.yaml`) e Temas (`~/.generic-cli/themes/*.yaml`)

```bash
pnpm cli config
pnpm cli config show
pnpm cli config set showFarewell false
pnpm cli config set showFarewell true
```
