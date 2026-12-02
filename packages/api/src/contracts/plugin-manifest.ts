import type { StandardSchemaV1 } from '../fp/schema-parser.js';
import type { CommandDefinition, HeadlessHandler } from './command-definition.js';
import type { PluginConfigFieldDescriptor } from './config-port.js';
import type { PluginPermissions } from './plugin-permissions.js';

export const CURRENT_API_VERSION = 3 as const;

export interface PluginManifest {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly apiVersion: typeof CURRENT_API_VERSION;
  readonly description: string;
  /**
   * Capabilities the plugin requests. The host grants them per its policy
   * (trust tier × install origin × user confirmation).
   */
  readonly permissions?: PluginPermissions;
  /**
   * Exclusive first path segment for commands that live outside the governed
   * groups (`install`, `list`, `init`). Required when a plugin contributes any
   * command whose root segment is not a governed group.
   */
  readonly commandPrefix?: string;
  readonly commands: readonly CommandDefinition[];
  readonly configFields?: readonly PluginConfigFieldDescriptor[];
  readonly loadConfigSchema?: () => Promise<{ readonly schema: StandardSchemaV1 }>;
}

/** Preserved contract for plugins still on apiVersion 2 (deprecated). */
export interface LegacyPluginManifestV2 {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly apiVersion: 2;
  readonly description: string;
  readonly commands: readonly CommandDefinition[];
  readonly configFields?: readonly PluginConfigFieldDescriptor[];
  readonly loadConfigSchema?: () => Promise<{ readonly schema: StandardSchemaV1 }>;
}

export interface LegacyPluginManifestV1 {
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

export type AnyPluginManifest = PluginManifest | LegacyPluginManifestV2 | LegacyPluginManifestV1;

export function definePlugin(manifest: PluginManifest): PluginManifest {
  return manifest;
}
