import type { AddonContext } from '@generic-cli/api';
import type { CatalogEntry } from './catalog.js';
import type { AddonAdminPort } from './addon-admin-port.js';
import type { SettingsAdminPort } from './settings-admin-port.js';

/**
 * Privileged context for platform modules. Extends `AddonContext`
 * structurally so the same registry/host pipeline serves modules and addons.
 * Domain addons never receive `platform`.
 */
export interface PlatformContext extends AddonContext {
  /** Same value as `addonId` (kept explicit for module authors). */
  readonly moduleId: string;
  readonly platform: {
    readonly addons: AddonAdminPort;
    readonly settings: SettingsAdminPort;
    readonly catalog: readonly CatalogEntry[];
  };
}
