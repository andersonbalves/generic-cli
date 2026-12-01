# AGENTS.md — `@community/plugin-hello`

Diretrizes para agentes de IA neste pacote de exemplo comunitário.

## Regras

1. **Propósito de Teste de Retrocompatibilidade:** Mantenha propositalmente `apiVersion: 1` (`LegacyPluginManifestV1`) neste pacote, pois ele valida o adaptador de depreciação (`v1ToV2Adapter`) na suíte de integração da CLI.
2. **Zero Acoplamento Interno:** Este pacote representa um módulo NPM externo de terceiro; só pode referenciar `@generic-cli/api` em `peerDependencies` e não deve ser adicionado às `dependencies` fixas de `@generic-cli/cli`.
