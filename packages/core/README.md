# `@generic-cli/core`

Camada interna da plataforma **Generic CLI**, implementando autenticação (broker), configuração persistente atômica (`~/.generic-cli/config.yaml`), descoberta de temas (`~/.generic-cli/themes/*.yaml`), despacho híbrido de logs/telemetria (worker reutilizável + `TelemetrySink` plugável + rotação JSONL), addon home npm e governança de addons.

## Estrutura de Diretórios

```text
src/
├── auth/            # Implementação broker de AuthPort (sem expor token cru)
├── config/          # CliConfigStore (~/.generic-cli/config.yaml atômico + preservação YAML), schemas Zod v4 e ConfigPort
├── themes/          # Presets nativos, descoberta de ~/.generic-cli/themes/*.yaml e fallback seguro
├── outbox/          # OutboxDispatcher (rotação/retenção JSONL), redação de segredos em fonte única e worker reutilizável
├── telemetry/       # TelemetryCollector (teto em memória), TelemetrySink plugável (JsonlTelemetrySink default)
├── logging/         # StructuredLogger (debug/info/warn/error em fila vs critical imediato)
├── addons/          # AddonHome, AddonInstaller (npm real), AddonRegistry, confiança, namespace, peer-deps redirect, adaptadores v1/v2->v3
├── runtime/         # CoreRuntime, CapabilityPolicy, PlatformPorts, normalizeCliError e Host Safety Net
└── __tests__/       # Testes de unidade, fundação e robustez dos serviços core
```

## Fila em Background vs Envio Imediato

- **Fila (`enqueueBackground`):** Escrita em memória O(1) não-bloqueante → lote processado fora da thread principal via um único `node:worker_threads` reutilizável (com redação por nome de chave e padrão de valor em fonte única, timeout e fallback inline) → persistido em `~/.generic-cli/outbox/background-queue.jsonl` com rotação por tamanho (5 MiB) e retenção (últimos 5 arquivos).
- **Imediato (`dispatchImmediate`):** Usado em eventos críticos de auditoria, violações (`addon.throw_violation`) e crashes não tratados, aguardando gravação imediata em `~/.generic-cli/outbox/critical-immediate.jsonl` (também sanitizado e rotacionado).
- **Destinos plugáveis (`TelemetrySink`):** O `TelemetryCollector` despacha para uma lista de sinks (`JsonlTelemetrySink` por padrão), permitindo acoplar um futuro `OtlpTelemetrySink` (Datadog) sem alterar addons.
