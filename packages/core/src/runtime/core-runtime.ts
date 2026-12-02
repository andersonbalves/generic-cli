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
import { CliConfigStore } from '../config/cli-config-store.js';
import { createConfigPort } from '../config/create-config-port.js';
import { StructuredLogger } from '../logging/structured-logger.js';
import { OutboxDispatcher } from '../outbox/outbox-dispatcher.js';
import { resolveAddonHomePaths, type AddonHomePaths } from '../addons/addon-home.js';
import {
  AddonRegistry,
  type RegisteredAddon,
  type ResolvedCommandEntry,
} from '../addons/addon-registry.js';
import { AddonInstaller } from '../addons/addon-installer.js';
import { TelemetryCollector } from '../telemetry/telemetry-service.js';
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
}

export class CoreRuntime {
  readonly configStore: CliConfigStore;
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
    this.verbose = options.verbose ?? this.env['CLI_LOG_LEVEL'] === 'debug';

    this.configStore = new CliConfigStore({
      homeDir: options.homeDir,
      env: this.env,
    });

    this.outbox = new OutboxDispatcher(this.configStore.paths.outboxDir);
    this.addonHome = resolveAddonHomePaths(this.configStore.paths.homeDir);
    this.catalog = options.catalog ?? [];

    const debugTelemetry =
      options.debugTelemetry ?? this.env['CLI_DEBUG_TELEMETRY'] === '1';

    this.telemetry = new TelemetryCollector({
      outbox: this.outbox,
      debugToStderr: debugTelemetry,
      isEnabled: () => this.configStore.getCliSettings().telemetryEnabled,
    });

    this.registry = new AddonRegistry({
      telemetry: this.telemetry,
      trustedRegistries: this.configStore.getCliSettings().trustedRegistries,
      isDevMode: this.env['CLI_ENV'] === 'dev' || debugTelemetry,
    });

    this.installer = new AddonInstaller({
      configStore: this.configStore,
      paths: this.addonHome,
      catalog: this.catalog,
      trustedRegistries: this.configStore.getCliSettings().trustedRegistries,
      env: this.env,
    });

    this.themeSpecifier = options.themeSpecifier ?? this.env['CLI_THEME'];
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
        settings: buildSettingsAdminPort(this.configStore),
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
  ): Promise<Result<HeadlessOutput, CliError>> {
    const startTime = performance.now();
    const { addon, command, key } = entry;
    const addonId = addon.manifest.id;
    const ctx =
      addon.kind === 'module'
        ? this.createPlatformContext(addon)
        : this.createAddonContext(addon);

    try {
      const loadedModule = await command.loadHeadless();
      const outcome = await loadedModule.execute(ctx, rawInput);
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
      const cliErr = isCliError(unhandledCause)
        ? unhandledCause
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

      await this.telemetry.recordImmediate(
        addonId,
        addon.trustTier,
        'command.unhandled_crash',
        {
          command: key,
          errorCode: cliErr.code,
          durationMs,
        },
      );

      return err(cliErr);
    }
  }

  async flushBackgroundServices(): Promise<void> {
    await this.outbox.flushBackgroundQueue();
  }
}
