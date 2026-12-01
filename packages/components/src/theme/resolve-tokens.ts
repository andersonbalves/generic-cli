import type { SemanticColorToken, ThemePalette } from '@generic-cli/api';

export function resolveSemanticTokens(
  palette: ThemePalette,
): Readonly<Record<SemanticColorToken, string>> {
  return {
    'fg.primary': palette.text,
    'fg.secondary': palette.subtext,
    'fg.muted': palette.muted,
    'fg.inverse': palette.base,
    'bg.canvas': palette.base,
    'bg.surface': palette.surface,
    'bg.elevated': palette.overlay,
    'border.subtle': palette.overlay,
    'border.focus': palette.brand,
    'border.strong': palette.subtext,
    'accent.brand': palette.brand,
    'accent.info': palette.cyan,
    'status.success': palette.green,
    'status.warning': palette.yellow,
    'status.danger': palette.red,
  };
}
