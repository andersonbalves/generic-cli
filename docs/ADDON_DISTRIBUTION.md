# Distribuição de Addons (npm)

Como a Generic CLI instala, carrega, atualiza e remove addons — o ciclo de vida completo via npm, sem emular o npm.

## Addon home

A CLI é dona de um projeto npm dedicado:

```text
~/.generic-cli/
├─ config.yaml             preferências + registro de addons (enabled, grant)
└─ addons/                addon home
   ├─ package.json         private: true; dependências = addons instalados (pin exato)
   ├─ package-lock.json    resolved (URL de origem) + integrity (sha512) por pacote
   └─ node_modules/@acme/addon-x
```

- **Descoberta em runtime:** lê-se o `package.json` do addon home (fonte da verdade do que está instalado).
- **Registro em `config.yaml`:** guarda `enabled`, `version`, `origin`, `source` (URL resolved ou sha512 do tgz) e `permissions` (concessão do usuário).
- O nível de confiança **não** fica no arquivo: é recalculado no boot a partir do catálogo + origem + lockfile.

## Instalação

```bash
# Do registry (padrão: registry configurado no .npmrc do usuário; corporativo: Artifactory)
generic-cli install addon @acme/addon-x
generic-cli install addon @acme/addon-x@1.4.2

# De um .tgz local (artefato de pipeline / teste offline)
generic-cli install addon ./dist/acme-addon-x-1.4.2.tgz --trust

# Com registry explícito (ex.: Verdaccio local)
generic-cli install addon @acme/addon-x --registry http://localhost:4873
```

Como o npm é chamado pela CLI:

```bash
npm install --prefix ~/.generic-cli/addons \
  --ignore-scripts --no-audit --no-fund --legacy-peer-deps --save-exact \
  <spec>
```

| Flag                 | Por quê                                                                                                                      |
| :------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| `--ignore-scripts`   | Addons são publicados pré-compilados; nenhum `postinstall` roda                                                              |
| `--legacy-peer-deps` | Não instala `react`/`ink`/SDK no addon home; o host redireciona esses imports para as cópias dele (instância única de React) |
| `--save-exact`       | Versão exata, atualização só via `update addon`                                                                              |

### Origens aceitas e rejeitadas

| Spec                                          | Aceita?                                                                                           |
| :-------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| `@acme/addon-x[@versão]`                      | sim (registry)                                                                                    |
| `./caminho/x-1.2.0.tgz` (local)               | sim (origem `tarball`; capacidade `auth` sempre negada)                                           |
| `git+…`, `github:…`, `user/repo`, `https://…` | **não** — `UNSUPPORTED_INSTALL_SOURCE` (toda instalação passa pelo pipeline de CI/CD do registry) |

## Comunidade sem `--trust`

Addon fora do catálogo oficial é `community`. Sem `--trust`, a CLI **instala, inspeciona o manifesto (permissões pedidas) e desfaz** a instalação, devolvendo `UNTRUSTED_COMMUNITY_ADDON` com a lista das permissões. Com `--trust` (headless) ou confirmação na TUI, a concessão é gravada e vale a partir do próximo boot.

## Confiança (whitelist)

O catálogo oficial vive na CLI (`packages/cli/src/addons/official-catalog.ts`) e serve três papéis: whitelist de confiança, vitrine do marketplace e lista de built-ins. Regras:

- `builtin`: vem com a CLI (`builtin: true` no catálogo);
- `official`: está no catálogo **e** veio de registry **e** o host do `resolved` (lockfile) está em `cli.trustedRegistries` (lista vazia = qualquer registry);
- senão: `community`.

O `id` do manifesto **deve** ser igual ao `name` do `package.json` instalado (`ADDON_ID_MISMATCH`).

## Atualização e remoção

```bash
generic-cli update addon                    # todos
generic-cli update addon @acme/addon-x     # um
generic-cli uninstall addon @acme/addon-x
```

Na atualização, a concessão registrada é preservada; a permissão efetiva no boot é sempre **concessão ∩ declarado**, então permissões novas declaradas por uma versão nova exigem nova confirmação via `config addon-permissions`.

## Permissões

```bash
generic-cli config addon-permissions @acme/addon-x                # lista
generic-cli config addon-permissions @acme/addon-x --grant-auth   # concede auth
generic-cli config addon-permissions @acme/addon-x --revoke-auth  # revoga auth
```

Capacidades na v1: `auth` (broker — o addon nunca vê o token) e `env` (allow-list declarada no manifesto). Política default:

| Nível / origem         | `auth`                 | `env`                  |
| :--------------------- | :--------------------- | :--------------------- |
| `builtin`              | automático             | automático (declarado) |
| `official` / registry  | automático             | automático (declarado) |
| `community` / registry | confirmação do usuário | confirmação do usuário |
| `community` / tarball  | **negado**             | confirmação do usuário |

## Desenvolvendo addons sem publicar

1. **Addon de dev (código-fonte):** `GENERIC_CLI_DEV_ADDONS=./meu-addon generic-cli …` — carrega o manifesto direto do diretório (origem `local`, `community`). Continua disponível e é a porta usada pelo teste anti-drift do scaffolder.
2. **Simulando o registry corporativo (Verdaccio):**
   ```bash
   npx verdaccio -l 4873
   npm publish --registry http://localhost:4873
   generic-cli install addon @meu-time/addon-x --registry http://localhost:4873 --trust
   ```
   O código é o mesmo usado contra o Artifactory; só muda a URL.

## Testes de integração

`packages/cli/src/__tests__/addon-lifecycle.test.ts` cobre o ciclo completo offline: registry npm mínimo em processo (packument + tarball), fixture de addon empacotado com `npm pack`, instalação via registry e via `.tgz`, boot do addon instalado, grant de `env`, negação de `auth` para tarball, rejeição de specs git, anti-spoof de escopo e `uninstall`.
