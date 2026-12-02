import {
  CliError,
  type GrantedPermissions,
  type HeadlessOutput,
  type AddonContext,
  type AddonOrigin,
  type RawCommandInput,
  type Result,
  err,
  errAsync,
  isCliError,
} from '@generic-cli/api';
import type { CatalogEntry, PlatformContext } from '@generic-cli/platform-api';
import { createAuthService } from '../auth/auth-service.js';
import { AddonSecretsStore } from '../config/addon-secrets-store.js';
import { CliConfigStore } from '../config/cli-config-store.js';
import { createConfigPort } from '../config/create-config-port.js';
import { StructuredLogger } from '../logging/structured-logger.js';
import { OutboxDispatcher, type OutboxOptions } from '../outbox/outbox-dispatcher.js';
import { resolveAddonHomePaths, type AddonHomePaths } from '../addons/addon-home.js';
import {
  AddonRegistry,
  type RegisteredAddon,
  type ResolvedCommandEntry,
} from '../addons/addon-registry.js';
import { AddonInstaller } from '../addons/addon-installer.js';
import { TelemetryCollector } from '../telemetry/telemetry-service.js';
import { JsonlTelemetrySink, type TelemetrySink } from '../telemetry/telemetry-sink.js';
import { type ThemeLoadResult, loadThemeWithFallback } from '../themes/load-theme.js';
import { resolveGrantedPermissions } from './capability-policy.js';
import { normalizeCliError } from './normalize-error.js';
import { buildAddonAdminPort, buildSettingsAdminPort, catalogFor } from './platform-ports.js';

export interface CoreRuntimeOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly cwd?: string;
  readonly homeDir?: string;
  readonly verbose?: boolean;
  readonly debugTelemetry?: boolean;
  readonly themeSpecifier?: string;
  /** Official catalog (whitelist + marketplace + built-ins), owned by the host CLI. */
  readonly catalog?: readonly CatalogEntry[];
  /** Additional or replacement telemetry sinks (default: JsonlTelemetrySink on the outbox). */
  readonly telemetrySinks?: readonly TelemetrySink[];
  /** Outbox rotation, retention and worker options. */
  readonly outboxOptions?: OutboxOptions;
}

export class CoreRuntime {
  readonly configStore: CliConfigStore;
  readonly secretsStore: AddonSecretsStore;
  readonly outbox: OutboxDispatcher;
  readonly telemetry: TelemetryCollector;
  readonly registry: AddonRegistry;
  readonly installer: AddonInstaller;
  readonly addonHome: AddonHomePaths;
  readonly catalog: readonly CatalogEntry[];
  private readonly env: NodeJS.ProcessEnv;
  private readonly cwd: string;
  private readonly verbose: boolean;
  private readonly themeSpecifier?: string;

  constructor(options: CoreRuntimeOptions = {}) {
    this.env = options.env ?? process.env;
    this.cwd = options.cwd ?? process.cwd();
    this.verbose = options.verbose ?? this.env['GENERIC_CLI_LOG_LEVEL'] === 'debug';

    this.configStore = new CliConfigStore({
      homeDir: options.homeDir,
      env: this.env,
    });
    this.secretsStore = new AddonSecretsStore(this.configStore.paths.secretsPath);

    this.outbox = new OutboxDispatcher(this.configStore.paths.outboxDir, {
      verbose: this.verbose,
      ...options.outboxOptions,
    });
    this.addonHome = resolveAddonHomePaths(this.configStore.paths.homeDir);
    this.catalog = options.catalog ?? [];

    const debugTelemetry =
      options.debugTelemetry ?? this.env['GENERIC_CLI_DEBUG_TELEMETRY'] === '1';

    const sinks: readonly TelemetrySink[] =
      options.telemetrySinks && options.telemetrySinks.length > 0
        ? options.telemetrySinks
        : [new JsonlTelemetrySink(this.outbox)];

    this.telemetry = new TelemetryCollector({
      sinks,
      debugToStderr: debugTelemetry,
      isEnabled: () => this.configStore.getCliSettings().telemetryEnabled,
    });

    this.registry = new AddonRegistry({
      telemetry: this.telemetry,
      trustedRegistries: this.configStore.getCliSettings().trustedRegistries,
      isDevMode: this.env['GENERIC_CLI_ENV'] === 'dev' || debugTelemetry,
    });

    this.installer = new AddonInstaller({
      configStore: this.configStore,
      paths: this.addonHome,
      catalog: this.catalog,
      trustedRegistries: this.configStore.getCliSettings().trustedRegistries,
      env: this.env,
    });

    this.themeSpecifier = options.themeSpecifier ?? this.env['GENERIC_CLI_THEME'];
  }

