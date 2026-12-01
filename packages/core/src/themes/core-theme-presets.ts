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

export const CORE_THEME_PRESETS: Readonly<Record<string, ThemeDefinition>> = {
  dark: {
    name: 'dark',
    mode: 'dark',
    palette: {
      base: '#0f172a',
      surface: '#1e293b',
      overlay: '#334155',
      text: '#f8fafc',
      subtext: '#cbd5e1',
      muted: '#64748b',
      brand: '#38bdf8',
      blue: '#60a5fa',
      cyan: '#22d3ee',
      green: '#4ade80',
      yellow: '#facc15',
      red: '#f87171',
    },
  },
  light: {
    name: 'light',
    mode: 'light',
    palette: {
      base: '#ffffff',
      surface: '#f1f5f9',
      overlay: '#cbd5e1',
      text: '#0f172a',
      subtext: '#334155',
      muted: '#64748b',
      brand: '#0284c7',
      blue: '#2563eb',
      cyan: '#0891b2',
      green: '#16a34a',
      yellow: '#ca8a04',
      red: '#dc2626',
    },
  },
  dracula: {
    name: 'dracula',
    mode: 'dark',
    palette: {
      base: '#282a36',
      surface: '#343746',
      overlay: '#44475a',
      text: '#f8f8f2',
      subtext: '#e2e2dc',
      muted: '#6272a4',
      brand: '#bd93f9',
      blue: '#8be9fd',
      cyan: '#8be9fd',
      green: '#50fa7b',
      yellow: '#f1fa8c',
      red: '#ff5555',
    },
  },
  catppuccin: {
    name: 'catppuccin',
    mode: 'dark',
    palette: {
      base: '#1e1e2e',
      surface: '#313244',
      overlay: '#45475a',
      text: '#cdd6f4',
      subtext: '#a6adc8',
      muted: '#6c7086',
      brand: '#cba6f7',
      blue: '#89b4fa',
      cyan: '#89dceb',
      green: '#a6e3a1',
      yellow: '#f9e2af',
      red: '#f38ba8',
    },
  },
  'tokyo-night': {
    name: 'tokyo-night',
    mode: 'dark',
    palette: {
      base: '#1a1b26',
      surface: '#24283b',
      overlay: '#414868',
      text: '#c0caf5',
      subtext: '#a9b1d6',
      muted: '#565f89',
      brand: '#7aa2f7',
      blue: '#7dcfff',
      cyan: '#2ac3de',
      green: '#9ece6a',
      yellow: '#e0af68',
      red: '#f7768e',
    },
  },
};
