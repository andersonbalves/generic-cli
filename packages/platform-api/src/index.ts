export * from './contracts/catalog.js';
export * from './contracts/plugin-admin-port.js';
export * from './contracts/settings-admin-port.js';
export * from './contracts/platform-context.js';
export * from './contracts/platform-module-manifest.js';

// Convenience re-exports for module authors (types only, no runtime logic).
export type {
  ArgDescriptor,
  CliError,
  CliGlobalSettings,
  CommandDefinition,
  ExecutionEnv,
  GrantedPermissions,
  HeadlessOutput,
  InstalledPluginConfigEntry,
  OptionDescriptor,
  PluginPermissions,
  PublicCliSettings,
  RawCommandInput,
  Result,
  ResultAsync,
  TrustTier,
} from '@generic-cli/api';
