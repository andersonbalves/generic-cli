import {
  CliError,
  type GrantedPermissions,
  type HeadlessOutput,
  type PluginContext,
  type PluginOrigin,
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
import { resolvePluginHomePaths, type PluginHomePaths } from '../plugins/plugin-home.js';
import {
  PluginRegistry,
  type RegisteredPlugin,
  type ResolvedCommandEntry,
} from '../plugins/plugin-registry.js';
import { PluginInstaller } from '../plugins/plugin-installer.js';
import { TelemetryCollector } from '../telemetry/telemetry-service.js';
import { type ThemeLoadResult, loadThemeWithFallback } from '../themes/load-theme.js';
import { resolveGrantedPermissions } from './capability-policy.js';
import { normalizeCliError } from './normalize-error.js';
import { buildPluginAdminPort, buildSettingsAdminPort, catalogFor } from './platform-ports.js';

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
  readonly registry: PluginRegistry;
  readonly installer: PluginInstaller;
  readonly pluginHome: PluginHomePaths;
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
    this.pluginHome = resolvePluginHomePaths(this.configStore.paths.homeDir);
    this.catalog = options.catalog ?? [];

    const debugTelemetry =
      options.debugTelemetry ?? this.env['CLI_DEBUG_TELEMETRY'] === '1';

    this.telemetry = new TelemetryCollector({
      outbox: this.outbox,
      debugToStderr: debugTelemetry,
      isEnabled: () => this.configStore.getCliSettings().telemetryEnabled,
    });

    this.registry = new PluginRegistry({
      telemetry: this.telemetry,
      trustedRegistries: this.configStore.getCliSettings().trustedRegistries,
      isDevMode: this.env['CLI_ENV'] === 'dev' || debugTelemetry,
    });

    this.installer = new PluginInstaller({
      configStore: this.configStore,
      paths: this.pluginHome,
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

  private effectiveGrant(plugin: RegisteredPlugin): GrantedPermissions {
    // Platform modules are trusted platform code: full access.
    if (plugin.kind === 'module') {
      return { auth: true, env: Object.keys(this.env) };
    }
    const entry =
      plugin.origin === 'registry' || plugin.origin === 'tarball'
        ? this.configStore.getInstalledPluginEntry(plugin.packageName)
        : undefined;
    return resolveGrantedPermissions({
      trustTier: plugin.trustTier,
      origin: plugin.origin,
      declared: plugin.declaredPermissions,
      grant: entry?.permissions,
    });
  }

  private createBaseContext(plugin: RegisteredPlugin): {
    pluginId: string;
    trustTier: typeof plugin.trustTier;
    origin: PluginOrigin;
    permissions: GrantedPermissions;
    logger: StructuredLogger;
    telemetryPort: ReturnType<TelemetryCollector['createScopedPort']>;
    auth: PluginContext['auth'];
    config: PluginContext['config'];
  } {
    const pluginId = plugin.manifest.id;
    const granted = this.effectiveGrant(plugin);
    const trustTier = plugin.trustTier;

    const deniedAuthAudited = { done: false };
    const deniedAuth = {
      getSession: () => {
        this.auditCapabilityDenied(plugin, deniedAuthAudited);
        return errAsync(
          CliError.auth(
            'CAPABILITY_DENIED',
            `O plugin "${pluginId}" não tem a capacidade "auth" concedida.`,
            {
              hint: 'Declare "permissions.auth" no manifesto e obtenha a concessão do usuário na instalação.',
            },
          ),
        );
      },
      requireSession: () => {
        this.auditCapabilityDenied(plugin, deniedAuthAudited);
        return errAsync(
          CliError.auth(
            'CAPABILITY_DENIED',
            `O plugin "${pluginId}" não tem a capacidade "auth" concedida.`,
            {
              hint: 'Declare "permissions.auth" no manifesto e obtenha a concessão do usuário na instalação.',
            },
          ),
        );
      },
      withSession: () => {
        this.auditCapabilityDenied(plugin, deniedAuthAudited);
        return errAsync(
          CliError.auth('CAPABILITY_DENIED', `O plugin "${pluginId}" não tem a capacidade "auth" concedida.`),
        );
      },
      fetch: () => {
        this.auditCapabilityDenied(plugin, deniedAuthAudited);
        return errAsync(
          CliError.auth('CAPABILITY_DENIED', `O plugin "${pluginId}" não tem a capacidade "auth" concedida.`),
        );
      },
    };

    return {
      pluginId,
      trustTier,
      origin: plugin.origin,
      permissions: granted,
      logger: new StructuredLogger(pluginId, {
        verbose: this.verbose,
        outbox: this.outbox,
      }),
      telemetryPort: this.telemetry.createScopedPort(pluginId, trustTier),
      auth: granted.auth ? createAuthService(this.env) : deniedAuth,
      config: createConfigPort({
        pluginId,
        trustTier,
        origin: plugin.origin,
        grantedPermissions: granted,
        configStore: this.configStore,
        env: this.env,
        cwd: this.cwd,
        auditHooks: {
          onEnvDenied: (key) => {
            this.telemetry.record(pluginId, trustTier, 'security.env_denied', {
              key,
              trustTier,
              origin: plugin.origin,
            });
          },
        },
      }),
    };
  }

  private auditCapabilityDenied(plugin: RegisteredPlugin, flag: { done: boolean }): void {
    if (flag.done) return;
    flag.done = true;
    void this.telemetry.recordImmediate(
      plugin.manifest.id,
      plugin.trustTier,
      'security.capability_denied',
      { trustTier: plugin.trustTier, origin: plugin.origin },
    );
  }

  createPluginContext(plugin: RegisteredPlugin): PluginContext {
    const base = this.createBaseContext(plugin);
    return {
      pluginId: base.pluginId,
      trustTier: base.trustTier,
      permissions: base.permissions,
      auth: base.auth,
      logger: base.logger,
      telemetry: base.telemetryPort,
      config: base.config,
    };
  }

  createPlatformContext(module: RegisteredPlugin): PlatformContext {
    const base = this.createBaseContext(module);
    return {
      pluginId: base.pluginId,
      moduleId: base.pluginId,
      trustTier: base.trustTier,
      permissions: base.permissions,
      auth: base.auth,
      logger: base.logger,
      telemetry: base.telemetryPort,
      config: base.config,
      platform: {
        plugins: buildPluginAdminPort(this.installer, this.configStore),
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
    const { plugin, command, key } = entry;
    const pluginId = plugin.manifest.id;
    const ctx =
      plugin.kind === 'module'
        ? this.createPlatformContext(plugin)
        : this.createPluginContext(plugin);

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
        this.telemetry.record(pluginId, plugin.trustTier, 'command.executed', {
          command: key,
          mode: 'headless',
          status: 'ok',
          durationMs,
        });
      } else {
        this.telemetry.record(pluginId, plugin.trustTier, 'command.failed', {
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
            'UNHANDLED_PLUGIN_EXCEPTION',
            `O plugin "${pluginId}" lançou uma exceção não tratada: ${
              unhandledCause instanceof Error
                ? unhandledCause.message
                : String(unhandledCause)
            }`,
            {
              cause: unhandledCause,
              hint: 'Plugins devem retornar Result/ResultAsync em vez de lançar exceções (throw).',
            },
          );

      await this.telemetry.recordImmediate(
        pluginId,
        plugin.trustTier,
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
