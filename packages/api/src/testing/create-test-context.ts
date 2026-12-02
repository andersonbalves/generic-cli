import type { AuthSession } from '../contracts/auth-port.js';
import type {
  CliGlobalSettings,
  InstalledAddonConfigEntry,
  PublicCliSettings,
  TrustTier,
} from '../contracts/config-port.js';
import type { AddonContext } from '../contracts/addon-context.js';
import type { GrantedPermissions } from '../contracts/addon-permissions.js';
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
  readonly addonId?: string;
  readonly trustTier?: TrustTier;
  readonly authenticated?: boolean;
  readonly session?: AuthSession;
  /**
   * Environment variables visible to the addon. By default every key here is
   * also granted; pass `grantedPermissions` to simulate a restricted grant.
   */
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly cliSettings?: Partial<CliGlobalSettings>;
  readonly addonSettings?: Readonly<Record<string, unknown>>;
  /** Simulates restricted grants so addons can test their denied paths. */
  readonly grantedPermissions?: Partial<GrantedPermissions>;
}

export interface TestAddonContext extends AddonContext {
  readonly capturedLogs: CapturedLog[];
  readonly capturedTelemetry: CapturedTelemetry[];
}

export function createTestContext(options: TestContextOptions = {}): TestAddonContext {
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
    scopes: ['skills:read', 'skills:write', 'addons:manage'],
  };

  const installedAddons: readonly InstalledAddonConfigEntry[] = [
    ...(options.cliSettings?.installedAddons ?? []),
  ];

  const publicSettings: PublicCliSettings = {
    theme: options.cliSettings?.theme ?? 'dark',
    allowAddonInstall: options.cliSettings?.allowAddonInstall ?? true,
    allowCommunityAddons: options.cliSettings?.allowCommunityAddons ?? true,
    telemetryEnabled: options.cliSettings?.telemetryEnabled ?? true,
    showFarewell: options.cliSettings?.showFarewell ?? true,
  };

  const capabilityDenied = () =>
    errAsync(
      CliError.auth(
        'CAPABILITY_DENIED',
        `O addon não tem a capacidade "auth" concedida neste ambiente.`,
        {
          hint: 'Declare "permissions.auth" no manifesto e obtenha a concessão do usuário.',
        },
      ),
    );

  return {
    addonId: options.addonId ?? '@test/mock-addon',
    trustTier,
    permissions: granted,
    capturedLogs,
    capturedTelemetry,
    auth: granted.auth
      ? {
          getSession: () => okAsync(authenticated ? defaultSession : null),
          requireSession: (reqOptions) => {
            if (!authenticated) {
              return errAsync(
                CliError.auth('AUTH_REQUIRED', 'Usuário não autenticado.', {
                  hint: 'Defina CLI_AUTH_TOKEN ou autentique-se antes de continuar.',
                }),
              );
            }
            const missing = (reqOptions?.scopes ?? []).filter(
              (scope) => !defaultSession.scopes.includes(scope),
            );
            if (missing.length > 0) {
              return errAsync(
                CliError.auth(
                  'INSUFFICIENT_SCOPES',
                  `Sessão sem escopos obrigatórios: ${missing.join(', ')}.`,
                ),
              );
            }
            return okAsync(defaultSession);
          },
          withSession: (fn, reqOptions) => {
            if (!authenticated) {
              return errAsync(
                CliError.auth('AUTH_REQUIRED', 'Usuário não autenticado.', {
                  hint: 'Defina CLI_AUTH_TOKEN ou autentique-se antes de continuar.',
                }),
              );
            }
            const missing = (reqOptions?.scopes ?? []).filter(
              (scope) => !defaultSession.scopes.includes(scope),
            );
            if (missing.length > 0) {
              return errAsync(
                CliError.auth(
                  'INSUFFICIENT_SCOPES',
                  `Sessão sem escopos obrigatórios: ${missing.join(', ')}.`,
                ),
              );
            }
            return fn(defaultSession);
          },
          fetch: () =>
            errAsync(
              CliError.internal('FETCH_NOT_IMPLEMENTED_IN_TEST_CONTEXT', 'HTTP em nome do usuário não está disponível no contexto de teste.', {
                hint: 'Injete um stub de AuthPort ou teste apenas a lógica local do addon.',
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
      getAddonSettings: <T extends Record<string, unknown>>() =>
        (options.addonSettings ?? {}) as Readonly<T>,
    },
  };
}

// `err` is re-exported for test-authoring convenience in addon repos.
export { err };
