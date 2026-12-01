# `@generic-cli/plugin-skills`

Plugin oficial de gerenciamento de skills para agentes de IA, demonstrando **Lazy Loading em 2 estágios**, validação com **Zod v4** + `safeTry`, `<MultiSelectList>`, `<TreeView>`, cancelamento de operação via `Esc` e atalhos customizados no rodapé.

## Estrutura de Diretórios

```text
src/
├── domain/
│   └── skill-catalog.ts      # Catálogo de domínio das skills
├── commands/
│   ├── install-skill.ts      # Handler funcional headless (ResultAsync + Zod v4 + AbortSignal)
│   └── list-skills.ts        # Handler funcional de listagem filtrada por escopo
├── tui/
│   ├── InstallSkillView.tsx  # Tela MultiSelect com atalhos [s] escopo, [a] agente e cancelamento Esc
│   └── ListSkillsView.tsx    # Explorador em TreeView (Space expande/recolhe) ou DataTable ([v])
├── manifest/
│   └── skills-manifest.ts    # Manifesto puro de Estágio 1 (zero imports pesados)
└── __tests__/
    └── skills.test.ts        # Testes unitários isolados usando @generic-cli/api/testing
```

## Comandos Contribuídos

- `generic-cli install skill [skillName] [--scope local|global] [--agent agy|claude|cursor]`
- `generic-cli list skill [--scope all|local|global] [--interactive]`
