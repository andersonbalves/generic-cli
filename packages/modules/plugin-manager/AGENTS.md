# AGENTS.md — `@generic-cli/plugin-manager`

Diretrizes obrigatórias para agentes de IA mantendo o módulo padrão de gerenciamento de `cli-plugins` da plataforma (`packages/modules/plugin-manager`).

## Regras Arquiteturais

1. **PlatformModule (Contexto Privilegiado):** Este pacote é um PlatformModule que consome `ctx.platform.plugins` e `ctx.platform.settings` (`@generic-cli/platform-api`). Plugins de domínio nunca têm acesso a essas portas.
2. **Nomenclatura `cli-plugin`:** Todos os comandos deste módulo operam sobre o substantivo `cli-plugin` (`init`, `install`, `list`, `update`, `uninstall` + `cli-plugin`), deixando o termo genérico `plugin` livre para plugins de domínio.
3. **Catálogo é do Host:** A vitrine/whitelist oficial (`OFFICIAL_CATALOG`) vive em `packages/cli/src/plugins/official-catalog.ts` e chega via `ctx.platform.catalog`. Este módulo NÃO mantém lista própria de plugins oficiais.
4. **Instalação Real via npm:** `install`/`uninstall`/`update` delegam ao npm no plugin home (`~/.generic-cli/plugins/`) via `ctx.platform.plugins`. Nunca escreva no plugin home diretamente nem implemente download manual de tarballs. Origens git/URL são rejeitadas pela fundação (`UNSUPPORTED_INSTALL_SOURCE`).
5. **Scaffolder Auto-Alinhado (`src/scaffold/`):** Nunca fixe números manuais de versão de pacotes ou `apiVersion` em `render-plugin-files.ts`; obtenha sempre via `introspectLiveSdkVersions()` e `CURRENT_API_VERSION`. Strings do usuário entram nos templates via `JSON.stringify` (literal TS válido) e o plugin gerado não exige `auth` por padrão.
6. **Auditoria Imediata em Módulos Não-Oficiais:** Sempre que um pacote `community` for instalado, utilize `ctx.logger.critical(...)` e `ctx.telemetry.trackImmediate(...)`.
7. **Isolamento de Contratos:** Consome apenas `@generic-cli/api`, `@generic-cli/platform-api` e `@generic-cli/components` (sem importar `ink`, `commander`, `@generic-cli/core` ou `@generic-cli/cli`).
8. **Manifesto de Módulo (Estágio 1 Puro):** Use `definePlatformModule` com comandos `PlatformCommandDefinition` (contexto privilegiado); handlers/views só via `import()` dinâmico.

## Verificação

```bash
pnpm --filter @generic-cli/plugin-manager run build
node --test dist/__tests__/*.test.js
```