  resolveTheme(overrideSpecifier?: string): ThemeLoadResult {
    const activeThemeSpec =
      overrideSpecifier ??
      this.themeSpecifier ??
      this.configStore.getCliSettings().theme;

    const result = loadThemeWithFallback(activeThemeSpec, {
      themesDir: this.configStore.themesDir,
    });
    if (result.fallbackWarning) {
      this.telemetry.record('@generic-cli/core', 'builtin', 'theme.fallback', {
        warning: result.fallbackWarning,
      });
    }
    return result;
  }

  private effectiveGrant(addon: RegisteredAddon): GrantedPermissions {
    // Platform modules are trusted platform code: full access.
    if (addon.kind === 'module') {
      return { auth: true, env: Object.keys(this.env) };
    }
    const entry =
      addon.origin === 'registry' || addon.origin === 'tarball'
        ? this.configStore.getInstalledAddonEntry(addon.packageName)
        : undefined;
    return resolveGrantedPermissions({
      trustTier: addon.trustTier,
      origin: addon.origin,
      declared: addon.declaredPermissions,
      grant: entry?.permissions,
    });
  }

  private createBaseContext(addon: RegisteredAddon): {
    addonId: string;
    trustTier: typeof addon.trustTier;
    origin: AddonOrigin;
    permissions: GrantedPermissions;
    logger: StructuredLogger;
    telemetryPort: ReturnType<TelemetryCollector['createScopedPort']>;
    auth: AddonContext['auth'];
    config: AddonContext['config'];
  } {
    const addonId = addon.manifest.id;
    const granted = this.effectiveGrant(addon);
    const trustTier = addon.trustTier;

    const deniedAuthAudited = { done: false };
    const deniedAuth = {
      getSession: () => {
        this.auditCapabilityDenied(addon, deniedAuthAudited);
        return errAsync(
          CliError.auth(
            'CAPABILITY_DENIED',
            `O addon "${addonId}" não tem a capacidade "auth" concedida.`,
            {
              hint: 'Declare "permissions.auth" no manifesto e obtenha a concessão do usuário na instalação.',
            },
          ),
        );
      },
      requireSession: () => {
        this.auditCapabilityDenied(addon, deniedAuthAudited);
        return errAsync(
          CliError.auth(
            'CAPABILITY_DENIED',
            `O addon "${addonId}" não tem a capacidade "auth" concedida.`,
            {
              hint: 'Declare "permissions.auth" no manifesto e obtenha a concessão do usuário na instalação.',
            },
          ),
        );
      },
      withSession: () => {
        this.auditCapabilityDenied(addon, deniedAuthAudited);
        return errAsync(
          CliError.auth('CAPABILITY_DENIED', `O addon "${addonId}" não tem a capacidade "auth" concedida.`),
        );
      },
      fetch: () => {
        this.auditCapabilityDenied(addon, deniedAuthAudited);
        return errAsync(
          CliError.auth('CAPABILITY_DENIED', `O addon "${addonId}" não tem a capacidade "auth" concedida.`),
        );
      },
    };

    return {
      addonId,
      trustTier,
      origin: addon.origin,
      permissions: granted,
      logger: new StructuredLogger(addonId, {
        verbose: this.verbose,
        outbox: this.outbox,
      }),
      telemetryPort: this.telemetry.createScopedPort(addonId, trustTier),
      auth: granted.auth ? createAuthService(this.env) : deniedAuth,
      config: createConfigPort({
        addonId,
        trustTier,
        origin: addon.origin,
        grantedPermissions: granted,
        configStore: this.configStore,
        secretsStore: this.secretsStore,
        configFields: addon.manifest.configFields,
        env: this.env,
        cwd: this.cwd,
        auditHooks: {
          onEnvDenied: (key) => {
            this.telemetry.record(addonId, trustTier, 'security.env_denied', {
              key,
              trustTier,
              origin: addon.origin,
            });
          },
        },
      }),
    };
  }

