# AGENTS.md — `@generic-cli/config-manager`

Diretrizes obrigatórias para agentes de IA neste módulo de plataforma.

## Regras Arquiteturais

1. **PlatformModule (Contexto Privilegiado):** Este módulo consome `ctx.platform.settings` (visão completa das configurações, incluindo `installedPlugins` e `trustedRegistries`). Plugins comuns nunca têm esse acesso.
2. **Raiz `config` Reservada:** O caminho `config` é exclusivo de módulos de plataforma (`command-namespace.ts`); novos subcomandos entram aqui, nunca em outros plugins.
3. **Escrita Segura de Config:** Toda mutação passa pelo `SettingsAdminPort` (que usa `CliConfigStore` com escrita atômica, backup e bloqueio quando o YAML está inválido). Nunca escreva o arquivo direto.
4. **Fronteiras:** Consome apenas `@generic-cli/api` (tipos + Result), `@generic-cli/platform-api` e `@generic-cli/components`. Proibido importar `ink`, `commander`, `@generic-cli/core` ou `@generic-cli/cli`.
5. **Zero `throw`:** Handlers retornam `Result`/`ResultAsync` com `CliError`.

## Verificação

```bash
pnpm --filter @generic-cli/config-manager run build
node --test dist/__tests__/*.test.js
```
