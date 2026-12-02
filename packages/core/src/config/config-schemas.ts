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

export const InstalledPluginEntrySchema = z.object({
  packageName: z.string().min(1),
  trustTier: z.enum(['official', 'community', 'builtin']),
  enabled: z.boolean().default(true),
  installedAt: z.string().default(''),
  version: z.string().optional(),
  origin: z.enum(['registry', 'tarball', 'local']).optional(),
  source: z.string().optional(),
  permissions: z
    .object({
      auth: z.boolean().optional(),
      env: z.array(z.string()).optional(),
    })
    .optional(),
});

export const CliSectionSchema = z.object({
  theme: z.string().min(1).default('dark'),
  allowPluginInstall: z.boolean().default(true),
  allowCommunityPlugins: z.boolean().default(true),
  telemetryEnabled: z.boolean().default(true),
  showFarewell: z.boolean().default(true),
  trustedRegistries: z.array(z.string().min(1)).default([]),
  installedPlugins: z.array(InstalledPluginEntrySchema).default([]),
});

export function createDefaultCliSettings(): CliGlobalSettings {
  return {
    theme: 'dark',
    allowPluginInstall: true,
    allowCommunityPlugins: true,
    telemetryEnabled: true,
    showFarewell: true,
    trustedRegistries: [],
    installedPlugins: [],
  };
}

export function toInstalledEntry(
  entry: InstalledPluginConfigEntry,
): z.output<typeof InstalledPluginEntrySchema> {
  return {
    packageName: entry.packageName,
    trustTier: entry.trustTier,
    enabled: entry.enabled,
    installedAt: entry.installedAt,
    version: entry.version,
    origin: entry.origin,
    source: entry.source,
    permissions: entry.permissions
      ? {
          auth: entry.permissions.auth,
          env: entry.permissions.env ? [...entry.permissions.env] : undefined,
        }
      : undefined,
  };
}
