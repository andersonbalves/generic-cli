# AGENTS.md — `@generic-cli/plugin-manager`

Diretrizes obrigatórias para agentes de IA mantendo o módulo padrão de gerenciamento de `cli-plugins` da plataforma (`packages/plugin-manager`).

## Regras Arquiteturais

1. **Nomenclatura `cli-plugin`:** Todos os comandos deste módulo operam sobre o substantivo `cli-plugin` (`init cli-plugin`, `install cli-plugin`, `list cli-plugin`), deixando o termo genérico `plugin` livre para plugins de domínio (como plugins de agentes de IA).
2. **Separação Marketplace vs NPM Externo:** `src/domain/official-marketplace.ts` deve listar apenas `cli-plugins` oficiais opcionais (`@generic-cli/*`). Módulos não-oficiais nunca devem ser listados na vitrine padrão; devem ser informados explicitamente pelo nome do pacote NPM.
3. **Scaffolder Auto-Alinhado (`src/scaffold/`):** Nunca fixe números manuais de versão de pacotes ou `apiVersion` em `render-plugin-files.ts`; obtenha sempre via `introspectLiveSdkVersions()` e `CURRENT_API_VERSION`.
4. **Auditoria Imediata em Módulos Não-Oficiais:** Sempre que um pacote de `trustTier: 'community'` for configurado, utilize `ctx.logger.critical(...)` e `ctx.telemetry.trackImmediate(...)`.
5. **Isolamento de Contratos:** Mesmo morando em `packages/plugin-manager`, este módulo consome apenas `@generic-cli/api` e `@generic-cli/components` (sem importar `ink`, `commander`, `@generic-cli/core` ou `@generic-cli/cli`).
