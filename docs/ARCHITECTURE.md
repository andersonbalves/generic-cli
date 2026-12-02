# Arquitetura da CLI Modular (InnerSource POC)

Documento consolidado de arquitetura para a **Generic CLI** voltada ao modelo **InnerSource / Polyrepo**, combinando **CommanderJS** (execução _headless_ e `--help` unificado) e **Ink 8 / React 19** (interface TUI consistente com Design Tokens e mapa global de teclas), sobre uma base funcional segura em **Node.js 26 LTS** e **TypeScript 7 (`tsc` nativo em Go)**.

---

## 1. Objetivos e Princípios Arquiteturais

1. **Desacoplamento Bidirecional e Polyrepo-Ready:** Times desenvolvem addons em repositórios próprios sem alterar o código _core_ da CLI, enquanto o time mantenedor atualiza dependências críticas (`commander`, `ink`, `zod`) para mitigar CVEs sem gerar _breaking changes_ nos addons.
2. **Organização por Domínio e Responsabilidade Única:** Cada pacote separa suas responsabilidades em subdiretórios semânticos (`contracts/`, `commands/`, `tui/`, `outbox/`, `keymap/`, etc.), mantendo estritamente **1 componente, contrato ou serviço por arquivo**.
3. **Lazy Loading Estrito em 2 Estágios:** Nenhum código pesado de addon ou motor gráfico (`react`/`ink`) é carregado no boot. Apenas manifestos estáticos leves são lidos na partida; módulos executáveis entram na memória via `import()` dinâmico apenas quando acionados.
4. **Erros como Valores (Zero `throw` por Contrato):** Toda comunicação entre addons e plataforma usa tipos funcionais (`Result` / `ResultAsync` / `safeTry`) e erros estruturados (`CliError`), apoiados por uma rede de segurança no Host (`try/catch` global e `<AddonErrorBoundary>`).
5. **Experiência Progressiva (TUI ↔ Headless) e Padrão Global de Teclas:** A mesma árvore de comandos atende automações CI/CD (`--json`, `--no-tui`) e terminais humanos (TUI), com comportamento padronizado para teclas reservadas (`Esc` em 2 níveis, `Space`, `Enter`) e atalhos customizados de addons exibidos automaticamente no rodapé.
6. **Despacho Híbrido de Serviços (Fila Background + Worker vs Imediato):** Logs e telemetria comuns são enfileirados em O(1) e processados fora da thread principal via `node:worker_threads` + JSONL Outbox, enquanto eventos críticos de auditoria/falha aguardam confirmação imediata.

---

## 2. Stack Tecnológica Definida

| Camada / Ferramenta          | Escolha                                                                   | Motivação                                                                                                                                                                        |
| :--------------------------- | :------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Runtime**                  | **Node.js 26 LTS**                                                        | Compatibilidade universal com `npm install`, `npx`, `node:worker_threads` e esteiras CI/CD corporativas.                                                                         |
| **Linguagem / Build**        | **TypeScript 7 (`tsc` em Go)**                                            | Compilador nativo em Go com altíssima performance de checagem de tipos e geração de `.d.ts` independentes.                                                                       |
| **Gerenciamento de Pacotes** | **PNPM / NPM Workspaces** _(Polyrepo-ready)_                              | Isolamento estrito via `exports` e `peerDependencies`, permitindo extrair qualquer pacote para repositório próprio sem refatoração.                                              |
| **Base Funcional**           | **`neverthrow` + `ts-pattern`** _(encapsulados em `@generic-cli/api`)_    | Zero dependências transitivas; entregam `ResultAsync`, `safeTry` (`yield*` estilo `?` do Rust) e _Pattern Matching_ exaustivo.                                                   |
| **Validação de Runtime**     | **`zod` v4 + `Standard Schema` (`~standard`)**                            | Zod v4 (zero dependências) valida configurações, temas YAML e inputs; `@generic-cli/api` aceita `StandardSchemaV1` para evitar conflitos de versão entre repositórios distintos. |
| **Motor Headless / CLI**     | **`commander`** _(isolado em `@generic-cli/cli`)_                         | Montagem dinâmica de subcomandos mesclados e geração instantânea de `--help` unificado.                                                                                          |
| **Motor TUI**                | **`ink` 8 + `react` 19** _(isolados em `@generic-cli/components` e host)_ | Renderização reativa no terminal com Design Tokens, `KeymapProvider` e testes determinísticos via `renderToString`.                                                              |

