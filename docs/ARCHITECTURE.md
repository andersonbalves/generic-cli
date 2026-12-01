# Arquitetura da CLI Modular (POC)

Documento de definição arquitetural para uma CLI modularizada voltada ao modelo **InnerSource**, combinando **CommanderJS** (execução *headless* e `--help` unificado) e **Ink** (interface TUI consistente com Design Tokens), sobre uma base funcional segura em **Node.js 26 LTS** e **TypeScript 7 (`tsgo`)**.

---

## 1. Objetivos e Princípios Arquiteturais

1. **Desacoplamento Bidirecional (InnerSource):** Times externos desenvolvem plugins sem alterar o código *core* da CLI, enquanto o time mantenedor atualiza dependências críticas (`commander`, `ink`, etc.) para mitigar CVEs sem gerar *breaking changes* nos plugins.
2. **Lazy Loading Estrito (Economia de Memória e Cold Start):** Nenhum código de negócio de plugin ou motor gráfico (`react`/`ink`) é carregado na inicialização. Apenas manifestos leves são lidos no boot; módulos reais só entram em memória via `import()` dinâmico quando efetivamente acionados — essencial para suportar plugins *long-running* (ex.: agentes interativos).
3. **Erros como Valores (Zero `throw` por Contrato):** Toda comunicação entre plugins e plataforma usa tipos funcionais (`Result` / `ResultAsync`) e erros estruturados (`CliError`), permitindo telemetria automática, códigos de saída padronizados e tratamento uniforme.
4. **Experiência Progressiva (TUI ↔ Headless) e `--help` Unificado:** A mesma árvore de comandos atende tanto automações CI/CD (*headless*, `--json`) quanto uso humano interativo (TUI), com `-h / --help` global instantâneo englobando todos os plugins instalados.
5. **Consistência Visual por Design Tokens:** Plugins não utilizam cores arbitrárias nem importam `ink` diretamente; consomem componentes padronizados com suporte a temas (*Light*, *Dark* e customizações via YAML).

---

## 2. Stack Tecnológica Definida

| Camada / Ferramenta | Escolha | Motivação |
| :--- | :--- | :--- |
| **Runtime** | **Node.js 26 LTS** | Compatibilidade total com `npm install`, `npx` e esteiras CI/CD corporativas homologadas. |
| **Linguagem / Build** | **TypeScript 7 (`tsgo`)** | Compilador nativo em Go com altíssima performance de checagem de tipos e build em monorepos. |
| **Gerenciamento de Pacotes** | **NPM / PNPM Workspaces** *(Polyrepo-ready)* | Na POC usamos *workspaces* locais, mas cada pacote é isolado (`exports` + `peerDependencies`) pronto para viver em repositório dedicado. |
| **Base Funcional** | **`neverthrow` + `ts-pattern`** *(encapsulados em `@generic-cli/api`)* | Ambos possuem **zero dependências transitivas** (superfície mínima de CVE) e resolvem as limitações nativas do JS/TS com `ResultAsync`, `safeTry` (`yield*` estilo `?` do Rust) e *Pattern Matching* exaustivo. |
| **Validação de Runtime** | **`zod` v4 + `Standard Schema` (`~standard`)** | Zod v4 (zero dependências) valida `theme.yaml`, manifestos externos e inputs de plugins; `@generic-cli/api` aceita a interface universal `StandardSchemaV1` para evitar conflitos de versão do Zod entre repositórios distintos. |
| **Motor Headless / CLI** | **`commander`** *(isolado em `@generic-cli/cli`)* | Parsing robusto de subcomandos aninhados, flags e geração automática de `--help` unificado. |
| **Motor TUI** | **`ink` + `react`** *(isolados em `@generic-cli/components` e host)* | Construção declarativa de interfaces de terminal ricas e reativas. |
| **Configuração / Temas** | **YAML + Zod v4 (`@generic-cli/core`)** | Leitura segura de temas customizados do usuário com *fallback* resiliente. |

---

## 3. Estrutura de Camadas e Módulos

### 3.1. Camada Pública (SDK do Autor de Plugin)
Pacotes públicos com **contrato estável** e controle rigoroso de semântica de versão:

