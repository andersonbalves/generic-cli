# AGENTS.md — `@generic-cli/core`

Diretrizes obrigatórias para agentes de IA trabalhando no runtime interno da plataforma.

## Regras Arquiteturais

1. **Independência de UI e Parser CLI:** Este pacote **jamais** pode importar `ink`, `react`, `@generic-cli/components` ou `commander`. Ele deve permanecer 100% testável programaticamente em qualquer ambiente Node.js.
2. **Resiliência de Configuração e Temas:** Erros de sintaxe ou validação Zod em `~/.generic-cli/config.yaml` ou `~/.generic-cli/themes/*.yaml` **nunca** devem derrubar a inicialização da CLI; aplique fallback seguro e registre warning.
3. **Preservação das Raízes de Plugins no YAML:** Ao gravar a chave `cli:` em `~/.generic-cli/config.yaml`, preserve intactas todas as demais chaves na raiz do documento YAML (que pertencem às configurações individuais de cada plugin).
4. **Não Bloquear o Event Loop:** Timers de background no `OutboxDispatcher` devem sempre chamar `.unref()`, e sanitização pesada em lote deve passar pelo `worker-sanitizer.ts` (`node:worker_threads`).
5. **Host Safety Net:** Qualquer chamada a código de plugin em `CoreRuntime.executeHeadless` deve capturar exceções acidentais (`try/catch`), convertê-las em `CliError.internal('UNHANDLED_PLUGIN_EXCEPTION')` e registrar telemetria imediata.
6. **Organização por Domínio:** Mantenha 1 serviço/adaptador por arquivo dentro de `auth/`, `config/`, `themes/`, `outbox/`, `telemetry/`, `logging/`, `plugins/` e `runtime/`.