---

## 3. Estrutura de Camadas, Pacotes e Domínios Internos

### 3.1. Camada Pública (SDK Estável para Autores de Addons)

Projetada para viver em repositórios públicos, **100% cega a `core` e `cli`**:

- **`@generic-cli/api`** (`packages/api`):
  - `src/contracts/`: `AddonManifest`, `CommandDefinition`, `AddonContext`, `AuthPort`, `LoggerPort`, `TelemetryPort`, `ConfigPort`.
  - `src/errors/`: `CliError` imutável e tabela `ERROR_EXIT_CODES` (incluindo `CANCELLED: 130`).
  - `src/fp/`: Fachada funcional (`Result`, `ResultAsync`, `safeTry`, `match`) e `parseSchema` sobre `StandardSchemaV1`.
  - `src/keyboard/`: Tipagem `ReservedPlatformKey` vs `AddonShortcutKey` (bloqueando colisão de teclas em tempo de compilação).
  - `src/theme/`: Contratos de `ThemePalette` e `SemanticColorToken`.
  - `src/testing/` (`@generic-cli/api/testing`): Harness público `createTestContext()` para testes unitários de addons sem depender de `core` ou `cli`.
- **`@generic-cli/components`** (`packages/components`):
  - `src/theme/`: Paletas nativas (`dark`, `light`, `dracula`, `catppuccin`, `tokyo-night`), `ThemeProvider` e `useTheme`.
  - `src/keymap/`: `KeymapProvider` (roteador global de teclado e `Esc` em 2 níveis), `useCancelableAction` e `useAddonShortcuts`.
  - `src/layout/`: `Stack`, `Row`, `Panel`, `Divider`, `KeyHintBar` (rodapé dinâmico) e `FarewellBanner`.
  - `src/data-display/`: `Text`, `Badge`, `StatusAlert`, `Spinner`, `DataTable` e `TreeView`.
  - `src/inputs/`: `SelectList`, `MultiSelectList` e `TextInput`.
  - `src/boundary/` e `src/runtime/`: `AddonErrorBoundary`, `mountTui` e `renderTuiToString`.

### 3.2. Camada Plataforma / Host (Interna — `packages/`)

- **`@generic-cli/core`** (`packages/core` — zero dependência de `ink` ou `commander`):
  - `src/config/`: `CliConfigStore` gerenciando `~/.generic-cli/config.yaml` (seção global `cli:` + preservação das chaves raiz por nome de addon).
  - `src/themes/`: Descoberta automática de temas do usuário em `~/.generic-cli/themes/*.yaml` com fallback seguro para `dark`.
  - `src/outbox/`, `src/telemetry/`, `src/logging/`: `OutboxDispatcher` híbrido + sanitização de segredos em `node:worker_threads`.
  - `src/addons/` e `src/runtime/`: `AddonRegistry`, matriz de `apiVersion` (`v3` ativa, `v2`/`v1` depreciadas via adaptadores), `AddonHome` + `AddonInstaller` via npm, loader de dev (`GENERIC_CLI_DEV_ADDONS`) e `CoreRuntime` com _Host Safety Net_.
- **`@generic-cli/platform-api`** (`packages/platform-api` — contrato interno privilegiado):
  - `PlatformContext` (estende `AddonContext`), `AddonAdminPort` (install/uninstall/update/list/permissões), `SettingsAdminPort` e `CatalogEntry`. Consumo exclusivo de PlatformModules; addons de domínio nunca o importam.
