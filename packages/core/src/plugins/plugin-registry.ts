import {
  CliError,
  type CommandDefinition,
  type LegacyPluginManifestV1,
  type LegacyPluginManifestV2,
  type PluginManifest,
  type PluginOrigin,
  type PluginPermissions,
  type Result,
  type TrustTier,
  err,
  ok,
  parseSchema,
} from '@generic-cli/api';
import type { CatalogEntry } from '@generic-cli/platform-api';
import * as z from 'zod';
import type { TelemetryCollector } from '../telemetry/telemetry-service.js';
import {
  type ApiCompatibilityStatus,
  checkApiVersion,
} from './api-compatibility.js';
import { validateCommandNamespace } from './command-namespace.js';
import { loadDevPluginManifest, loadInstalledPluginManifest } from './load-installed-plugin.js';
import { computeTrustTier, type TrustDecision } from './trust.js';
import { adaptV1ToV3Manifest } from './v1-manifest-adapter.js';
import { adaptV2ToV3Manifest } from './v2-manifest-adapter.js';

const COMMAND_SEGMENT = /^[a-z0-9][a-z0-9-]*$/;

const BaseManifestEnvelopeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1),
  apiVersion: z.number().int(),
  description: z.string(),
});

const PermissionsSchema = z.object({
  auth: z.boolean().optional(),
  env: z.array(z.string().min(1)).optional(),
});

const ArgSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  required: z.boolean().optional(),
});

const OptionSchema = z.object({
  flags: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  defaultValue: z.union([z.string(), z.boolean()]).optional(),
  choices: z.array(z.string()).optional(),
});

const CommandSchema = z.object({
  path: z.array(z.string().regex(COMMAND_SEGMENT)).min(1),
  summary: z.string().min(1),
  description: z.string().optional(),
  examples: z.array(z.string()).optional(),
  args: z.array(ArgSchema).optional(),
  options: z.array(OptionSchema).optional(),
  resolveMode: z.function().optional(),
  loadHeadless: z.function(),
  loadTui: z.function().optional(),
});

const ManifestV3Schema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1),
  apiVersion: z.literal(3),
  description: z.string(),
  permissions: PermissionsSchema.optional(),
  commandPrefix: z.string().regex(COMMAND_SEGMENT).optional(),
  commands: z.array(CommandSchema).min(1),
  configFields: z.array(z.record(z.string(), z.unknown())).optional(),
  loadConfigSchema: z.function().optional(),
});

/** Where a plugin came from — supplied by the host, never by the plugin. */
export interface RegisterProvenance {
  readonly packageName: string;
  readonly origin: PluginOrigin;
  readonly source?: string;
  readonly installedVersion?: string;
  readonly builtin?: boolean;
  readonly catalogEntry?: CatalogEntry | null;
  readonly trustedRegistries?: readonly string[];
  readonly isPlatformModule?: boolean;
}

export interface RegisteredPlugin {
  readonly manifest: PluginManifest;
  readonly kind: 'plugin' | 'module';
  readonly packageName: string;
  readonly origin: PluginOrigin;
  readonly source?: string;
  readonly installedVersion?: string;
  readonly trustTier: TrustTier;
  readonly trustReason: string;
  readonly compatibility: ApiCompatibilityStatus;
  readonly declaredPermissions: PluginPermissions;
}

export interface ResolvedCommandEntry {
  readonly plugin: RegisteredPlugin;
  readonly command: CommandDefinition;
  readonly key: string;
}

export class PluginRegistry {
  private readonly plugins = new Map<string, RegisteredPlugin>();
  private readonly leafCommands = new Map<string, ResolvedCommandEntry>();
  private readonly prefixOwners = new Map<string, string>();
  private readonly telemetry: TelemetryCollector;
  private readonly trustedRegistries: readonly string[];

  constructor(options: {
    readonly telemetry: TelemetryCollector;
    readonly trustedRegistries?: readonly string[];
    readonly isDevMode?: boolean;
  }) {
    this.telemetry = options.telemetry;
    this.trustedRegistries = options.trustedRegistries ?? [];
  }

