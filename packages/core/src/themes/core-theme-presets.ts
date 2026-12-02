import type { ThemeDefinition } from '@generic-cli/api';
import * as z from 'zod';

const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Cor deve estar em formato hexadecimal (#RRGGBB)');

export const YamlThemeSchema = z.object({
  name: z.string().min(1),
  mode: z.enum(['dark', 'light']),
  palette: z.object({
    base: HexColorSchema,
    surface: HexColorSchema,
    overlay: HexColorSchema,
    text: HexColorSchema,
    subtext: HexColorSchema,
    muted: HexColorSchema,
    brand: HexColorSchema,
    blue: HexColorSchema,
    cyan: HexColorSchema,
    green: HexColorSchema,
    yellow: HexColorSchema,
    red: HexColorSchema,
  }),
});

// Single source of truth lives in the public SDK (`@generic-cli/api`).
export { BUILT_IN_THEMES as CORE_THEME_PRESETS } from '@generic-cli/api';
export type { ThemeDefinition };
