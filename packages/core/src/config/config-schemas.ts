import type { CliGlobalSettings, InstalledPluginConfigEntry } from '@generic-cli/api';
import * as z from 'zod';

export type EditableCliSettingKey =
  | 'theme'
  | 'allowPluginInstall'
  | 'allowCommunityPlugins'
  | 'telemetryEnabled'
  | 'showFarewell';

export const EDITABLE_CLI_SETTING_KEYS: readonly EditableCliSettingKey[] = [
  'theme',
  'allowPluginInstall',
  'allowCommunityPlugins',
  'telemetryEnabled',
  'showFarewell',
];

export const DEFAULT_OFFICIAL_PLUGINS: readonly InstalledPluginConfigEntry[] = [
  {
    packageName: '@generic-cli/plugin-skills',
    trustTier: 'official',
    enabled: true,
    installedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    packageName: '@generic-cli/plugin-manager',
    trustTier: 'official',
    enabled: true,
    installedAt: '2026-01-01T00:00:00.000Z',
  },
];

export const InstalledPluginEntrySchema = z.object({
  packageName: z.string().min(1),
  trustTier: z.enum(['official', 'community']),
  enabled: z.boolean().default(true),
  installedAt: z.string().default('2026-01-01T00:00:00.000Z'),
});

export const CliSectionSchema = z.object({
  theme: z.string().min(1).default('dark'),
  allowPluginInstall: z.boolean().default(true),
  allowCommunityPlugins: z.boolean().default(true),
  telemetryEnabled: z.boolean().default(true),
  showFarewell: z.boolean().default(true),
  installedPlugins: z
    .array(InstalledPluginEntrySchema)
    .default(() => [...DEFAULT_OFFICIAL_PLUGINS]),
});

export function createDefaultCliSettings(): CliGlobalSettings {
  return {
    theme: 'dark',
    allowPluginInstall: true,
    allowCommunityPlugins: true,
    telemetryEnabled: true,
    showFarewell: true,
    installedPlugins: [...DEFAULT_OFFICIAL_PLUGINS],
  };
}
