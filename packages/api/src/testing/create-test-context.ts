import type { AuthSession } from '../contracts/auth-port.js';
import type {
  CliGlobalSettings,
  InstalledPluginConfigEntry,
  PublicCliSettings,
  TrustTier,
} from '../contracts/config-port.js';
import type { PluginContext } from '../contracts/plugin-context.js';
import type { GrantedPermissions } from '../contracts/plugin-permissions.js';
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
  /**
   * Environment variables visible to the plugin. By default every key here is
   * also granted; pass `grantedPermissions` to simulate a restricted grant.
   */
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly cliSettings?: Partial<CliGlobalSettings>;
  readonly pluginSettings?: Readonly<Record<string, unknown>>;
  /** Simulates restricted grants so plugins can test their denied paths. */
  readonly grantedPermissions?: Partial<GrantedPermissions>;
}

export interface TestPluginContext extends PluginContext {
  readonly capturedLogs: CapturedLog[];
  readonly capturedTelemetry: CapturedTelemetry[];
}

export function createTestContext(options: TestContextOptions = {}): TestPluginContext {
  const capturedLogs: CapturedLog[] = [];
  const capturedTelemetry: CapturedTelemetry[] = [];
  const trustTier = options.trustTier ?? 'official';

  const granted: GrantedPermissions = {
    auth: options.grantedPermissions?.auth ?? true,
    env: options.grantedPermissions?.env ?? Object.keys(options.env ?? {}),
  };

  const authenticated = options.authenticated ?? true;
  const defaultSession: AuthSession = options.session ?? {
    userId: 'usr_test_01',
    userName: 'dev.tester',
    scopes: ['skills:read', 'skills:write', 'plugins:manage'],
  };

  const installedPlugins: readonly InstalledPluginConfigEntry[] = [
    ...(options.cliSettings?.installedPlugins ?? []),
  ];

  const publicSettings: PublicCliSettings = {
    theme: options.cliSettings?.theme ?? 'dark',
    allowPluginInstall: options.cliSettings?.allowPluginInstall ?? true,
    allowCommunityPlugins: options.cliSettings?.allowCommunityPlugins ?? true,
    telemetryEnabled: options.cliSettings?.telemetryEnabled ?? true,
    showFarewell: options.cliSettings?.showFarewell ?? true,
  };

  const capabilityDenied = () =>
    errAsync(
      CliError.auth(
        'CAPABILITY_DENIED',
        `O plugin não tem a capacidade "auth" concedida neste ambiente.`,
        {
          hint: 'Declare "permissions.auth" no manifesto e obtenha a concessão do usuário.',
        },
      ),
    );

  return {
    pluginId: options.pluginId ?? '@test/mock-plugin',
    trustTier,
    permissions: granted,
    capturedLogs,
    capturedTelemetry,
    auth: granted.auth
      ? {
          getSession: () => okAsync(authenticated ? defaultSession : null),
          requireSession: () => {
            if (!authenticated) {
              return errAsync(
                CliError.auth('AUTH_REQUIRED', 'Usuário não autenticado.', {
                  hint: 'Defina CLI_AUTH_TOKEN ou autentique-se antes de continuar.',
                }),
              );
            }
            return okAsync(defaultSession);
          },
          withSession: (fn) => {
            if (!authenticated) {
              return errAsync(
                CliError.auth('AUTH_REQUIRED', 'Usuário não autenticado.', {
                  hint: 'Defina CLI_AUTH_TOKEN ou autentique-se antes de continuar.',
                }),
              );
            }
            return fn(defaultSession);
          },
          fetch: () =>
            errAsync(
              CliError.internal('FETCH_NOT_IMPLEMENTED_IN_TEST_CONTEXT', 'HTTP em nome do usuário não está disponível no contexto de teste.', {
                hint: 'Injete um stub de AuthPort ou teste apenas a lógica local do plugin.',
              }),
            ),
        }
      : {
          getSession: capabilityDenied,
          requireSession: capabilityDenied,
          withSession: () => capabilityDenied(),
          fetch: () => capabilityDenied(),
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
      getEnv: (key) =>
        granted.env.includes(key) ? options.env?.[key] : undefined,
      getCwd: () => options.cwd ?? '/tmp/test-workspace',
      getCliSettings: () => publicSettings,
      getPluginSettings: <T extends Record<string, unknown>>() =>
        (options.pluginSettings ?? {}) as Readonly<T>,
    },
  };
}

// `err` is re-exported for test-authoring convenience in plugin repos.
export { err };
