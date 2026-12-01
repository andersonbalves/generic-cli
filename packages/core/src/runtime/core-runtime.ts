import {
  CliError,
  type HeadlessOutput,
  type PluginContext,
  type RawCommandInput,
  type Result,
  err,
  isCliError,
} from '@generic-cli/api';
import { createAuthService } from '../auth/auth-service.js';
import { CliConfigStore } from '../config/cli-config-store.js';
import { createConfigPort } from '../config/create-config-port.js';
import { StructuredLogger } from '../logging/structured-logger.js';
import { OutboxDispatcher } from '../outbox/outbox-dispatcher.js';
import {
  PluginRegistry,
  type RegisteredPlugin,
  type ResolvedCommandEntry,
} from '../plugins/plugin-registry.js';
import { TelemetryCollector } from '../telemetry/telemetry-service.js';
import { type ThemeLoadResult, loadThemeWithFallback } from '../themes/load-theme.js';

export interface CoreRuntimeOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly cwd?: string;
  readonly homeDir?: string;
  readonly verbose?: boolean;
  readonly debugTelemetry?: boolean;
  readonly themeSpecifier?: string;
}

export class CoreRuntime {
  readonly configStore: CliConfigStore;
  readonly outbox: OutboxDispatcher;
  readonly telemetry: TelemetryCollector;
  readonly registry: PluginRegistry;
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

    const debugTelemetry =
      options.debugTelemetry ?? this.env['CLI_DEBUG_TELEMETRY'] === '1';

    this.telemetry = new TelemetryCollector({
      outbox: this.outbox,
      debugToStderr: debugTelemetry,
      isEnabled: () => this.configStore.getCliSettings().telemetryEnabled,
    });

    this.registry = new PluginRegistry({
      telemetry: this.telemetry,
      isDevMode: this.env['CLI_ENV'] === 'dev' || debugTelemetry,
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
      this.telemetry.record('@generic-cli/core', 'official', 'theme.fallback', {
        warning: result.fallbackWarning,
      });
    }
    return result;
  }

  createPluginContext(plugin: RegisteredPlugin): PluginContext {
    const pluginId = plugin.manifest.id;
    return {
      pluginId,
      trustTier: plugin.trustTier,
      auth: createAuthService(this.env),
      logger: new StructuredLogger(pluginId, {
        verbose: this.verbose,
        outbox: this.outbox,
      }),
      telemetry: this.telemetry.createScopedPort(pluginId, plugin.trustTier),
      config: createConfigPort({
        pluginId,
        trustTier: plugin.trustTier,
        configStore: this.configStore,
        env: this.env,
        cwd: this.cwd,
      }),
    };
  }

  async executeHeadless(
    entry: ResolvedCommandEntry,
    rawInput: RawCommandInput,
  ): Promise<Result<HeadlessOutput, CliError>> {
    const startTime = performance.now();
    const { plugin, command, key } = entry;
    const pluginId = plugin.manifest.id;
    const ctx = this.createPluginContext(plugin);

    try {
      const loadedModule = await command.loadHeadless();
      const outcome = await loadedModule.execute(ctx, rawInput);
      const durationMs = Math.round(performance.now() - startTime);

      if (outcome.isOk()) {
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
          errorCategory: outcome.error.category,
          errorCode: outcome.error.code,
          durationMs,
        });
      }

      return outcome;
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