- **`@generic-cli/addon-manager`** (`packages/modules/addon-manager` — PlatformModule):
  - Opera sobre o substantivo **`addon`** (`init`, `install`, `uninstall`, `update`, `list` + `addon`), evitando confusão com "plugins" de agentes de IA (deixando o termo `plugin` livre para addons de domínio).
  - **Instalação real via npm:** o addon home (`~/.generic-cli/addons/`) é um projeto npm gerenciado pela CLI (lockfile com `resolved` + `integrity`); origens aceitas: registry e `.tgz` local — specs git/URL são rejeitadas. Veja [ADDON_DISTRIBUTION.md](./ADDON_DISTRIBUTION.md).
  - **Gerador de Scaffold (`init addon`):** Wizard TUI ou _headless_ com introspecção de `CURRENT_API_VERSION` e versões reais do SDK; gera `commandPrefix` quando o comando está fora dos grupos governados.
- **`@generic-cli/config-manager`** (`packages/modules/config-manager` — PlatformModule):
  - Dono da raiz reservada `config` (`show`, `get`, `set`, `addon-enable/disable`, `addon-permissions`, `reset`), com concessão/revogação de capacidades por addon.
- **`@generic-cli/cli`** (`packages/cli` — Host sem domínio):
  - `src/addons/official-catalog.ts`: catálogo único oficial (whitelist + vitrine + built-ins); confiança calculada pelo `name` do pacote + origem + lockfile, nunca pelo manifesto.
  - `src/builtin/load-builtins.ts`: resolução lazy dos módulos/addons built-in (zero imports estáticos de extensões).
  - `src/commander/`: Construtor da árvore Commander sobre manifestos leves, formatador _headless_ e `farewell-printer.ts`.
  - `src/tui/`: `tui-launcher.tsx` (carregado apenas sob demanda) e views isoladas em `src/tui/views/` (`RootShellView`, `GroupSelectorView`, `CommandHostContainer`).

### 3.3. Camada de Addons de Domínio (`addons/` e Externos)

- **`@generic-cli/addon-skills`** (`addons/skills`): Addon oficial de domínio gerenciando skills de agentes de IA (`install skill` com `<MultiSelectList>` e cancelamento `Esc`, `list skill` com `<TreeView>` expansível via `Space`).
- **`@community/addon-hello`** (`examples/community-hello`): Exemplo externo usando `apiVersion: 1` para comprovar a governança de depreciação e carregamento dinâmico.

---

## 4. Diagramas da Arquitetura

### 4.1. Visão Executiva de Alto Nível — As 4 Fronteiras (Público Não-Técnico)

> **Por que este formato?** Diagramas de _Blocos Compostos (`flowchart TB` estilizado por zonas)_ são mais claros para apresentações executivas do que grafos técnicos de dependência: eles mostram visualmente **quem é dono do quê** e **onde fica a "tomada padrão" (`api`)** que permite a vários times entregarem funcionalidades sem fila de espera no time central.

```mermaid
flowchart TB
  subgraph CoreZone["1. CORE — Plataforma Central (Time Mantenedor)"]
    direction LR
    cliMod["cli\nPorta de entrada do usuário\n(Terminal Visual e Linha de Comando)"]
    coreMod["core\nSegurança, Configurações,\nTemas e Telemetria"]
    pmMod["addon-manager\nMarketplace Oficial e\nGerador de Novos Addons"]
  end

  subgraph ApiZone["2. API — Ponte Pública e Guia de Estilo (Contrato Estável)"]
    direction LR
    apiMod["api\nRegras de comunicação\ne contratos padronizados"]
    compMod["components\nCatálogo visual unificado\n(Tabelas, Menus, Cores e Atalhos)"]
  end

  subgraph ExtensionsZone["Ecossistema de Funcionalidades (Desacoplado do Core)"]
    direction LR
    subgraph OfficialZone["3. OFFICIAL-ADDONS (Times Internos / Homologados)"]
      skillMod["skills\nGestão de Skills para Agentes de IA"]
    end

    subgraph CommunityZone["4. COMMUNITY-ADDONS (Terceiros / Experimentais via NPM)"]
      commMod["community-hello\nExtensão externa instalada\nsob confirmação do usuário"]
    end
  end

  CoreZone ==>|"Fornece e garante estabilidade"| ApiZone
  OfficialZone ==>|"Conecta-se apenas à ponte pública\n(sem alterar o Core)"| ApiZone
  CommunityZone -.->|"Modelo cooperativo:\nguarda e controle de permissão"| ApiZone

  classDef coreStyle fill:#1e293b,stroke:#38bdf8,stroke-width:2px,color:#f8fafc
  classDef apiStyle fill:#0f3d3e,stroke:#2dd4bf,stroke-width:2px,color:#f0fdfa
  classDef officialStyle fill:#1e3a2f,stroke:#4ade80,stroke-width:2px,color:#f0fdf4
  classDef communityStyle fill:#3b2f1e,stroke:#facc15,stroke-width:2px,color:#fefce8

  class cliMod,coreMod,pmMod coreStyle
  class apiMod,compMod apiStyle
  class skillMod officialStyle
  class commMod communityStyle
```

