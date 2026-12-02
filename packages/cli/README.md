# `@generic-cli/cli`

Host executável (`generic-cli`) e *Composition Root* da plataforma, unindo **CommanderJS** (árvore unificada de comandos *headless* e `--help`) ao motor TUI **Ink / React 19** carregado estritamente sob demanda (*lazy loading*).

O host não conhece plugins: descobre extensões pelo **catálogo oficial** e pelo **plugin home** (`~/.generic-cli/plugins/`, projeto npm gerenciado pela CLI — veja [PLUGIN_DISTRIBUTION](../../docs/PLUGIN_DISTRIBUTION.md)). Comandos nativos não existem aqui; `config` é um PlatformModule (`@generic-cli/config-manager`).

## Estrutura de Diretórios

```text
src/
├── bin.ts                   # Entrypoint executável Node.js (#!/usr/bin/env node)
├── plugins/
│   └── official-catalog.ts  # Catálogo único oficial (whitelist + marketplace + built-ins)
├── builtin/
│   └── load-builtins.ts     # Resolução lazy dos módulos/plugins que acompanham a CLI
├── commander/
│   ├── build-program.ts     # Montagem da árvore Commander a partir dos manifestos leves (Estágio 1) + árvore no --help
│   ├── headless-formatter.ts# Formatação de tabelas ASCII, mensagens, JSON e CliError
│   └── farewell-printer.ts  # Splash leve de despedida para execuções headless com exitCode === 0
├── tui/
│   ├── tui-launcher.tsx     # Lazy entrypoint montando ThemeProvider, KeymapProvider e FarewellBanner
│   └── views/
│       ├── RootShellView.tsx         # Menu TUI raiz (`generic-cli` sem argumentos)
│       ├── GroupSelectorView.tsx     # Seletor TUI de grupos governados (ex.: `generic-cli install`)
│       └── CommandHostContainer.tsx  # Isolamento de views de plugins sob PluginErrorBoundary
└── __tests__/               # Testes de integração ponta a ponta (incl. ciclo de vida npm real)
```

## Splash de Despedida

Renderizado automaticamente apenas quando:
1. O comando encerra sem erros (`exitCode === 0`);
2. `cli.showFarewell` é `true` em `~/.generic-cli/config.yaml`;
3. A saída **não** é `--json`, `--help` ou `--version`.
