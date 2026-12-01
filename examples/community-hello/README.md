# `@community/plugin-hello`

Projeto NPM de exemplo simulando um **repositório externo comunitário** que ainda utiliza o contrato legado **`apiVersion: 1`** (depreciado).

## Objetivo na POC

Demonstrar na prática:
1. Carregamento dinâmico de um repositório externo desacoplado via `CLI_DEV_PLUGINS=./examples/community-hello`;
2. Classificação automática como `trustTier: 'community'`;
3. Retrocompatibilidade transparente através do `v1ToV2Adapter` no `@generic-cli/core` com emissão de telemetria e aviso de *sunset*.

## Estrutura de Diretórios

```text
src/
├── commands/
│   └── run-hello.ts          # Handler funcional headless do comando `hello`
└── manifest/
    └── hello-v1-manifest.ts  # Manifesto legado usando LegacyPluginManifestV1 (apiVersion: 1)
```