---

### 4.2. Grafo Técnico de Dependências entre Pacotes NPM

```mermaid
flowchart LR
  subgraph Host["Fronteira core (packages/)"]
    cli["@generic-cli/cli\n(Commander + TUI Views + Farewell)"]
    core["@generic-cli/core\n(Config YAML, Themes, Outbox Worker, Registry)"]
    pm["@generic-cli/addon-manager\n(init/install/list addon)"]
  end

  subgraph Public["Fronteira api (packages/)"]
    api["@generic-cli/api\n(Contratos, Result, StandardSchemaV1, KeyTypes)"]
    components["@generic-cli/components\n(Design System Ink + KeymapProvider)"]
  end

  subgraph Official["Fronteira official-addons (addons/)"]
    skills["@generic-cli/addon-skills\n(install/list skill)"]
  end

  subgraph Community["Fronteira community-addons (examples/ & NPM)"]
    hello["@community/addon-hello\n(Trust: Community | apiVersion: 1)"]
  end

  cli -->|"usa"| core
  cli -->|"carrega módulo padrão"| pm
  cli -->|"monta árvore de manifestos"| api
  cli -.->|"lazy import() TUI"| components
  core -.->|"implementa AddonContext"| api
  components -->|"usa tokens e tipos de tecla"| api
  pm -.->|"implementa e inspeciona versões"| api
  pm -->|"usa UI e Wizard"| components

  cli -.->|"lazy import() sob demanda"| skills
  cli -.->|"lazy import() via registro externo"| hello

  skills -.->|"implementa e usa"| api
  skills -->|"usa UI e atalhos"| components
  hello -.->|"implementa v1 legado"| api
```

---

### 4.3. Fluxo de Decisão: Roteamento Progressivo, Cancelamento `Esc` e Splash de Despedida

```mermaid
flowchart TD
  Start(["Execução: generic-cli ..."]) --> Boot["Core carrega ~/.generic-cli/config.yaml\nCommander monta árvore com Manifestos Leves (Estágio 1)"]

  Boot -->|"-h / --help / --version"| Help["Exibe Help Unificado\n(Zero lazy import, sem splash, exit 0)"]
  Boot -->|"Sem argumentos em TTY"| RootTUI["Lazy load TUI Host\nAbre RootShellView + KeymapProvider"]
  Boot -->|"Grupo compartilhado: 'install' ou 'init'"| GroupTUI["Em TTY: abre GroupSelectorView\nEm CI: exibe Help do grupo"]
  Boot -->|"Comando folha (ex: 'init addon' ou 'install skill')"| Mode{"resolveMode(input, env)"}

  Mode -->|"TUI (sem arg obrigatório em TTY)"| MountAddonTUI["Lazy import da View do Addon\nEnvolve em ThemeProvider + KeymapProvider + AddonErrorBoundary"]
  MountAddonTUI --> EscCheck{"Usuário pressiona Esc"}
  EscCheck -->|"Ação assíncrona ativa"| CancelOnly["Nível 1: AbortController.abort()\nCancela apenas a operação sem fechar a tela"]
  EscCheck -->|"Ocioso + histórico > 0"| PopNav["Nível 2: Volta para etapa/tela anterior"]
  EscCheck -->|"Ocioso na raiz / Concluído"| ExitTUI["Encerra TUI"]

  Mode -->|"Headless (args informados / CI / --json)"| RunHeadless["Lazy import apenas do Handler Headless\n(React/Ink NÃO entram na RAM)"]
  RunHeadless --> Outcome{"Result<Output, CliError>"}

  Outcome -->|"Ok (exitCode = 0)"| CheckFarewell{"showFarewell && !json?"}
  ExitTUI -->|"exitCode = 0"| CheckFarewell
  CheckFarewell -->|"Sim"| Farewell["Exibe FarewellBanner / Splash de Despedida\nFlush assíncrono do Outbox"]
  CheckFarewell -->|"Não (--json ou desativado)"| CleanExit["Flush Outbox e encerra (exit 0)"]

  Outcome -->|"Err (exitCode != 0)"| ErrorOut["Exibe apenas CliError + Dica (sem splash)\nRegistra telemetria e encerra com exitCode categorizado"]
```

