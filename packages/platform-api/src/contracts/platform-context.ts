import type { PluginContext } from '@generic-cli/api';
import type { CatalogEntry } from './catalog.js';
import type { PluginAdminPort } from './plugin-admin-port.js';
import type { SettingsAdminPort } from './settings-admin-port.js';

/**
 * Privileged context for platform modules. Extends `PluginContext`
 * structurally so the same registry/host pipeline serves modules and plugins.
 * Domain plugins never receive `platform`.
 */
export interface PlatformContext extends PluginContext {
  /** Same value as `pluginId` (kept explicit for module authors). */
  readonly moduleId: string;
  readonly platform: {
    readonly plugins: PluginAdminPort;
    readonly settings: SettingsAdminPort;
    readonly catalog: readonly CatalogEntry[];
  };
}
