import type { CliGlobalSettings, InstalledAddonConfigEntry } from '@generic-cli/api';
import * as z from 'zod';

export type EditableCliSettingKey =
  | 'theme'
  | 'allowAddonInstall'
  | 'allowCommunityAddons'
  | 'telemetryEnabled'
  | 'showFarewell';

export const EDITABLE_CLI_SETTING_KEYS: readonly EditableCliSettingKey[] = [
  'theme',
  'allowAddonInstall',
  'allowCommunityAddons',
  'telemetryEnabled',
  'showFarewell',
];

export const InstalledAddonEntrySchema = z.object({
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
  allowAddonInstall: z.boolean().default(true),
  allowCommunityAddons: z.boolean().default(true),
  telemetryEnabled: z.boolean().default(true),
  showFarewell: z.boolean().default(true),
  trustedRegistries: z.array(z.string().min(1)).default([]),
  installedAddons: z.array(InstalledAddonEntrySchema).default([]),
});

export function createDefaultCliSettings(): CliGlobalSettings {
  return {
    theme: 'dark',
    allowAddonInstall: true,
    allowCommunityAddons: true,
    telemetryEnabled: true,
    showFarewell: true,
    trustedRegistries: [],
    installedAddons: [],
  };
}

export function toInstalledEntry(
  entry: InstalledAddonConfigEntry,
): z.output<typeof InstalledAddonEntrySchema> {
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
