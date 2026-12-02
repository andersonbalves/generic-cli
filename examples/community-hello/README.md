# `@community/addon-hello`

Projeto NPM de exemplo simulando um **repositório externo comunitário** que ainda utiliza o contrato legado **`apiVersion: 1`** (depreciado).

## Objetivo na POC

Demonstrar na prática:

1. Carregamento dinâmico de um repositório externo desacoplado via `GENERIC_CLI_DEV_ADDONS=./examples/community-hello`;
2. Classificação automática como `trustTier: 'community'`;
3. Retrocompatibilidade transparente através do `v1ToV2Adapter` no `@generic-cli/core` com emissão de telemetria e aviso de _sunset_.

## Estrutura de Diretórios

```text
src/
├── commands/
│   └── run-hello.ts          # Handler funcional headless do comando `hello`
└── manifest/
    └── hello-v1-manifest.ts  # Manifesto legado usando LegacyAddonManifestV1 (apiVersion: 1)
```