- **`@generic-cli/api`**:
  - **O que contém:** Interfaces de manifesto (`PluginManifest`), definição declarativa de comandos (`CommandDefinition`), contrato de serviços injetados (`PluginContext`: auth, logger, telemetria, config), tipos de erro (`CliError`), tokens semânticos de tema (`SemanticColorToken`), integração com **`StandardSchemaV1`** (`parseSchema` retornando `Result<T, CliError>`) e reexportação curada dos primitivos funcionais (`Result`, `ResultAsync`, `ok`, `err`, `safeTry`, `match`).
  - **Restrição:** **Zero dependência** de `commander`, `ink` ou `react` (e nenhuma referência a `core` ou `cli`, permitindo repositório público totalmente autônomo). Permite criar plugins 100% *headless* ultra-leves.
  - **Subpath `@generic-cli/api/testing`:** Fábrica de contexto mockado (`createTestContext()`) para que times em repositórios dedicados testem seus plugins sem precisar do código-fonte de `core` ou `cli`.
- **`@generic-cli/components`**:
  - **O que contém:** Wrappers visuais sobre o `ink` (`Stack`, `Row`, `Panel`, `Text`, `Table`, `Select`, `TextInput`, `Spinner`, `Badge`, `StatusAlert`), além do `<ThemeProvider>`, hook `useTheme()` e `<PluginErrorBoundary>`.
  - **Restrição:** Plugins com TUI importam **exclusivamente** deste pacote (nunca de `ink` direto) e declaram `react` apenas como `peerDependency` provida pelo host `@generic-cli/cli`, evitando múltiplas instâncias de React e blindando atualizações de segurança do `ink`.

### 3.2. Camada Plataforma / Host (Interna)
Pacotes privados responsáveis pela execução e governança:

- **`@generic-cli/core`**:
  - **O que contém:** Implementação concreta do `PluginContext` (`AuthService`, `Logger`, `TelemetryService`), leitor/validador de temas YAML (`ThemeService`), e o **`PluginRegistry`** (descoberta de manifestos, validação de `apiVersion` e janela de depreciação, verificação de *whitelist* de plugins oficiais vs comunitários e orquestração de *lazy loading*).
  - **Restrição:** Independente de `commander` e `ink` (facilmente testável de ponta a ponta).
- **`@generic-cli/cli`**:
  - **O que contém:** Ponto de entrada executável (`bin`), tradutor da árvore de manifestos para instâncias do `commander` (garantindo `--help` unificado), detector de ambiente (`isTTY`, CI, flags globais `--json`, `--no-tui`, `--theme`), **Menu TUI Raiz** (quando executado sem parâmetros) e seletores TUI intermediários (ex.: `cli install`).

### 3.3. Camada de Plugins
- **Plugins Oficiais (Whitelisted):** Mantidos ou homologados pela organização (ex.: `@generic-cli/plugin-skills`, `@generic-cli/plugin-manager`). Podem ser distribuídos junto à CLI padrão, porém continuam sendo carregados via **Lazy Loading**.
- **Plugins Não-Oficiais / Comunitários:** Instalados sob demanda pelo usuário em diretório isolado (`~/.config/<cli>/plugins/`), identificados com `trustTier: "community"` para segregação de telemetria e confirmação explícita de confiança.

---

## 4. Diagramas da Arquitetura

### 4.1. Diagrama de Pacotes e Fronteiras de Dependência

```mermaid
flowchart LR
  subgraph Host["Camada Plataforma (Host Interno)"]
    cli["@generic-cli/cli\n(Commander + TUI Host + Bin)"]
    core["@generic-cli/core\n(Auth, Telemetry, Theme YAML, Registry)"]
  end

  subgraph Public["Camada Pública (SDK Estável)"]
    api["@generic-cli/api\n(Contratos, Result, CliError, Manifest)"]
    components["@generic-cli/components\n(Design System Ink + ThemeProvider)"]
  end

  subgraph Plugins["Camada de Plugins (Lazy Loaded)"]
    subgraph Official["Plugins Oficiais (Whitelist)"]
      skills["@generic-cli/plugin-skills\n(Headless + TUI)"]
      pm["@generic-cli/plugin-manager\n(Headless + TUI)"]
      spec["@generic-cli/plugin-spec\n(Apenas Headless)"]
    end
    subgraph Community["Plugins Externos (~/.config/cli/plugins)"]
      foo["@foo/plugin-bar\n(Trust: Community)"]
    end
  end

  cli -->|"usa"| core
  cli -->|"monta comandos"| api
  cli -->|"renderiza shell e temas"| components
  core -.->|"implementa PluginContext"| api
  components -->|"usa tokens"| api

  cli -.->|"lazy import() via Registry"| Plugins

  skills -.->|"implementa e usa"| api
  skills -->|"usa UI"| components
  pm -.->|"implementa e usa"| api
  pm -->|"usa UI"| components
  spec -.->|"implementa e usa"| api
  foo -.->|"implementa e usa"| api
  foo -->|"usa UI"| components
```

