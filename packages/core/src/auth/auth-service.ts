import {
  type AuthPort,
  type AuthSession,
  CliError,
  type RequireSessionOptions,
  ResultAsync,
  type ResultAsync as ResultAsyncType,
  errAsync,
  okAsync,
} from '@generic-cli/api';

const DEFAULT_DEV_SCOPES = ['skills:read', 'skills:write', 'addons:manage'] as const;

function findMissingScopes(
  session: AuthSession,
  required?: readonly string[],
): readonly string[] {
  if (!required || required.length === 0) return [];
  return required.filter((scope) => !session.scopes.includes(scope));
}

function insufficientScopesError(missing: readonly string[]): CliError {
  return CliError.auth(
    'INSUFFICIENT_SCOPES',
    `Sessão autenticada não possui os escopos necessários: ${missing.join(', ')}.`,
    {
      hint: 'Solicite os escopos necessários ou reautentique com uma sessão autorizada.',
    },
  );
}

/**
 * Auth broker. The credential stays inside the host: addons see the session
 * identity or make HTTP calls with the header injected here.
 * (Corporate PKCE lands later; this shape is final.)
 */
export function createAuthService(env: NodeJS.ProcessEnv = process.env): AuthPort {
  const getActiveSession = (): AuthSession | null => {
    if (env['GENERIC_CLI_UNAUTHENTICATED'] === '1') {
      return null;
    }
    const rawScopes = env['GENERIC_CLI_AUTH_SCOPES'];
    const scopes =
      rawScopes !== undefined
        ? rawScopes
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [...DEFAULT_DEV_SCOPES];

    return {
      userId: 'usr_local_dev',
      userName: env['USER'] ?? 'developer',
      scopes,
    };
  };

  const requireError = () =>
    errAsync(
      CliError.auth('AUTH_SESSION_MISSING', 'Sessão expirada ou usuário não autenticado.', {
        hint: 'Remova GENERIC_CLI_UNAUTHENTICATED=1 ou defina GENERIC_CLI_AUTH_TOKEN para autenticar.',
      }),
    );

  const validateSession = (
    options?: RequireSessionOptions,
  ): ResultAsync<AuthSession, CliError> => {
    const session = getActiveSession();
    if (!session) return requireError();
    const missing = findMissingScopes(session, options?.scopes);
    if (missing.length > 0) {
      return errAsync(insufficientScopesError(missing));
    }
    return okAsync(session);
  };

  const authorizedFetch = (
    input: string | URL,
    init?: RequestInit,
  ): ResultAsync<Response, CliError> => {
    const session = getActiveSession();
    if (!session) return requireError();
    const token = env['GENERIC_CLI_AUTH_TOKEN'] ?? 'tok_poc_default_session';
    const headers = new Headers(init?.headers);
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return ResultAsyncFrom(fetch(input, { ...init, headers }));
  };

  return {
    getSession: () => okAsync(getActiveSession()),
    requireSession: (options) => validateSession(options),
    withSession: (fn, options) => validateSession(options).andThen((session) => fn(session)),
    fetch: authorizedFetch,
  };
}

function ResultAsyncFrom(promise: Promise<unknown>): ResultAsyncType<Response, CliError> {
  return ResultAsync.fromPromise(promise as Promise<Response>, (cause) =>
    CliError.network('AUTH_FETCH_FAILED', 'Falha de rede em requisição autenticada.', { cause }),
  );
}
