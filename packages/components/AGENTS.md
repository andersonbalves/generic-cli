# AGENTS.md — `@generic-cli/components`

Diretrizes obrigatórias para agentes de IA mantendo o Design System TUI público.

## Regras de Arquitetura e Design System

1. **Encapsulamento Total do `ink`:** Autores de plugins não importam `ink`. Todo componente ou hook necessário para construir telas TUI deve ser exposto por este pacote com semântica própria.
2. **Proibição de Cores Arbitrárias:** Nenhuma prop pública de componente pode aceitar `string` livre para cores. Utilize exclusivamente `SemanticColorToken` de `@generic-cli/api` resolvido via `useTheme().resolveColor(token)`.
3. **Público e Desacoplado:** Proibido depender de `@generic-cli/core`, `@generic-cli/cli` ou `commander`. `@generic-cli/api` e `react` devem permanecer em `peerDependencies`.
4. **Um Componente/Hook por Arquivo:** Cada componente visual ou hook deve residir em seu próprio arquivo dentro de `layout/`, `data-display/`, `inputs/`, `keymap/`, `theme/`, `boundary/` ou `runtime/`.
5. **Respeito às Teclas Reservadas:** Componentes interativos devem respeitar o `KeymapContext` (`isTextInputFocused` em inputs de texto, `Space` para toggle/expansão, `Esc` delegado ao `KeymapProvider`).

## Verificação

```bash
pnpm --filter @generic-cli/components run build
node --test dist/__tests__/*.test.js
```
