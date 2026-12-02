# `@generic-cli/config-manager`

PlatformModule oficial responsável pelas configurações da CLI: preferências globais (`cli.*` em `~/.generic-cli/config.yaml`), temas, registro de plugins instalados e concessão de permissões (`config plugin-permissions`).

## Comandos Contribuídos (raiz reservada `config`)

- `generic-cli config` — TUI de configuração (ou resumo headless fora de TTY)
- `generic-cli config show|get|set|reset`
- `generic-cli config plugin-enable <pkg>` / `config plugin-disable <pkg>`
- `generic-cli config plugin-permissions <pkg> [--grant auth|--revoke auth]` — lista e ajusta concessões (vale no próximo boot)
