# `@generic-cli/cli`

Host executável (`generic-cli`) e *Composition Root* da plataforma, unindo **CommanderJS** (árvore unificada de comandos *headless* e `--help`) ao motor TUI **Ink / React 19** carregado estritamente sob demanda (*lazy loading*).

## Estrutura de Diretórios

```text
src/
├── bin.ts                   # Entrypoint executável Node.js (#!/usr/bin/env node)
├── commander/
│   ├── build-program.ts     # Montagem da árvore Commander a partir dos manifestos leves (Estágio 1)
│   ├── headless-formatter.ts# Formatação de tabelas ASCII, mensagens, JSON e CliError
│   └── farewell-printer.ts  # Splash leve de despedida para execuções headless com exitCode === 0
├── commands/
│   └── config/
│       └── register-config-commands.ts # Grupo nativo `config` (show, get, set, plugin-enable/disable, reset)
├── tui/
│   ├── tui-launcher.tsx     # Lazy entrypoint montando ThemeProvider, KeymapProvider e FarewellBanner
│   └── views/
│       ├── RootShellView.tsx         # Menu TUI raiz (`generic-cli` sem argumentos)
│       ├── GroupSelectorView.tsx     # Seletor TUI de grupos compartilhados (ex.: `generic-cli install`)
│       ├── ConfigManagerView.tsx     # Gerenciador visual de ~/.generic-cli/config.yaml
│       └── CommandHostContainer.tsx  # Isolamento de views de plugins sob PluginErrorBoundary
└── __tests__/               # Testes de integração ponta a ponta
```

## Splash de Despedida

Renderizado automaticamente apenas quando:
1. O comando encerra sem erros (`exitCode === 0`);
2. `cli.showFarewell` é `true` em `~/.generic-cli/config.yaml`;
3. A saída **não** é `--json`, `--help` ou `--version`.
