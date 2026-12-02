# `@generic-cli/platform-api`

Contratos **privilegiados internos** para PlatformModules da Generic CLI (`packages/modules/*`). Não faz parte do SDK público de addons: um addon de domínio nunca deve depender deste pacote.

## Estrutura de Diretórios

```text
src/
├── contracts/
│   ├── catalog.ts                   # CatalogEntry (vitrine oficial / whitelist)
│   ├── addon-admin-port.ts         # Install/Uninstall/Update/List/Permissões
│   ├── settings-admin-port.ts       # Preferências globais (visão completa)
│   ├── platform-context.ts          # PlatformContext (estende AddonContext)
│   └── platform-module-manifest.ts  # Manifesto de módulo + definePlatformModule
└── __tests__/
```

## Responsabilidade

Dar aos módulos que acompanham a CLI (ex.: `addon-manager`, `config-manager`) acesso às APIs de administração da plataforma — instalação de addons, registro, permissões e configurações globais — enquanto addons comuns recebem apenas o `AddonContext` restrito de `@generic-cli/api`.
