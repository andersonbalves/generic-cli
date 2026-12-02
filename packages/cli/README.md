# `@generic-cli/cli`

Host executável (`generic-cli`) e _Composition Root_ da plataforma, unindo **CommanderJS** (árvore unificada de comandos _headless_ e `--help` em pt-BR) ao motor TUI **Ink / React 19** carregado estritamente sob demanda (_lazy loading_).

O host não conhece addons: descobre extensões pelo **catálogo oficial** e pelo **addon home** (`~/.generic-cli/addons/`, projeto npm gerenciado pela CLI — veja [ADDON_DISTRIBUTION](../../docs/ADDON_DISTRIBUTION.md)). Comandos nativos não existem aqui; `config` é um PlatformModule (`@generic-cli/config-manager`).

## Estrutura de Diretórios

```text
src/
├── bin.ts                   # Entrypoint executável Node.js com handlers globais (SIGINT -> 130, uncaughtException, unhandledRejection)
├── addons/
│   └── official-catalog.ts  # Catálogo único oficial (whitelist + marketplace + built-ins)
├── builtin/
│   └── load-builtins.ts     # Resolução lazy dos módulos/addons que acompanham a CLI
├── commander/
│   ├── build-program.ts     # Montagem da árvore Commander (Estágio 1), flush garantido em finally, propagação de AbortSignal
│   ├── commander-ptbr.ts    # Rótulos e descrições padrão do Commander em pt-BR
│   ├── headless-formatter.ts# Formatação de tabelas ASCII, mensagens, JSON e CliError
│   └── farewell-printer.ts  # Splash leve de despedida em stderr para execuções headless com exitCode === 0
├── tui/
│   ├── tui-launcher.tsx     # Launcher TUI unificado (`mountHostTui`) com Safety Net, `command.tui_closed` e FarewellBanner em stderr
│   └── views/
│       ├── RootShellView.tsx         # Menu TUI raiz (`generic-cli` sem argumentos, único lugar com `[q] Sair`)
│       ├── GroupSelectorView.tsx     # Seletor TUI de grupos governados (ex.: `generic-cli install`)
│       └── CommandHostContainer.tsx  # Isolamento de views sob AddonErrorBoundary + cancelamento via AbortSignal
└── __tests__/               # Testes de integração (ciclo de vida npm real, robustez Fase 2, scaffold anti-drift)
```

## Splash de Despedida

Escrito em **`stderr`** (mantendo `stdout` limpo para pipes) e renderizado automaticamente apenas quando:

1. O comando encerra sem erros (`exitCode === 0`) e sem interrupção (`SIGINT` / `Ctrl+C` → exit `130`);
2. `cli.showFarewell` é `true` em `~/.generic-cli/config.yaml`;
3. A saída **não** é `--json`, `--help` ou `--version`.