### 4.2. Diagrama de Classes dos Contratos Principais

```mermaid
classDiagram
  direction LR

  namespace PublicSDK {
    class PluginManifest {
      <<Interface>>
      +string id
      +string version
      +number apiVersion
      +CommandNode[] commands
    }
    class CommandDefinition~TInput, TOutput~ {
      <<Interface>>
      +string path
      +string summary
      +ArgSchema args
      +OptionSchema options
      +resolveMode(input, env) ExecutionMode
      +loadHeadless() Promise~HeadlessHandler~
      +loadTui() Promise~TuiComponent~
    }
    class PluginContext {
      <<Interface>>
      +AuthPort auth
      +TelemetryPort telemetry
      +LoggerPort logger
      +ConfigPort config
    }
    class Result~T, CliError~ {
      <<Functional ADT>>
      +map(fn)
      +andThen(fn)
      +match(okFn, errFn)
    }
  }

  namespace PlatformCore {
    class CoreRuntime {
      +loadThemeYaml() Result~Theme, CliError~
      +createPluginContext(pluginId) PluginContext
    }
    class PluginRegistry {
      +registerManifest(manifest, trustTier) Result~void, CliError~
      +checkApiVersion(apiVersion) CompatibilityStatus
      +resolveCommand(path) CommandDefinition
    }
  }

  CoreRuntime ..|> PluginContext : implements
  PluginRegistry --> PluginManifest : validates & indexes
  PluginManifest *-- CommandDefinition : declares
  CommandDefinition ..> PluginContext : receives
  CommandDefinition ..> Result : returns
```

---

## 5. Lazy Loading em 2 Estágios e Roteamento Progressivo (TUI ↔ Headless)

Para suportar dezenas de plugins sem degradar memória nem tempo de resposta do `--help`, todo plugin separa **Metadados Estáticos** de **Código Executável**:

1. **Estágio 1 — Manifesto Puro (`manifest.ts`):** Objeto declarativo sem imports pesados. Declara `id`, `apiVersion` e a lista de comandos (ex.: `"install skill"`, argumentos, opções e textos de ajuda).
   - No boot, `@generic-cli/cli` lê apenas os manifestos, mescla subcomandos compartilhados (como `install` compartilhado por `skill` e `plugin`) e configura o `commander`.
   - Comandos como `cli -h`, `cli install -h` ou `cli install skill -h` respondem instantaneamente com documentação unificada de todos os plugins instalados.
2. **Estágio 2 — Resolução de Modo e `import()` Sob Demanda:** Apenas o nó folha selecionado tem seu módulo carregado em memória.

### Fluxo Prático (Exemplo `install`)

```mermaid
flowchart TD
  Start(["Execução do Usuário"]) --> Parse["Commander avalia argv usando Manifestos Leves"]

  Parse -->|"-h / --help"| Help["Exibe Help Unificado\n(Zero lazy import, encerra 0)"]
  Parse -->|"Sem argumentos: 'cli'"| CheckRootTTY{"É terminal TTY?"}
  CheckRootTTY -->|"Sim"| RootTUI["Lazy load @generic-cli/components\nAbre Menu Raiz TUI com Plugins"]
  CheckRootTTY -->|"Não (CI/Pipe)"| Help

  Parse -->|"Grupo intermediário: 'cli install'"| CheckGroupTTY{"É terminal TTY?"}
  CheckGroupTTY -->|"Sim"| GroupTUI["Abre Seletor TUI do grupo 'install'\nOpções mescladas: 'skill' | 'plugin'"]
  CheckGroupTTY -->|"Não (CI/Pipe)"| Help

  Parse -->|"Comando parcial: 'cli install skill'"| ModePartial{"resolveMode()\nSem <skill-name>"}
  ModePartial -->|"TTY interativo"| SkillTUI["Lazy import apenas de skills/tui.tsx\nLista skills disponíveis para seleção"]
  ModePartial -->|"CI / --no-tui"| ErrArg["Retorna CliError(VALIDATION)\n'Argumento <skill-name> obrigatório'"]

  Parse -->|"Comando completo: 'cli install skill my-skill'"| Headless["Lazy import apenas de skills/install.ts\nExecuta Headless (Ink/React NÃO carregam na RAM)"]
  Headless --> ResultCheck{"Result<Out, CliError>"}
  ResultCheck -->|"Ok"| OutOk["Imprime saída / --json\nRegistra métrica de sucesso (exit 0)"]
  ResultCheck -->|"Err"| OutErr["Registra telemetria estruturada\nFormata erro + hint (exit != 0)"]
```

