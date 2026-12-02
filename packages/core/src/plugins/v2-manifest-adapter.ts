import { CURRENT_API_VERSION, type LegacyPluginManifestV2, type PluginManifest } from '@generic-cli/api';
import { GOVERNED_GROUPS } from '@generic-cli/api';

/**
 * v2 → v3: carries commands/config forward; permissions and commandPrefix are
 * v3-only. v2 manifests predate the namespace rules, so the adapter derives
 * `commandPrefix` from the first non-governed root segment when missing.
 */
export function adaptV2ToV3Manifest(legacy: LegacyPluginManifestV2): PluginManifest {
  const paths = legacy.commands.map((cmd) => cmd.path as readonly string[]);
  const derivedPrefix = paths
    .map((path) => path[0])
    .find((root): root is string => Boolean(root) && !GOVERNED_GROUPS.includes(root!));

  return {
    id: legacy.id,
    name: legacy.name,
    version: legacy.version,
    apiVersion: CURRENT_API_VERSION,
    description: legacy.description,
    commands: [...legacy.commands],
    configFields: legacy.configFields ? [...legacy.configFields] : undefined,
    loadConfigSchema: legacy.loadConfigSchema,
    commandPrefix: derivedPrefix,
  };
}