  register(
    rawManifest: unknown,
    provenance?: Partial<RegisterProvenance>,
  ): Result<RegisteredPlugin, CliError> {
    const envelopeRes = parseSchema(
      BaseManifestEnvelopeSchema,
      rawManifest,
      'INVALID_PLUGIN_MANIFEST',
    );
    if (envelopeRes.isErr()) return err(envelopeRes.error);
    const envelope = envelopeRes.value;

    const explicitProvenance: RegisterProvenance = {
      packageName: provenance?.packageName ?? envelope.id,
      origin: provenance?.origin ?? 'local',
      source: provenance?.source,
      installedVersion: provenance?.installedVersion,
      builtin: provenance?.builtin,
      catalogEntry: provenance?.catalogEntry ?? null,
      trustedRegistries: provenance?.trustedRegistries ?? this.trustedRegistries,
      isPlatformModule: provenance?.isPlatformModule,
    };

    if (this.plugins.has(envelope.id)) {
      return err(
        CliError.conflict(
          'DUPLICATE_PLUGIN_ID',
          `O plugin "${envelope.id}" já foi registrado.`,
        ),
      );
    }

    const compatibility = checkApiVersion(envelope.apiVersion);
    if (compatibility.state === 'UNSUPPORTED') {
      this.telemetry.record(envelope.id, 'community', 'plugin.unsupported_api_version', {
        apiVersion: envelope.apiVersion,
      });
      return err(
        CliError.validation('UNSUPPORTED_API_VERSION', compatibility.reason, {
          hint: `Execute "generic-cli install cli-plugin ${envelope.id}" para atualizar o plugin.`,
        }),
      );
    }

    // Normalize to the active contract (v1 → v2 → v3, v2 → v3).
    let normalizedManifest: PluginManifest;
    if (envelope.apiVersion === 1) {
      normalizedManifest = adaptV1ToV3Manifest(rawManifest as LegacyPluginManifestV1);
      this.telemetry.record(envelope.id, 'community', 'plugin.deprecated_api_version', {
        fromApiVersion: 1,
        sunsetDate: compatibility.state === 'DEPRECATED' ? compatibility.sunsetDate : '',
      });
      this.notifyDeprecation(envelope.id, compatibility);
    } else if (envelope.apiVersion === 2) {
      normalizedManifest = adaptV2ToV3Manifest(rawManifest as LegacyPluginManifestV2);
      this.telemetry.record(envelope.id, 'community', 'plugin.deprecated_api_version', {
        fromApiVersion: 2,
        sunsetDate: compatibility.state === 'DEPRECATED' ? compatibility.sunsetDate : '',
      });
      this.notifyDeprecation(envelope.id, compatibility);
    } else {
      normalizedManifest = rawManifest as PluginManifest;
    }

    // Full structural validation of the (normalized) active manifest.
    const fullRes = parseSchema(ManifestV3Schema, normalizedManifest, 'INVALID_PLUGIN_MANIFEST');
    if (fullRes.isErr()) {
      return err(
        CliError.validation(
          'INVALID_PLUGIN_MANIFEST',
          `Manifesto do plugin "${envelope.id}" é inválido: ${fullRes.error.message}`,
          { hint: 'Verifique commands/path/loadHeadless conforme @generic-cli/api.' },
        ),
      );
    }

    // manifest.id must equal the npm package name the host read from disk.
    if (normalizedManifest.id !== explicitProvenance.packageName) {
      return err(
        CliError.validation(
          'PLUGIN_ID_MISMATCH',
          `O manifesto declara id "${normalizedManifest.id}", mas o pacote instalado é "${explicitProvenance.packageName}".`,
          { hint: 'Alinhe o campo `id` do manifesto ao `name` do package.json.' },
        ),
      );
    }

    // Command namespace rules (reserved roots, governed groups, prefix).
    const namespaceRes = validateCommandNamespace({
      manifestId: normalizedManifest.id,
      commandPrefix: normalizedManifest.commandPrefix,
      paths: normalizedManifest.commands.map((cmd) => cmd.path as readonly string[]),
      isPlatformModule: explicitProvenance.isPlatformModule === true,
    });
    if (namespaceRes.isErr()) return err(namespaceRes.error);

    const trust: TrustDecision = computeTrustTier({
      packageName: normalizedManifest.id,
      origin: explicitProvenance.origin,
      resolvedUrl:
        explicitProvenance.origin === 'registry' ? explicitProvenance.source : undefined,
      builtin: explicitProvenance.builtin,
      catalogEntry: explicitProvenance.catalogEntry,
      trustedRegistries: explicitProvenance.trustedRegistries ?? [],
    });

    const registered: RegisteredPlugin = {
      manifest: normalizedManifest,
      kind: explicitProvenance.isPlatformModule === true ? 'module' : 'plugin',
      packageName: explicitProvenance.packageName,
      origin: explicitProvenance.origin,
      source: explicitProvenance.source,
      installedVersion: explicitProvenance.installedVersion,
      trustTier: trust.trustTier,
      trustReason: trust.reason,
      compatibility,
      declaredPermissions: normalizedManifest.permissions ?? {},
    };

    // Command-path collisions: exact duplicates AND leaf/group shadowing
    // across DIFFERENT manifests. Within the same manifest a root leaf with
    // children (e.g. `config` + `config show`) is the group-with-action pattern.
    const newPaths = normalizedManifest.commands.map((cmd) => cmd.path as readonly string[]);
    for (const path of newPaths) {
      const key = path.join(' ');
      const existing = this.leafCommands.get(key);
      if (existing && existing.plugin.manifest.id !== envelope.id) {
        return err(
          CliError.conflict(
            'COMMAND_PATH_COLLISION',
            `Conflito de comando "${key}" entre "${envelope.id}" e "${existing.plugin.manifest.id}".`,
          ),
        );
      }
      if (existing && existing.plugin.manifest.id === envelope.id) {
        return err(
          CliError.conflict(
            'COMMAND_PATH_COLLISION',
            `Caminho de comando duplicado "${key}" no manifesto "${envelope.id}".`,
          ),
        );
      }
      for (const [existingKey, existingEntry] of this.leafCommands) {
        if (existingEntry.plugin.manifest.id === envelope.id) continue;
        const existingPath = existingKey.split(' ');
        const isProperPrefix =
          existingPath.length < path.length &&
          existingPath.every((segment, idx) => segment === path[idx]);
        if (isProperPrefix) {
          return err(
            CliError.conflict(
              'COMMAND_PATH_COLLISION',
              `O comando "${key}" de "${envelope.id}" sombreia a folha "${existingKey}" de "${existingEntry.plugin.manifest.id}".`,
            ),
          );
        }
        const newIsProperPrefix =
          path.length < existingPath.length &&
          path.every((segment, idx) => segment === existingPath[idx]);
        if (newIsProperPrefix) {
          return err(
            CliError.conflict(
              'COMMAND_PATH_COLLISION',
              `A folha "${key}" de "${envelope.id}" colide com o grupo já ocupado por "${existingKey}" (${existingEntry.plugin.manifest.id}).`,
            ),
          );
        }
      }
    }

    // Prefix uniqueness for non-governed roots.
    if (normalizedManifest.commandPrefix !== undefined) {
      const owner = this.prefixOwners.get(normalizedManifest.commandPrefix);
      if (owner && owner !== envelope.id) {
        return err(
          CliError.conflict(
            'COMMAND_PREFIX_COLLISION',
            `O commandPrefix "${normalizedManifest.commandPrefix}" já está ocupado por "${owner}".`,
          ),
        );
      }
      this.prefixOwners.set(normalizedManifest.commandPrefix, envelope.id);
    }

    for (const cmd of normalizedManifest.commands) {
      const key = (cmd.path as readonly string[]).join(' ');
      this.leafCommands.set(key, { plugin: registered, command: cmd, key });
    }

    this.plugins.set(envelope.id, registered);
    return ok(registered);
  }

