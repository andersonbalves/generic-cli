import {
  CURRENT_API_VERSION,
  type CommandDefinition,
  type LegacyPluginManifestV1,
  type PluginManifest,
} from '@generic-cli/api';

export function adaptV1ToV2Manifest(legacy: LegacyPluginManifestV1): PluginManifest {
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
    apiVersion: CURRENT_API_VERSION,
    description: legacy.description,
    commands: adaptedCommands,
  };
}