---

## 6. Contrato Funcional e Rede de Segurança (`@generic-cli/api`)

### 6.1. Ergonomia com `neverthrow` + `ts-pattern` + `Zod v4` (`Standard Schema`)
Em vez de exigir encadeamentos aninhados ou validações manuais com `if/typeof`, combinamos `safeTry` (`yield*`) com um helper `parseSchema(schema, raw)` que consome a interface **`StandardSchemaV1`** (suportada nativamente pelo **Zod v4**).

> **Por que `StandardSchemaV1` na `api` + `Zod v4` nos pacotes?**
> Como plugins viverão em repositórios dedicados, um plugin pode usar `zod@4.0` e outro `zod@4.3` (atualizado por CVE). Ao tipar o contrato de `@generic-cli/api` contra `StandardSchemaV1` (`~standard`) em vez da classe nominal interna do Zod, eliminamos conflitos de tipos entre repositórios distintos e convertemos falhas de validação automaticamente em `Result<T, CliError>` (sem `throw`).
> *(Nota: no Estágio 1 do `manifest`, argumentos/opções de CLI usam descritores leves JSON-serializáveis para manter o `--help` instantâneo sem instanciar schemas pesados no boot).*

```typescript
import * as z from 'zod';
import { safeTry, ok, parseSchema, type PluginContext, type ResultAsync, type CliError } from '@generic-cli/api';

const InstallInputSchema = z.object({
  skillName: z.string().regex(/^[a-z0-9-]+$/, 'Use apenas letras minúsculas, números e hifens.'),
  scope: z.enum(['local', 'global']).default('local'),
});

export function installSkill(
  ctx: PluginContext,
  rawInput: unknown
): ResultAsync<InstalledSkill, CliError> {
  return safeTry(async function* () {
    const input = yield* parseSchema(InstallInputSchema, rawInput); // Valida com Zod v4 -> retorna Err(VALIDATION) se falhar!
    const session = yield* ctx.auth.requireSession();               // Short-circuit automático se não autenticado!

    const installed = yield* downloadAndExtract(input.skillName, input.scope, session.token);
    ctx.logger.info('Skill instalada com sucesso', { skill: installed.name });

    return ok(installed);
  });
}
```

### 6.2. Estrutura de `CliError` e Telemetria
Todo erro retornado carrega metadados padronizados:
- `category`: `'VALIDATION' | 'AUTH' | 'NOT_FOUND' | 'CONFLICT' | 'NETWORK' | 'INTERNAL'` (determina automaticamente o *exit code* do processo).
- `code`: Código estável legível por máquina (ex.: `SKILL_NOT_FOUND`).
- `message` e `hint`: Mensagem amigável ao usuário e sugestão acionável de correção.
- `recoverable`: Indica se a TUI permite tentar novamente sem sair da tela.

### 6.3. Rede de Segurança do Host (Host Safety Net)
Caso um plugin viole o contrato (ex.: uma dependência interna do plugin lance uma exceção não capturada ou quebre na renderização):
- **Modo Headless:** O executor do `@generic-cli/cli` captura qualquer rejeição não tratada, converte em `CliError.internal('UNHANDLED_PLUGIN_EXCEPTION')`, envia telemetria marcando o `pluginId` infrator e encerra graciosamente.
- **Modo TUI:** Toda tela de plugin roda encapsulada em `<PluginErrorBoundary pluginId={manifest.id}>` de `@generic-cli/components`, exibindo um alerta amigável com opção de voltar ao menu principal sem corromper o terminal do usuário.

---

## 7. Design System e Sistema de Temas em 3 Camadas

Para assegurar consistência visual absoluta na TUI e facilidade de personalização pelo usuário:

| Camada | Responsabilidade | Exemplo | Quem acessa |
| :--- | :--- | :--- | :--- |
| **1. Paleta Primitiva** | ~12 cores hexadecimais base definidas nos presets nativos (`dark`, `light`, `dracula`, `catppuccin`, `tokyo-night`) ou nos temas do usuário em `~/.generic-cli/themes/*.yaml`. | `base: "#1e1e2e"`, `text: "#cdd6f4"`, `green: "#a6e3a1"`, `red: "#f38ba8"` | Apenas `@generic-cli/core` (descoberta/validação) e `@generic-cli/components` (`ThemeProvider`). |
| **2. Tokens Semânticos** | Significado visual mapeado sobre a paleta ativa. Tipado estritamente via TypeScript (`SemanticColorToken`). | `'fg.primary'`, `'fg.muted'`, `'bg.surface'`, `'border.focus'`, `'status.success'`, `'status.danger'`, `'accent.brand'` | Autores de plugins (via props tipadas — passar `"#ff0000"` ou `"red"` gera erro de compilação). |
| **3. Tokens de Componente** | Estilização padrão embutida nos componentes do Design System. | `<Alert variant="warning">`, `<Table>`, `<Badge intent="success">` | Aplicado automaticamente por `@generic-cli/components`. |

> **Resiliência de Configuração e `~/.generic-cli/`:**
> - **`~/.generic-cli/config.yaml`**: Armazena na chave raiz `cli:` as preferências globais (`theme`, `allowPluginInstall`, `allowCommunityPlugins`, `telemetryEnabled`, `installedPlugins`) gerenciadas via `generic-cli config` (TUI e *headless*). As configurações específicas por plugin usam o **nome do plugin como chave raiz no mesmo `config.yaml`** (ex.: `"@generic-cli/plugin-skills": { ... }`), já preservadas sem perda pelo `CliConfigStore` e expostas via `ctx.config.getPluginSettings()`.
> - **`~/.generic-cli/themes/*.yaml`**: Descoberto automaticamente pelo `ThemeService`; temas válidos aparecem junto aos built-ins, enquanto arquivos malformados geram warning não bloqueante com *fallback* para `dark`.

---

## 8. Governança: Versionamento, Distribuição e Múltiplos Repositórios

### 8.1. Ciclo de Vida e Depreciação de Contrato
Todo manifesto declara `apiVersion` (ex.: `apiVersion: 1`). O `PluginRegistry` aplica 3 estados:
1. **`ACTIVE` (ex.: `v2`):** Suporte pleno.
2. **`DEPRECATED` (ex.: `v1` dentro da janela de *sunset*):** O `core` injeta um *Adapter* de compatibilidade (`v1ToV2Adapter`), emite telemetria silenciosa para rastrear quais times ainda precisam atualizar o plugin e exibe aviso discreto em modo de desenvolvimento (`CLI_ENV=dev`).
3. **`UNSUPPORTED` (ex.: `v0` após *sunset*):** O plugin é isolado/ignorado no carregamento com mensagem clara orientando a atualização (`cli update plugin <nome>`), sem impedir o funcionamento do restante da CLI.

### 8.2. Modelo de Distribuição (Marketplace Oficial vs Módulos NPM Não-Oficiais)
- **Marketplace Oficial (`trustTier: 'official'`):** Vitrine curada de plugins oficiais (`@generic-cli/*`), onde alguns já vêm pré-instalados e outros podem ser instalados sob demanda pela TUI (`cli install plugin`) ou linha de comando.
- **Módulos NPM Não-Oficiais (`trustTier: 'community'`):** Não aparecem na vitrine oficial; o usuário informa diretamente o nome do módulo NPM (`cli install plugin @escopo/pacote --trust` ou tecla `[n]` na TUI), disparando confirmação de confiança e auditoria imediata (`trackImmediate` + `logger.critical`).

### 8.4. Padrão Global de Teclas, Fila em Background e Despedida
- **Teclas Reservadas e `Esc` em 2 Níveis (`KeymapProvider`):** `Esc` aborta primeiro qualquer ação assíncrona em execução (`useCancelableAction` / `AbortController`) sem sair da tela; se ocioso, retorna na pilha de navegação ou encerra a CLI. `Space` alterna seleção em `MultiSelectList` e expande/recolhe nós em `TreeView`. Plugins registram atalhos não-reservados via `usePluginShortcuts`, exibidos automaticamente no `<KeyHintBar>`.
- **Serviços Híbridos (Fila + Worker vs Envio Imediato):** Logs e telemetria comuns entram em fila O(1) em memória e são sanitizados fora da thread principal via `node:worker_threads` antes da gravação assíncrona em `~/.generic-cli/outbox/background-queue.jsonl` (timers com `.unref()`). Eventos críticos usam `trackImmediate` / `logger.critical` com gravação imediata aguardada em `critical-immediate.jsonl`.
- **Splash de Despedida (`FarewellBanner`):** Exibido exclusivamente quando a CLI encerra sem erros (`exitCode === 0`), fora de `--json`/`--help`, controlado por `cli.showFarewell` em `~/.generic-cli/config.yaml`.

