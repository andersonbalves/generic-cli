# AGENTS.md — `@generic-cli/platform-api`

Diretrizes obrigatórias para agentes de IA neste pacote (contratos privilegiados internos da plataforma).

## Fronteiras Arquiteturais Estritas

1. **Uso Exclusivo de PlatformModules:** Este pacote é consumido apenas por `packages/modules/*` e pelo host. **Nunca** importe-o de addons de domínio (`addons/*`, `examples/*` ou addons instalados por npm).
2. **Zero Dependência de UI ou Parser CLI:** Proibido depender de `ink`, `react`, `commander`, `@generic-cli/components` (os módulos declaram essa dependência diretamente), `@generic-cli/core` ou `@generic-cli/cli`.
3. **Contratos Puros:** Apenas tipos e funções identidade (`definePlatformModule`). Nenhuma lógica de runtime aqui.
4. **Compatibilidade com `@generic-cli/api`:** `PlatformContext` deve estender `AddonContext` estruturalmente para que o mesmo pipeline do registry e do host sirva módulos e addons.

## Verificação

```bash
pnpm --filter @generic-cli/platform-api run build
node --test dist/__tests__/*.test.js
```