  /** Loads an npm-installed plugin from the plugin home and registers it. */
  async loadInstalled(
    pluginsDir: string,
    packageName: string,
    provenance?: Partial<RegisterProvenance>,
  ): Promise<Result<RegisteredPlugin, CliError>> {
    const loaded = await loadInstalledPluginManifest(pluginsDir, packageName);
    if (loaded.isErr()) return err(loaded.error);
    return this.register(loaded.value, {
      packageName,
      origin: 'registry',
      ...provenance,
    });
  }

  /** Loads a dev plugin directory (CLI_DEV_PLUGINS). */
  async loadDevDir(
    dirPath: string,
  ): Promise<Result<RegisteredPlugin, CliError>> {
    const loaded = await loadDevPluginManifest(dirPath);
    if (loaded.isErr()) return err(loaded.error);
    const envelope = (
      parseSchema(BaseManifestEnvelopeSchema, loaded.value, 'INVALID_PLUGIN_MANIFEST')
    );
    if (envelope.isErr()) return err(envelope.error);
    return this.register(loaded.value, {
      packageName: envelope.value.id,
      origin: 'local',
    });
  }

  private notifyDeprecation(id: string, compatibility: ApiCompatibilityStatus): void {
    if (compatibility.state !== 'DEPRECATED') return;
    // Visible to normal users: sunset is user-facing information, not dev noise.
    process.stderr.write(`[DEPRECATION] [${id}] ${compatibility.notice}\n`);
  }

  listPlugins(): readonly RegisteredPlugin[] {
    return Array.from(this.plugins.values()).filter((p) => p.kind === 'plugin');
  }

  listModules(): readonly RegisteredPlugin[] {
    return Array.from(this.plugins.values()).filter((p) => p.kind === 'module');
  }

  listCommands(): readonly ResolvedCommandEntry[] {
    return Array.from(this.leafCommands.values());
  }

  getEntryByKey(key: string): ResolvedCommandEntry | undefined {
    return this.leafCommands.get(key);
  }

  getSubcommandsUnderPrefix(prefix: readonly string[]): readonly ResolvedCommandEntry[] {
    return this.listCommands().filter((entry) => {
      if (entry.command.path.length <= prefix.length) return false;
      return prefix.every((segment, idx) => entry.command.path[idx] === segment);
    });
  }
}
