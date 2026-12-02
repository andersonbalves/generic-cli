import {
  CliError,
  type CommandDefinition,
  type LegacyAddonManifestV1,
  type LegacyAddonManifestV2,
  type AddonManifest,
  type AddonOrigin,
  type AddonPermissions,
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
import { loadDevAddonManifest, loadInstalledAddonManifest } from './load-installed-addon.js';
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
  variadic: z.boolean().optional(),
});

const OptionSchema = z.object({
  flags: z.string().min(1),
  name: z.string().min(1).optional(),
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

/** Where a addon came from — supplied by the host, never by the addon. */
export interface RegisterProvenance {
  readonly packageName: string;
  readonly origin: AddonOrigin;
  readonly source?: string;
  readonly installedVersion?: string;
  readonly builtin?: boolean;
  readonly catalogEntry?: CatalogEntry | null;
  readonly trustedRegistries?: readonly string[];
  readonly isPlatformModule?: boolean;
}

export interface RegisteredAddon {
  readonly manifest: AddonManifest;
  readonly kind: 'addon' | 'module';
  readonly packageName: string;
  readonly origin: AddonOrigin;
  readonly source?: string;
  readonly installedVersion?: string;
  readonly trustTier: TrustTier;
  readonly trustReason: string;
  readonly compatibility: ApiCompatibilityStatus;
  readonly declaredPermissions: AddonPermissions;
}

export interface ResolvedCommandEntry {
  readonly addon: RegisteredAddon;
  readonly command: CommandDefinition;
  readonly key: string;
}

export class AddonRegistry {
  private readonly addons = new Map<string, RegisteredAddon>();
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
  ): Result<RegisteredAddon, CliError> {
    const envelopeRes = parseSchema(
      BaseManifestEnvelopeSchema,
      rawManifest,
      'INVALID_ADDON_MANIFEST',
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

    if (this.addons.has(envelope.id)) {
      return err(
        CliError.conflict(
          'DUPLICATE_ADDON_ID',
          `O addon "${envelope.id}" já foi registrado.`,
        ),
      );
    }

    const compatibility = checkApiVersion(envelope.apiVersion);
    if (compatibility.state === 'UNSUPPORTED') {
      this.telemetry.record(envelope.id, 'community', 'addon.unsupported_api_version', {
        apiVersion: envelope.apiVersion,
      });
      return err(
        CliError.validation('UNSUPPORTED_API_VERSION', compatibility.reason, {
          hint: `Execute "generic-cli install addon ${envelope.id}" para atualizar o addon.`,
        }),
      );
    }

    // Normalize to the active contract (v1 → v2 → v3, v2 → v3).
    let normalizedManifest: AddonManifest;
    if (envelope.apiVersion === 1) {
      normalizedManifest = adaptV1ToV3Manifest(rawManifest as LegacyAddonManifestV1);
      this.telemetry.record(envelope.id, 'community', 'addon.deprecated_api_version', {
        fromApiVersion: 1,
        sunsetDate: compatibility.state === 'DEPRECATED' ? compatibility.sunsetDate : '',
      });
      this.notifyDeprecation(envelope.id, compatibility);
    } else if (envelope.apiVersion === 2) {
      normalizedManifest = adaptV2ToV3Manifest(rawManifest as LegacyAddonManifestV2);
      this.telemetry.record(envelope.id, 'community', 'addon.deprecated_api_version', {
        fromApiVersion: 2,
        sunsetDate: compatibility.state === 'DEPRECATED' ? compatibility.sunsetDate : '',
      });
      this.notifyDeprecation(envelope.id, compatibility);
    } else {
      normalizedManifest = rawManifest as AddonManifest;
    }

    // Full structural validation of the (normalized) active manifest.
    const fullRes = parseSchema(ManifestV3Schema, normalizedManifest, 'INVALID_ADDON_MANIFEST');
    if (fullRes.isErr()) {
      return err(
        CliError.validation(
          'INVALID_ADDON_MANIFEST',
          `Manifesto do addon "${envelope.id}" é inválido: ${fullRes.error.message}`,
          { hint: 'Verifique commands/path/loadHeadless conforme @generic-cli/api.' },
        ),
      );
    }

    // manifest.id must equal the npm package name the host read from disk.
    if (normalizedManifest.id !== explicitProvenance.packageName) {
      return err(
        CliError.validation(
          'ADDON_ID_MISMATCH',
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

    const registered: RegisteredAddon = {
      manifest: normalizedManifest,
      kind: explicitProvenance.isPlatformModule === true ? 'module' : 'addon',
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
      if (existing && existing.addon.manifest.id !== envelope.id) {
        return err(
          CliError.conflict(
            'COMMAND_PATH_COLLISION',
            `Conflito de comando "${key}" entre "${envelope.id}" e "${existing.addon.manifest.id}".`,
          ),
        );
      }
      if (existing && existing.addon.manifest.id === envelope.id) {
        return err(
          CliError.conflict(
            'COMMAND_PATH_COLLISION',
            `Caminho de comando duplicado "${key}" no manifesto "${envelope.id}".`,
          ),
        );
      }
      for (const [existingKey, existingEntry] of this.leafCommands) {
        if (existingEntry.addon.manifest.id === envelope.id) continue;
        const existingPath = existingKey.split(' ');
        const isProperPrefix =
          existingPath.length < path.length &&
          existingPath.every((segment, idx) => segment === path[idx]);
        if (isProperPrefix) {
          return err(
            CliError.conflict(
              'COMMAND_PATH_COLLISION',
              `O comando "${key}" de "${envelope.id}" sombreia a folha "${existingKey}" de "${existingEntry.addon.manifest.id}".`,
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
              `A folha "${key}" de "${envelope.id}" colide com o grupo já ocupado por "${existingKey}" (${existingEntry.addon.manifest.id}).`,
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
      this.leafCommands.set(key, { addon: registered, command: cmd, key });
    }

    this.addons.set(envelope.id, registered);
    return ok(registered);
  }

  /** Loads an npm-installed addon from the addon home and registers it. */
  async loadInstalled(
    addonsDir: string,
    packageName: string,
    provenance?: Partial<RegisterProvenance>,
  ): Promise<Result<RegisteredAddon, CliError>> {
    const loaded = await loadInstalledAddonManifest(addonsDir, packageName);
    if (loaded.isErr()) return err(loaded.error);
    return this.register(loaded.value, {
      packageName,
      origin: 'registry',
      ...provenance,
    });
  }

  /** Loads a dev addon directory (GENERIC_CLI_DEV_ADDONS). */
  async loadDevDir(
    dirPath: string,
  ): Promise<Result<RegisteredAddon, CliError>> {
    const loaded = await loadDevAddonManifest(dirPath);
    if (loaded.isErr()) return err(loaded.error);
    const envelope = (
      parseSchema(BaseManifestEnvelopeSchema, loaded.value, 'INVALID_ADDON_MANIFEST')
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

  listAddons(): readonly RegisteredAddon[] {
    return Array.from(this.addons.values()).filter((p) => p.kind === 'addon');
  }

  listModules(): readonly RegisteredAddon[] {
    return Array.from(this.addons.values()).filter((p) => p.kind === 'module');
  }

  listCommands(): readonly ResolvedCommandEntry[] {
    return Array.from(this.leafCommands.values());
  }

  getAddon(id: string): RegisteredAddon | undefined {
    return this.addons.get(id);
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
