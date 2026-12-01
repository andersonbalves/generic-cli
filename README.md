# Generic CLI — Modular InnerSource POC

POC de uma arquitetura de CLI modularizada em **Node.js 26 LTS** + **TypeScript 7 (`tsc` nativo em Go)** combinando **CommanderJS** (*headless* + `--help` unificado) e **Ink 8 / React 19** (Design System TUI com Design Tokens, gerenciamento centralizado de teclas e *lazy loading*).

- Arquitetura detalhada: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Diagrama Mermaid: [docs/CLI_STRUCTURE.mmd](./docs/CLI_STRUCTURE.mmd)
- Diretrizes para agentes de IA: [AGENTS.md](./AGENTS.md) (e `AGENTS.md` dedicado dentro de cada pacote NPM)

---

## Projetos NPM do Workspace

| Projeto | Pacote | Escopo | Documentação |
| :--- | :--- | :--- | :--- |
| `packages/api` | `@generic-cli/api` | SDK Público (Contratos, `Result`, `StandardSchemaV1`, Teclas, Testing) | [README](./packages/api/README.md) • [AGENTS](./packages/api/AGENTS.md) |
| `packages/components` | `@generic-cli/components` | Design System TUI (`KeymapProvider`, `MultiSelect`, `TreeView`, Tokens) | [README](./packages/components/README.md) • [AGENTS](./packages/components/AGENTS.md) |
| `packages/core` | `@generic-cli/core` | Plataforma (`ConfigStore`, Temas YAML, `Outbox` + `Worker`, `PluginRegistry`) | [README](./packages/core/README.md) • [AGENTS](./packages/core/AGENTS.md) |
| `packages/cli` | `@generic-cli/cli` | Executável Host (Commander + Roteador TUI + Splash de Despedida) | [README](./packages/cli/README.md) • [AGENTS](./packages/cli/AGENTS.md) |
| `plugins/skills` | `@generic-cli/plugin-skills` | Plugin Oficial (Instalação em lote, `TreeView`, atalhos `[s]`/`[a]`/`[v]`) | [README](./plugins/skills/README.md) • [AGENTS](./plugins/skills/AGENTS.md) |
| `plugins/plugin-manager` | `@generic-cli/plugin-manager` | Marketplace Oficial + Configuração de Módulos NPM Externos (`[n]`) | [README](./plugins/plugin-manager/README.md) • [AGENTS](./plugins/plugin-manager/AGENTS.md) |
| `examples/community-hello` | `@community/plugin-hello` | Exemplo de Módulo NPM Externo Legado (`apiVersion: 1`) | [README](./examples/community-hello/README.md) • [AGENTS](./examples/community-hello/AGENTS.md) |

---

## Como Compilar e Testar

```bash
pnpm run build
pnpm test
```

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

### 2. Marketplace Oficial vs Módulo NPM Não-Oficial e Atalhos Padronizados
- **`Esc` em 2 níveis:** Cancela operação assíncrona em andamento se houver; caso contrário, volta para a tela anterior ou encerra com o `<FarewellBanner>`.
- **`Space`:** Marca/desmarca múltiplos itens em `<MultiSelectList>` e expande/recolhe categorias em `<TreeView>`.
- **Atalhos de Plugin no Footer:** Exibidos dinamicamente (`[s]`, `[a]`, `[v]`, `[n]`).

```bash
# Menu TUI Raiz (navegue com Esc entre subtelas sem fechar a CLI!)
pnpm cli

# MultiSelect de Skills (Space marca várias, [s] muda escopo, [a] muda agente, Esc cancela instalação em curso!)
pnpm cli install skill

# TreeView de Skills por categoria (Space expande/recolhe nós, [v] alterna Árvore <-> Tabela)
pnpm cli list skill --interactive

# Marketplace Oficial na TUI (pressione [n] para configurar um pacote NPM não-oficial!)
pnpm cli install plugin

# Configurar módulo NPM não-oficial via headless (dispara auditoria imediata em ~/.generic-cli/outbox/critical-immediate.jsonl)
pnpm cli install plugin @acme/meu-plugin --trust
```

### 3. Configurações (`~/.generic-cli/config.yaml`) e Temas (`~/.generic-cli/themes/*.yaml`)
```bash
pnpm cli config
pnpm cli config show
pnpm cli config set showFarewell false
pnpm cli config set showFarewell true
```
