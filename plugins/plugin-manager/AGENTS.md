# AGENTS.md — `@generic-cli/plugin-manager`

Diretrizes obrigatórias para agentes de IA mantendo o gerenciador de plugins.

## Regras Arquiteturais

1. **Separação Marketplace vs NPM Externo:** `src/domain/official-marketplace.ts` deve listar apenas plugins oficiais homologados (`@generic-cli/*`). Módulos não-oficiais nunca devem ser listados na vitrine padrão; devem ser informados explicitamente pelo nome do pacote NPM.
2. **Auditoria Imediata em Módulos Não-Oficiais:** Sempre que um pacote de `trustTier: 'community'` for configurado, utilize `ctx.logger.critical(...)` e `ctx.telemetry.trackImmediate(...)` para garantir persistência imediata antes do encerramento do processo.
3. **Respeito às Políticas Globais:** Sempre verifique `ctx.config.getCliSettings().allowPluginInstall` e `allowCommunityPlugins` antes de registrar qualquer plugin.
4. **Isolamento Polyrepo:** Proibido importar `ink`, `commander`, `@generic-cli/core` ou `@generic-cli/cli`. Mantenha `manifest/` livre de imports pesados.