### 8.3. Suporte a Repositórios Dedicados (Polyrepo Ready)
Embora a POC resida em um único diretório, a arquitetura foi desenhada para que cada grupo viva em repositórios independentes (ex.: `api` e `components` em repositórios **públicos**; `core` e `cli` em repositórios **internos/apartados**; e cada plugin em seu **repositório dedicado** por time). Para viabilizar essa separação sem retrabalho, adotaremos desde a POC 4 regras estritas:

1. **Fronteira Pública vs Privada Unidirecional:** `@generic-cli/api` e `@generic-cli/components` **jamais** referenciam `core` ou `cli` (nem em `devDependencies`). Podem ser publicados abertamente no NPM/registry corporativo sem expor detalhes internos de autenticação ou telemetria.
2. **Proibição de Imports Relativos Entre Pacotes:** Toda comunicação entre módulos usa exclusivamente os nomes de pacotes e o mapa `exports` do `package.json` (compilando `.js` + `.d.ts` independentes). Nenhum `../../packages/...` é permitido.
3. **Contrato de `peerDependencies` nos Plugins:** Repositórios de plugins declaram `@generic-cli/api` (e `@generic-cli/components` + `react`, quando tiverem TUI) como **`peerDependencies`** (com `devDependencies` apenas para compilação e testes locais). Em runtime, quem provê a instância única de `react` e do `ThemeProvider` é o host `@generic-cli/cli`, impedindo duplicação de contextos React entre repositórios compilados separadamente.
4. **DX Autônoma para Repositórios de Plugins:**
   - **Testes sem `core`/`cli`:** Times testam seus plugins no próprio repositório usando `@generic-cli/api/testing` (`createTestContext()`).
   - **Execução Local (`CLI_DEV_PLUGINS` / `cli link`):** O `PluginRegistry` do `core` aceita carregar plugins locais via caminho de diretório (ex.: `CLI_DEV_PLUGINS=./meu-plugin cli install skill`), permitindo que o desenvolvedor teste seu repositório isolado contra o binário publicado da CLI sem precisar clonar o repositório do `core`.

---

## 9. Escopo Enxuto Proposto para a POC

Para validar todas essas fronteiras neste diretório sem complexidade desnecessária de regras de negócio, implementaremos o seguinte *workspace*:

```text
poc-ink/
├── package.json                  # Workspace raiz (Node 26 + TS 7 / tsgo)
├── tsconfig.base.json
├── themes/
│   └── catppuccin-example.yaml   # Exemplo de tema customizado via YAML
├── packages/
│   ├── api/                      # @generic-cli/api (Result, CliError, Manifest, Contratos)
│   ├── components/               # @generic-cli/components (ThemeProvider, Layout, Table, Select, Alert, ErrorBoundary)
│   ├── core/                     # @generic-cli/core (Auth mock, Logger/Telemetry, Theme YAML loader, PluginRegistry)
│   └── cli/                      # @generic-cli/cli (Commander builder, Help unificado, Root TUI, Roteador TTY/Headless)
└── plugins/
    ├── skills/                   # @generic-cli/plugin-skills (comandos: install skill [name], list skill)
    └── plugins-manager/          # @generic-cli/plugin-manager (comandos: install plugin [name], list plugin)
```

### Cenários que a POC comprovará ponta a ponta:
1. **`cli --help` e `cli install --help`**: Exibição unificada dos comandos mesclados de ambos os plugins sem carregar o código de execução nem o Ink.
2. **`cli` (sem argumentos)**: Abertura do Menu TUI Raiz estilizado com os componentes e temas do `@generic-cli/components`.
3. **Progressão `install`**:
   - `cli install` → Seletor TUI mesclado (`skill` vs `plugin`).
   - `cli install skill` → Tela TUI do plugin `skills` para escolher qual skill instalar na lista mockada.
   - `cli install skill git-helper` → Execução *headless* direta com saída formatada (e suporte a `--json`), passando pelo `ResultAsync` + telemetria do `core`.
4. **Tratamento de Erro Funcional e Boundary**: Simulação de erro esperado via `err(CliError.notFound(...))` (ex.: `cli install skill inexistente`) vs erro inesperado para provar o isolamento da falha.
5. **Troca de Tema (`--theme light | dark | ./themes/catppuccin-example.yaml`)**: Validação em tempo real dos Design Tokens na TUI.