---

### 4.4. Diagramas de Sequência dos Fluxos Principais

#### 4.4.1. Boot Instantâneo e Lazy Loading em 2 Estágios (`--help` vs Execução)

```mermaid
sequenceDiagram
  autonumber
  actor U as Usuário
  participant CLI as cli
  participant Core as core (Registry + Config)
  participant Skills as official-addons (skills)
  participant Comp as components (Ink/React)

  U->>CLI: Executa comando no terminal
  CLI->>Core: Lê ~/.generic-cli/config.yaml
  CLI->>Skills: Lê apenas Manifesto Puro (Estágio 1 - metadados leves)
  Core-->>CLI: Valida apiVersion e mescla árvore de subcomandos

  alt Apenas consulta de ajuda (-h / --help)
    CLI-->>U: Exibe Help unificado em milissegundos (sem carregar addons ou React)
  else Execução Headless (ex: install skill git-commit)
    CLI->>Skills: await loadHeadless() (Estágio 2 - carrega só o comando alvo)
    Skills->>Core: Valida sessão (auth) e executa lógica funcional (ResultAsync)
    Skills-->>CLI: Retorna Ok(InstalledSkill)
    CLI-->>U: Imprime resultado + Splash de Despedida (React nunca entrou na RAM)
  else Execução TUI Interativa (ex: install skill sem argumentos)
    CLI->>Comp: await import(tui-launcher) + ThemeProvider + KeymapProvider
    CLI->>Skills: await loadTui() (monta InstallSkillView dentro de AddonErrorBoundary)
    Comp-->>U: Renderiza MultiSelectList estilizado com o tema ativo
  end
```

#### 4.4.2. Cancelamento `Esc` em 2 Níveis e Despacho Híbrido (Fila Worker vs Imediato)

```mermaid
sequenceDiagram
  autonumber
  actor U as Usuário
  participant Keymap as components (KeymapProvider)
  participant Addon as Addon Ativo (TUI)
  participant Core as core (Telemetry / Logger)
  participant Worker as Worker Thread + Outbox JSONL

  U->>Addon: Inicia ação assíncrona (Enter)
  Addon->>Keymap: registerCancelableAction(AbortController)

  opt Usuário pressiona Esc durante a execução (Nível 1)
    U->>Keymap: Tecla Esc
    Keymap->>Addon: abortController.abort()
    Addon-->>U: Interrompe apenas a operação e mantém a tela aberta
  end

  alt Evento Comum de Baixa Criticidade (ex: skill instalada)
    Addon->>Core: telemetry.track("skill.installed") + logger.info(...)
    Core-->>Addon: Push O(1) em memória (< 0.01ms, não trava a TUI)
    Core-->>Worker: Lote assíncrono (.unref) -> mascara segredos fora da thread principal
    Worker-->>Worker: Grava em background-queue.jsonl
  else Evento Crítico de Auditoria/Segurança (ex: install addon @foo/bar --trust)
    Addon->>Core: await telemetry.trackImmediate(...) + logger.critical(...)
    Core->>Worker: Gravação imediata aguardada em critical-immediate.jsonl
    Worker-->>Core: Confirmação de escrita
    Core-->>Addon: Result Ok
  end

  U->>Keymap: Tecla Esc com tela ociosa (Nível 2)
  Keymap-->>U: Volta para tela anterior (ou encerra com FarewellBanner)
```

#### 4.4.3. Ciclo InnerSource: Criação Auto-Alinhada de Addon (`init addon`)

