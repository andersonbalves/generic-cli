import type { StandardSchemaV1 } from '../fp/schema-parser.js';
import type { CommandDefinition, HeadlessHandler } from './command-definition.js';
import type { AddonConfigFieldDescriptor } from './config-port.js';
import type { AddonPermissions } from './addon-permissions.js';

export const CURRENT_API_VERSION = 3 as const;

export interface AddonManifest {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly apiVersion: typeof CURRENT_API_VERSION;
  readonly description: string;
  /**
   * Capabilities the addon requests. The host grants them per its policy
   * (trust tier × install origin × user confirmation).
   */
  readonly permissions?: AddonPermissions;
  /**
   * Exclusive first path segment for commands that live outside the governed
   * groups (`install`, `list`, `init`). Required when a addon contributes any
   * command whose root segment is not a governed group.
   */
  readonly commandPrefix?: string;
  readonly commands: readonly CommandDefinition[];
  readonly configFields?: readonly AddonConfigFieldDescriptor[];
  readonly loadConfigSchema?: () => Promise<{ readonly schema: StandardSchemaV1 }>;
}

/** Preserved contract for addons still on apiVersion 2 (deprecated). */
export interface LegacyAddonManifestV2 {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly apiVersion: 2;
  readonly description: string;
  readonly commands: readonly CommandDefinition[];
  readonly configFields?: readonly AddonConfigFieldDescriptor[];
  readonly loadConfigSchema?: () => Promise<{ readonly schema: StandardSchemaV1 }>;
}

export interface LegacyAddonManifestV1 {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly apiVersion: 1;
  readonly description: string;
  readonly legacyCommands: ReadonlyArray<{
    readonly commandPath: string;
    readonly summary: string;
    readonly run: HeadlessHandler;
  }>;
}

export type AnyAddonManifest = AddonManifest | LegacyAddonManifestV2 | LegacyAddonManifestV1;

export function defineAddon(manifest: AddonManifest): AddonManifest {
  return manifest;
}
