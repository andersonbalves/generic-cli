# `@generic-cli/plugin-manager`

Módulo padrão da plataforma (`packages/plugin-manager`) responsável por gerenciar as extensões da própria CLI (**`cli-plugins`**): **Marketplace Oficial**, configuração segura de **módulos NPM não-oficiais** e gerador de scaffold **`init cli-plugin`**.

## Estrutura de Diretórios

```text
src/
├── domain/
│   └── official-marketplace.ts       # Vitrine curada de cli-plugins oficiais opcionais (@generic-cli/*)
├── scaffold/
│   ├── introspect-sdk-versions.ts    # Introspecção em runtime de CURRENT_API_VERSION e package.json do SDK
│   ├── scaffold-schema.ts            # Validação Zod v4 e helpers de nomenclatura do gerador
│   └── render-plugin-files.ts        # Templates modulares (Headless + TUI opcional + README + AGENTS + testes)
├── commands/
│   ├── init-cli-plugin.ts            # Handler headless de geração de scaffold de novos cli-plugins
│   ├── install-plugin.ts             # Instalação via Marketplace ou pacote NPM + telemetria imediata
│   └── list-plugins.ts               # Listagem combinando Marketplace Oficial + módulos NPM configurados
├── tui/
│   ├── InitCliPluginWizardView.tsx   # Wizard TUI em 6 etapas (com navegação de retorno entre passos via Esc)
│   └── InstallPluginView.tsx         # Vitrine TUI oficial + atalho [n] para informar pacote NPM externo
├── manifest/
│   └── plugin-manager-manifest.ts    # Manifesto puro de Estágio 1
└── __tests__/
    └── scaffold.test.ts              # Testes unitários do gerador de scaffold
```

## Comandos Contribuídos (Substantivo `cli-plugin`)

- `generic-cli init cli-plugin [packageName] [--command "foo bar"] [--dir ./caminho] [--headless-only]`
- `generic-cli install cli-plugin [packageName] [--trust]`
- `generic-cli list cli-plugin [--json]`
