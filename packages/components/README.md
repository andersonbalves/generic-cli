# `@generic-cli/components`

Design System TUI público da **Generic CLI**, encapsulando **Ink 8** e **React 19** sob 3 camadas de Design Tokens, gerenciamento centralizado de atalhos (`KeymapProvider`) e isolamento de falhas (`PluginErrorBoundary`).

## Estrutura de Diretórios

```text
src/
├── theme/           # Paletas built-in (dark, light, dracula, catppuccin, tokyo-night), ThemeProvider e useTheme
├── keymap/          # KeymapProvider (Esc em 2 níveis), useCancelableAction e usePluginShortcuts
├── layout/          # Stack, Row, Panel, Divider, KeyHintBar e FarewellBanner
├── data-display/    # Text, Badge, StatusAlert, Spinner, DataTable e TreeView
├── inputs/          # SelectList, MultiSelectList e TextInput
├── boundary/        # PluginErrorBoundary (rede de segurança para views de plugins)
├── runtime/         # Wrappers mountTui, renderTuiToString e hooks de teclado
└── __tests__/       # Testes de renderização e boundary via renderTuiToString
```

## Padrão Global de Teclas

- **`Esc` (2 níveis automáticos):**
  1. Se houver ação assíncrona registrada via `useCancelableAction()`, cancela apenas a ação em curso (`AbortSignal`) sem fechar a tela.
  2. Caso contrário, desempilha a navegação (`pushBackHandler`) ou encerra a TUI.
- **`Space`:** Seleciona/desmarca itens em `<MultiSelectList>` e expande/recolhe nós em `<TreeView>`.
- **`t`:** Alterna preview de temas em tempo real.
- **Atalhos de Plugins (`usePluginShortcuts`):** Teclas não-reservadas registradas pela tela ativa aparecem automaticamente no rodapé `<KeyHintBar>`.
