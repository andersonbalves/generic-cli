import type { StandardSchemaV1 } from '../fp/schema-parser.js';
import type { CommandDefinition, HeadlessHandler } from './command-definition.js';
import type { PluginConfigFieldDescriptor } from './config-port.js';

export const CURRENT_API_VERSION = 2 as const;

export interface PluginManifest {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly apiVersion: typeof CURRENT_API_VERSION;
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

export type AnyPluginManifest = PluginManifest | LegacyPluginManifestV1;

export function definePlugin(manifest: PluginManifest): PluginManifest {
  return manifest;
}
