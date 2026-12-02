# `@generic-cli/platform-api`

Contratos **privilegiados internos** para PlatformModules da Generic CLI (`packages/modules/*`). Não faz parte do SDK público de plugins: um plugin de domínio nunca deve depender deste pacote.

## Estrutura de Diretórios

```text
src/
├── contracts/
│   ├── catalog.ts                   # CatalogEntry (vitrine oficial / whitelist)
│   ├── plugin-admin-port.ts         # Install/Uninstall/Update/List/Permissões
│   ├── settings-admin-port.ts       # Preferências globais (visão completa)
│   ├── platform-context.ts          # PlatformContext (estende PluginContext)
│   └── platform-module-manifest.ts  # Manifesto de módulo + definePlatformModule
└── __tests__/
```

## Responsabilidade

Dar aos módulos que acompanham a CLI (ex.: `plugin-manager`, `config-manager`) acesso às APIs de administração da plataforma — instalação de plugins, registro, permissões e configurações globais — enquanto plugins comuns recebem apenas o `PluginContext` restrito de `@generic-cli/api`.
