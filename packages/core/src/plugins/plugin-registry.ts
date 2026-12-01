import {
  CliError,
  type CommandDefinition,
  type LegacyPluginManifestV1,
  type PluginManifest,
  type Result,
  type TrustTier,
  err,
  ok,
  parseSchema,
} from '@generic-cli/api';
import * as z from 'zod';
import type { TelemetryCollector } from '../telemetry/telemetry-service.js';
import {
  type ApiCompatibilityStatus,
  checkApiVersion,
  inferTrustTier,
} from './api-compatibility.js';
import { loadManifestFromExternalDir } from './external-plugin-loader.js';
import { adaptV1ToV2Manifest } from './v1-manifest-adapter.js';

const BaseManifestEnvelopeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1),
  apiVersion: z.number().int(),
  description: z.string(),
});

export interface RegisteredPlugin {
  readonly manifest: PluginManifest;
  readonly trustTier: TrustTier;
  readonly compatibility: ApiCompatibilityStatus;
}

export interface ResolvedCommandEntry {
  readonly plugin: RegisteredPlugin;
  readonly command: CommandDefinition;
  readonly key: string;
}

export class PluginRegistry {
  private readonly plugins = new Map<string, RegisteredPlugin>();
  private readonly leafCommands = new Map<string, ResolvedCommandEntry>();
  private readonly telemetry: TelemetryCollector;
  private readonly isDevMode: boolean;

  constructor(options: {
    readonly telemetry: TelemetryCollector;
    readonly isDevMode?: boolean;
  }) {
    this.telemetry = options.telemetry;
    this.isDevMode = options.isDevMode ?? false;
  }

  register(
    rawManifest: unknown,
    explicitTrust?: TrustTier,
  ): Result<RegisteredPlugin, CliError> {
    const envelopeRes = parseSchema(
      BaseManifestEnvelopeSchema,
      rawManifest,
      'INVALID_PLUGIN_MANIFEST',
    );
    if (envelopeRes.isErr()) return err(envelopeRes.error);

    const envelope = envelopeRes.value;
    if (this.plugins.has(envelope.id)) {
      return err(
        CliError.conflict(
          'DUPLICATE_PLUGIN_ID',
          `O plugin "${envelope.id}" já foi registrado.`,
        ),
      );
    }

    const trustTier = explicitTrust ?? inferTrustTier(envelope.id);
    const compatibility = checkApiVersion(envelope.apiVersion);

    if (compatibility.state === 'UNSUPPORTED') {
      this.telemetry.record(envelope.id, trustTier, 'plugin.unsupported_api_version', {
        apiVersion: envelope.apiVersion,
      });
      return err(
        CliError.validation('UNSUPPORTED_API_VERSION', compatibility.reason, {
          hint: `Execute "generic-cli install cli-plugin ${envelope.id}" para atualizar o plugin.`,
        }),
      );
    }

    let normalizedManifest: PluginManifest;
    if (compatibility.state === 'DEPRECATED') {
      normalizedManifest = adaptV1ToV2Manifest(rawManifest as LegacyPluginManifestV1);
      this.telemetry.record(envelope.id, trustTier, 'plugin.deprecated_api_version', {
        fromApiVersion: envelope.apiVersion,
        sunsetDate: compatibility.sunsetDate,
      });
      if (this.isDevMode) {
        process.stderr.write(`[DEPRECATION] [${envelope.id}] ${compatibility.notice}\n`);
      }
    } else {
      normalizedManifest = rawManifest as PluginManifest;
    }

    const registered: RegisteredPlugin = {
      manifest: normalizedManifest,
      trustTier,
      compatibility,
    };

    for (const cmd of normalizedManifest.commands) {
      const key = cmd.path.join(' ');
      const existing = this.leafCommands.get(key);
      if (existing) {
        return err(
          CliError.conflict(
            'COMMAND_PATH_COLLISION',
            `Conflito de comando "${key}" entre "${envelope.id}" e "${existing.plugin.manifest.id}".`,
          ),
        );
      }
    }

    for (const cmd of normalizedManifest.commands) {
      const key = cmd.path.join(' ');
      this.leafCommands.set(key, {
        plugin: registered,
        command: cmd,
        key,
      });
    }

    this.plugins.set(envelope.id, registered);
    return ok(registered);
  }

  async loadExternalPluginDirs(
    dirPaths: readonly string[],
  ): Promise<ReadonlyArray<{ readonly path: string; readonly error?: CliError }>> {
    const outcomes: Array<{ readonly path: string; readonly error?: CliError }> = [];

    for (const rawDir of dirPaths) {
      if (!rawDir.trim()) continue;
      const loaded = await loadManifestFromExternalDir(rawDir);
      if (loaded.isErr()) {
        outcomes.push({ path: rawDir, error: loaded.error });
        continue;
      }

      const regRes = this.register(loaded.value);
      if (regRes.isErr()) {
        outcomes.push({ path: rawDir, error: regRes.error });
      } else {
        outcomes.push({ path: rawDir });
      }
    }

    return outcomes;
  }

  listPlugins(): readonly RegisteredPlugin[] {
    return Array.from(this.plugins.values());
  }

  listCommands(): readonly ResolvedCommandEntry[] {
    return Array.from(this.leafCommands.values());
  }

  getSubcommandsUnderPrefix(prefix: readonly string[]): readonly ResolvedCommandEntry[] {
    return this.listCommands().filter((entry) => {
      if (entry.command.path.length <= prefix.length) return false;
      return prefix.every((segment, idx) => entry.command.path[idx] === segment);
    });
  }
}
