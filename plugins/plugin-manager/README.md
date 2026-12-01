# `@generic-cli/plugin-manager`

Plugin oficial pré-instalado responsável pelo **Marketplace Oficial** de plugins e pela configuração segura de **módulos NPM externos (não-oficiais)** em `~/.generic-cli/config.yaml`.

## Estrutura de Diretórios

```text
src/
├── domain/
│   └── official-marketplace.ts    # Vitrine curada exclusivamente de plugins oficiais (@generic-cli/*)
├── commands/
│   ├── install-plugin.ts          # Instalação via Marketplace ou pacote NPM + telemetria imediata
│   └── list-plugins.ts            # Listagem combinando Marketplace Oficial + módulos NPM configurados
├── tui/
│   └── InstallPluginView.tsx      # Vitrine TUI oficial + atalho [n] para informar pacote NPM externo
└── manifest/
    └── plugin-manager-manifest.ts # Manifesto puro de Estágio 1
```

## Modelo de Governança

- **Oficiais:** Listados no Marketplace TUI e instaláveis diretamente.
- **Não-Oficiais (NPM):** Informados pelo nome do módulo NPM (`generic-cli install plugin @escopo/pacote --trust` ou tecla `[n]` na TUI), exigindo confirmação de confiança e disparando auditoria crítica imediata (`trackImmediate` + `logger.critical`).