```mermaid
sequenceDiagram
  autonumber
  actor Dev as Dev de Outro Time
  participant CLI as cli
  participant PM as addon-manager (Scaffolder)
  participant SDK as api + components (Instalados)
  participant FS as Novo Repositório do Addon

  Dev->>CLI: generic-cli init addon
  CLI->>PM: Abre Wizard TUI (6 passos com retorno via Esc) ou lê flags headless
  PM->>SDK: Introspecção em runtime (CURRENT_API_VERSION + versões reais dos package.json)
  SDK-->>PM: Retorna apiVersion atual e faixas exatas de peerDependencies
  PM->>FS: Gera manifest/, commands/, tui/, __tests__/, README.md e AGENTS.md
  PM-->>Dev: Exibe instruções prontas de build e teste local

  Dev->>FS: pnpm install && pnpm run build && pnpm test (usa @generic-cli/api/testing)
  Dev->>CLI: GENERIC_CLI_DEV_ADDONS=./novo-addon generic-cli <novo-comando>
  CLI-->>Dev: Carrega e executa o novo addon sem tocar no repositório do Core
```

---

## 5. Sistema Centralizado de Teclas e Consistência TUI (`@generic-cli/components`)

### 5.1. Padrão Global de Teclas (`KeymapProvider`)

1. **Teclas Reservadas pela Plataforma (`ReservedPlatformKey`):**
   - **`Esc` em 2 Níveis:**
     - _Nível 1 (Cancelamento de Ação):_ Telas registram tarefas assíncronas com `useCancelableAction()`. Se uma operação estiver em curso quando o usuário pressiona `Esc`, o `AbortSignal` é disparado interrompendo apenas a tarefa (o rodapé destaca automaticamente `[Esc] Cancelar (<ação>)`).
     - _Nível 2 (Navegação / Saída):_ Se nenhuma operação estiver rodando, desempilha o histórico registrado via `pushBackHandler` (ex.: voltando um passo no Wizard `init addon` ou voltando ao Menu Raiz) ou encerra a TUI.
   - **`Space`:** Seleciona/desmarca itens em `<MultiSelectList>` e expande/recolhe nós em `<TreeView>`.
   - **`↑ / ↓` e `Enter`:** Navegação vertical e confirmação padrão.
   - **`t` e `q`:** Alternância ao vivo de tema e saída rápida quando nenhum `<TextInput>` está em foco.
2. **Atalhos Customizados de Addons (`useAddonShortcuts`):**
   - O tipo `AddonShortcutKey = Exclude<AlphanumericChar, ReservedPlatformKey>` impede em tempo de compilação que um addon tente sobrescrever teclas reservadas.
   - Atalhos registrados pela tela ativa aparecem automaticamente no rodapé `<KeyHintBar>` já no primeiro frame renderizado.

### 5.2. Design Tokens em 3 Camadas e `~/.generic-cli/themes/*.yaml`

- **Camada 1 (Paleta Primitiva):** 12 cores hexadecimais definidas nos presets (`dark`, `light`, `dracula`, `catppuccin`, `tokyo-night`) ou em arquivos customizados do usuário em **`~/.generic-cli/themes/*.yaml`**, descobertos automaticamente pelo `CoreRuntime`.
- **Camada 2 (`SemanticColorToken`):** Tokens semânticos estritos (`'fg.primary'`, `'accent.brand'`, `'status.success'`, `'border.focus'`, etc.) exigidos nas props de `@generic-cli/components`.
- **Camada 3 (Componentes):** `<Panel>`, `<DataTable>`, `<TreeView>`, `<MultiSelectList>`, `<StatusAlert>` e `<FarewellBanner>` já estilizados por padrão.

---

## 6. Configuração Unificada (`~/.generic-cli/config.yaml`)

O `CliConfigStore` gerencia um único arquivo YAML estruturado para suportar tanto preferências globais da CLI quanto futuras configurações declaradas por cada addon sem _breaking changes_:

```yaml
# Preferências globais da CLI (gerenciadas via `generic-cli config` TUI e headless)
cli:
  theme: dark
  allowAddonInstall: true
  allowCommunityAddons: true
  telemetryEnabled: true
  showFarewell: true
  installedAddons:
    - packageName: '@generic-cli/addon-skills'
      trustTier: official
      enabled: true
      installedAt: '2026-01-01T00:00:00.000Z'
    - packageName: '@generic-cli/addon-manager'
      trustTier: official
      enabled: true
      installedAt: '2026-01-01T00:00:00.000Z'

# Raízes por nome de addon: preservadas integralmente pelo Core e lidas via ctx.config.getAddonSettings()
'@generic-cli/addon-skills':
  defaultScope: global
```

---

## 7. Despacho Híbrido de Serviços (Fila Background vs Envio Imediato)

Embora a execução JavaScript no Node.js ocorra em uma thread principal, `LoggerPort` e `TelemetryPort` combinam responsividade máxima na TUI com garantia de entrega em eventos críticos:

1. **Fila em Background (`telemetry.track`, `logger.debug/info/warn/error`):**
   - Faz apenas `.push()` em memória O(1) (< 0.01ms) sem bloquear renderizações do Ink.
   - Um lote assíncrono (agendado com timer `.unref()` para nunca travar o encerramento do processo) envia os registros a uma **`Worker Thread` (`node:worker_threads`)** que serializa o lote e mascara segredos/tokens (`[REDACTED_SECRET]`) fora da thread principal, gravando via I/O assíncrono em `~/.generic-cli/outbox/background-queue.jsonl`.
2. **Envio Crítico Imediato (`telemetry.trackImmediate`, `logger.critical`):**
   - Ignora o buffer de espera e realiza gravação aguardada (`await`) em `~/.generic-cli/outbox/critical-immediate.jsonl` — utilizado, por exemplo, na auditoria de configuração de módulos NPM não-oficiais com `--trust` e em falhas não tratadas capturadas pelo _Host Safety Net_.

---

## 8. Governança de Addons e Scaffolder Auto-Alinhado (`init addon`)

### 8.1. Confiança, Catálogo Único e Permissões

- **Catálogo Oficial (whitelist):** `OFFICIAL_CATALOG` na CLI é a fonte única de "addon oficial" (whitelist de confiança + vitrine do marketplace + lista de built-ins). O match é pelo `name` do `package.json` instalado — o `id` do manifesto não concede nada.
- **Níveis e origem:** `builtin` | `official` | `community` × origem `registry` | `tarball` | `local`. `official` exige catálogo + registry com host em `cli.trustedRegistries`.
- **Permissões (apiVersion 3):** addons declaram `permissions` (`auth`, `env` allow-list) no manifesto; a concessão é confirmada pelo usuário no install (`--trust`/TUI) e gravada no registro; portas negadas devolvem `CAPABILITY_DENIED` com trilha de auditoria. Origem `tarball` nunca recebe `auth`.
- **Instalação:** `install addon` instala de verdade via npm no addon home (`--ignore-scripts --legacy-peer-deps`); specs git/URL são rejeitadas. Detalhes em [ADDON_DISTRIBUTION.md](./ADDON_DISTRIBUTION.md).

### 8.2. Scaffolder Resiliente a Mudanças (`generic-cli init addon`)

Para evitar que o gerador de addons fique defasado conforme a CLI evolui:

1. **Introspecção em Runtime (`introspectLiveSdkVersions`):** Lê diretamente a constante `CURRENT_API_VERSION` exportada por `@generic-cli/api` e resolve em tempo de execução os arquivos `package.json` reais de `@generic-cli/api`, `@generic-cli/components`, `zod`, `react` e `typescript`, injetando automaticamente as versões compatíveis no novo projeto.
2. **Modos Interativo e Headless:** Sem argumentos em terminal TTY, abre o Wizard TUI em 6 passos (com suporte a voltar etapas via `Esc`); com argumentos/flags (`--package`, `--command`, `--dir`, `--headless-only`), gera o projeto diretamente para uso em scripts/automação.
3. **Teste Automatizado Anti-Drift:** A suíte de integração da CLI executa `init addon`, compila o projeto gerado com o **TypeScript 7 (`tsc`)** e o carrega via `GENERIC_CLI_DEV_ADDONS` para executar seu comando real — garantindo em CI que qualquer alteração futura no contrato acuse imediatamente eventual desalinhamento no scaffolder.
