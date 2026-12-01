import type { AuthSession } from '../contracts/auth-port.js';
import type {
  CliGlobalSettings,
  InstalledPluginConfigEntry,
  TrustTier,
} from '../contracts/config-port.js';
import type { PluginContext } from '../contracts/plugin-context.js';
import type { TelemetryAttributes } from '../contracts/telemetry-port.js';
import { CliError } from '../errors/cli-error.js';
import { err, errAsync, ok, okAsync } from '../fp/result.js';

export interface CapturedLog {
  readonly level: 'debug' | 'info' | 'warn' | 'error' | 'critical';
  readonly delivery: 'queued' | 'immediate';
  readonly message: string;
  readonly meta?: Readonly<Record<string, unknown>>;
}

export interface CapturedTelemetry {
  readonly eventName: string;
  readonly delivery: 'queued' | 'immediate';
  readonly attributes?: TelemetryAttributes;
}

export interface TestContextOptions {
  readonly pluginId?: string;
  readonly trustTier?: TrustTier;
  readonly authenticated?: boolean;
  readonly session?: AuthSession;
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly cliSettings?: Partial<CliGlobalSettings>;
  readonly pluginSettings?: Readonly<Record<string, unknown>>;
}

export interface TestPluginContext extends PluginContext {
  readonly capturedLogs: CapturedLog[];
  readonly capturedTelemetry: CapturedTelemetry[];
}

export function createTestContext(options: TestContextOptions = {}): TestPluginContext {
  const capturedLogs: CapturedLog[] = [];
  const capturedTelemetry: CapturedTelemetry[] = [];
  const trustTier = options.trustTier ?? 'official';

  const authenticated = options.authenticated ?? true;
  const defaultSession: AuthSession = options.session ?? {
    userId: 'usr_test_01',
    userName: 'dev.tester',
    token: 'tok_mock_test_123',
    scopes: ['skills:read', 'skills:write', 'plugins:manage'],
  };

  let installedPlugins: InstalledPluginConfigEntry[] = [
    ...(options.cliSettings?.installedPlugins ?? []),
  ];

  const getCliSettings = (): CliGlobalSettings => ({
    theme: options.cliSettings?.theme ?? 'dark',
    allowPluginInstall: options.cliSettings?.allowPluginInstall ?? true,
    allowCommunityPlugins: options.cliSettings?.allowCommunityPlugins ?? true,
    telemetryEnabled: options.cliSettings?.telemetryEnabled ?? true,
    showFarewell: options.cliSettings?.showFarewell ?? true,
    installedPlugins,
  });

  return {
    pluginId: options.pluginId ?? '@test/mock-plugin',
    trustTier,
    capturedLogs,
    capturedTelemetry,
    auth: {
      getSession: () => okAsync(authenticated ? defaultSession : null),
      requireSession: () =>
        authenticated
          ? okAsync(defaultSession)
          : errAsync(
              CliError.auth('AUTH_REQUIRED', 'Usuário não autenticado.', {
                hint: 'Defina CLI_AUTH_TOKEN ou autentique-se antes de continuar.',
              }),
            ),
    },
    logger: {
      debug: (message, meta) =>
        capturedLogs.push({ level: 'debug', delivery: 'queued', message, meta }),
      info: (message, meta) =>
        capturedLogs.push({ level: 'info', delivery: 'queued', message, meta }),
      warn: (message, meta) =>
        capturedLogs.push({ level: 'warn', delivery: 'queued', message, meta }),
      error: (message, meta) =>
        capturedLogs.push({ level: 'error', delivery: 'queued', message, meta }),
      critical: (message, meta) => {
        capturedLogs.push({ level: 'critical', delivery: 'immediate', message, meta });
        return okAsync(undefined);
      },
    },
    telemetry: {
      track: (eventName, attributes) =>
        capturedTelemetry.push({ eventName, delivery: 'queued', attributes }),
      trackImmediate: (eventName, attributes) => {
        capturedTelemetry.push({ eventName, delivery: 'immediate', attributes });
        return okAsync(undefined);
      },
    },
    config: {
      getEnv: (key) => options.env?.[key],
      getCwd: () => options.cwd ?? '/tmp/test-workspace',
      getCliSettings,
      recordPluginInstallation: (entry) => {
        if (trustTier !== 'official') {
          return err(
            CliError.auth(
              'INSUFFICIENT_TRUST_TIER',
              'Apenas plugins oficiais podem alterar a lista de plugins instalados.',
            ),
          );
        }
        const record: InstalledPluginConfigEntry = {
          packageName: entry.packageName,
          trustTier: entry.trustTier,
          enabled: true,
          installedAt: new Date().toISOString(),
        };
        installedPlugins = [
          ...installedPlugins.filter((p) => p.packageName !== entry.packageName),
          record,
        ];
        return ok(record);
      },
      getPluginSettings: <T extends Record<string, unknown>>() =>
        (options.pluginSettings ?? {}) as Readonly<T>,
    },
  };
}
