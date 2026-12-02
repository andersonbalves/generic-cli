import {
  CURRENT_API_VERSION,
  type CommandDefinition,
  type LegacyPluginManifestV1,
  type LegacyPluginManifestV2,
  type PluginManifest,
} from '@generic-cli/api';
import { GOVERNED_GROUPS } from '@generic-cli/api';
import { adaptV2ToV3Manifest } from './v2-manifest-adapter.js';

/**
 * Legacy manifests predate the command namespace rules, so the adapter derives
 * their `commandPrefix` from the first non-governed root segment found.
 */
function deriveCommandPrefix(paths: ReadonlyArray<readonly string[]>): string | undefined {
  for (const path of paths) {
    const root = path[0];
    if (root && !GOVERNED_GROUPS.includes(root)) {
      return root;
    }
  }
  return undefined;
}

export function adaptV1ToV2Manifest(legacy: LegacyPluginManifestV1): LegacyPluginManifestV2 {
  const adaptedCommands: CommandDefinition[] = legacy.legacyCommands.map((cmd) => {
    const parts = cmd.commandPath
      .trim()
      .split(/\s+/)
      .filter((part) => part.length > 0);
    const nonEmptyPath: [string, ...string[]] =
      parts.length > 0 ? [parts[0]!, ...parts.slice(1)] : ['legacy'];

    return {
      path: nonEmptyPath,
      summary: cmd.summary,
      loadHeadless: async () => ({ execute: cmd.run }),
    };
  });

  return {
    id: legacy.id,
    name: legacy.name,
    version: legacy.version,
    apiVersion: 2,
    description: legacy.description,
    commands: adaptedCommands,
  };
}

/** v1 → v3 chains through the preserved v2 shape (single deprecation path). */
export function adaptV1ToV3Manifest(legacy: LegacyPluginManifestV1): PluginManifest {
  const adapted = adaptV1ToV2Manifest(legacy);
  const manifest = adaptV2ToV3Manifest(adapted);
  const prefix = deriveCommandPrefix(
    adapted.commands.map((cmd) => cmd.path as readonly string[]),
  );
  return prefix ? { ...manifest, commandPrefix: prefix } : manifest;
}
