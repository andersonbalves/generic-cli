# `@generic-cli/core`

Camada interna da plataforma **Generic CLI**, implementando autenticação, configuração persistente (`~/.generic-cli/config.yaml`), descoberta de temas (`~/.generic-cli/themes/*.yaml`), despacho híbrido de logs/telemetria (fila em background com `Worker Thread` vs envio imediato) e registro/governança de plugins.

## Estrutura de Diretórios

```text
src/
├── auth/            # Implementação de AuthPort (sessão e validação de escopos)
├── config/          # CliConfigStore (~/.generic-cli/config.yaml), schemas Zod v4 e ConfigPort
├── themes/          # Presets nativos, descoberta de ~/.generic-cli/themes/*.yaml e fallback seguro
├── outbox/          # OutboxDispatcher, sanitização PII em node:worker_threads e flush imediato
├── telemetry/       # TelemetryCollector (track em fila vs trackImmediate crítico)
├── logging/         # StructuredLogger (debug/info/warn/error em fila vs critical imediato)
├── plugins/         # PluginRegistry, matriz apiVersion, adaptador v1->v2 e loader externo
├── runtime/         # CoreRuntime e Host Safety Net para comandos headless
└── __tests__/       # Testes de unidade e integração dos serviços core
```

## Fila em Background vs Envio Imediato

- **Fila (`enqueueBackground`):** Escrita em memória O(1) não-bloqueante → lote processado fora da thread principal via `node:worker_threads` (mascarando tokens sensíveis) → persistido de forma assíncrona em `~/.generic-cli/outbox/background-queue.jsonl` (com timer `.unref()`).
- **Imediato (`dispatchImmediate`):** Usado em eventos críticos de auditoria e crashes não tratados, aguardando gravação imediata em `~/.generic-cli/outbox/critical-immediate.jsonl`.