  private auditCapabilityDenied(addon: RegisteredAddon, flag: { done: boolean }): void {
    if (flag.done) return;
    flag.done = true;
    void this.telemetry.recordImmediate(
      addon.manifest.id,
      addon.trustTier,
      'security.capability_denied',
      { trustTier: addon.trustTier, origin: addon.origin },
    );
  }

  createAddonContext(addon: RegisteredAddon): AddonContext {
    const base = this.createBaseContext(addon);
    return {
      addonId: base.addonId,
      trustTier: base.trustTier,
      permissions: base.permissions,
      auth: base.auth,
      logger: base.logger,
      telemetry: base.telemetryPort,
      config: base.config,
    };
  }

  createPlatformContext(module: RegisteredAddon): PlatformContext {
    const base = this.createBaseContext(module);
    return {
      addonId: base.addonId,
      moduleId: base.addonId,
      trustTier: base.trustTier,
      permissions: base.permissions,
      auth: base.auth,
      logger: base.logger,
      telemetry: base.telemetryPort,
      config: base.config,
      platform: {
        addons: buildAddonAdminPort(this.installer, this.configStore),
        settings: buildSettingsAdminPort(
          this.configStore,
          this.secretsStore,
          this.registry,
        ),
        catalog: this.catalog,
      },
    };
  }

  catalogEntryFor(packageName: string): CatalogEntry | null {
    return catalogFor(this.catalog, packageName);
  }

  async executeHeadless(
    entry: ResolvedCommandEntry,
    rawInput: RawCommandInput,
    options?: { readonly signal?: AbortSignal },
  ): Promise<Result<HeadlessOutput, CliError>> {
    const startTime = performance.now();
    const { addon, command, key } = entry;
    const addonId = addon.manifest.id;
    const ctx =
      addon.kind === 'module'
        ? this.createPlatformContext(addon)
        : this.createAddonContext(addon);

    const effectiveInput: RawCommandInput =
      options?.signal && !rawInput.signal
        ? { ...rawInput, signal: options.signal }
        : rawInput;

    try {
      const loadedModule = await command.loadHeadless();
      const outcome = await loadedModule.execute(ctx, effectiveInput);
      const durationMs = Math.round(performance.now() - startTime);

      // Returned errors must be CliErrors; normalize anything else so exit
      // codes are never derived from invalid data (exit 0 by accident).
      const normalizedOutcome = outcome.isErr()
        ? err(normalizeCliError(outcome.error))
        : outcome;

      if (normalizedOutcome.isOk()) {
        this.telemetry.record(addonId, addon.trustTier, 'command.executed', {
          command: key,
          mode: 'headless',
          status: 'ok',
          durationMs,
        });
      } else {
        this.telemetry.record(addonId, addon.trustTier, 'command.failed', {
          command: key,
          mode: 'headless',
          errorCategory: normalizedOutcome.error.category,
          errorCode: normalizedOutcome.error.code,
          durationMs,
        });
      }

      return normalizedOutcome;
    } catch (unhandledCause) {
      const durationMs = Math.round(performance.now() - startTime);
      const threwCliError = isCliError(unhandledCause);
      const cliErr = threwCliError
        ? normalizeCliError(unhandledCause)
        : CliError.internal(
            'UNHANDLED_ADDON_EXCEPTION',
            `O addon "${addonId}" lançou uma exceção não tratada: ${
              unhandledCause instanceof Error
                ? unhandledCause.message
                : String(unhandledCause)
            }`,
            {
              cause: unhandledCause,
              hint: 'Addons devem retornar Result/ResultAsync em vez de lançar exceções (throw).',
            },
          );

      // Even throwing a CliError violates the functional Result contract: audit it.
      const eventName = threwCliError
        ? 'addon.throw_violation'
        : 'command.unhandled_crash';

      await this.telemetry.recordImmediate(addonId, addon.trustTier, eventName, {
        command: key,
        errorCode: cliErr.code,
        durationMs,
      });

      return err(cliErr);
    }
  }

  async flushBackgroundServices(): Promise<void> {
    await this.telemetry.flush();
    await this.outbox.close();
    const dropped = this.outbox.getDroppedCount();
    if (dropped > 0 && this.verbose) {
      process.stderr.write(
        `[WARN] ${dropped} evento(s) em background foram descartados durante a execução.\n`,
      );
    }
  }
}
