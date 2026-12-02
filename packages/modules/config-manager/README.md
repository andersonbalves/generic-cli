# `@generic-cli/config-manager`

PlatformModule oficial responsável pelas configurações da CLI: preferências globais (`cli.*` em `~/.generic-cli/config.yaml`), temas, registro de addons instalados e concessão de permissões (`config addon-permissions`).

## Comandos Contribuídos (raiz reservada `config`)

- `generic-cli config` — TUI de configuração (ou resumo headless fora de TTY)
- `generic-cli config show|get|set|reset`
- `generic-cli config addon-enable <pkg>` / `config addon-disable <pkg>`
- `generic-cli config addon-permissions <pkg> [--grant auth|--revoke auth]` — lista e ajusta concessões (vale no próximo boot)
