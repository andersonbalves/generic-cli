# `@generic-cli/addon-manager`

Módulo padrão da plataforma (`packages/modules/addon-manager`) responsável por gerenciar as extensões da própria CLI (**`addons`**): **Marketplace Oficial** (fornecido pelo host via `ctx.platform.catalog`), instalação real via npm no addon home (`~/.generic-cli/addons/`), atualização, remoção e gerador de scaffold **`init addon`**.

Usamos o termo **`addon`** para as extensões da CLI para evitar confusão com "plugins" de agentes de IA.

## Estrutura de Diretórios

```text
src/
├── scaffold/
│   ├── introspect-sdk-versions.ts    # Introspecção em runtime de CURRENT_API_VERSION e package.json do SDK
│   ├── scaffold-schema.ts            # Validação Zod v4 e helpers de nomenclatura do gerador
│   └── render-addon-files.ts         # Templates modulares (Headless + TUI opcional + README + AGENTS + testes)
├── commands/
│   ├── init-addon.ts                 # Handler headless de geração de scaffold de novos addons
│   ├── install-addon.ts              # Instalação real via npm (registry ou .tgz local) + auditoria imediata
│   ├── uninstall-addon.ts            # Remoção do addon home e do registro
│   ├── update-addon.ts               # Atualização preservando concessões registradas
│   └── list-addons.ts                # Listagem combinando Catálogo Oficial + addons instalados no addon home
├── tui/
│   ├── InitAddonWizardView.tsx       # Wizard TUI em 6 etapas (com navegação de retorno entre passos via Esc)
│   └── InstallAddonView.tsx          # Vitrine TUI oficial + atalho [n] para informar pacote NPM externo
├── manifest/
│   └── addon-manager-manifest.ts     # Manifesto de PlatformModule (Estágio 1 puro)
└── __tests__/
    └── scaffold.test.ts              # Testes unitários do gerador de scaffold
```

## Comandos Contribuídos (Substantivo `addon`)

- `generic-cli init addon [packageName] [--command "foo bar"] [--dir ./caminho] [--headless-only]`
- `generic-cli install addon [packageName] [--registry <url>] [--trust]`
- `generic-cli update addon [packageName] [--registry <url>]`
- `generic-cli uninstall addon <packageName>`
- `generic-cli list addon [--json]`
