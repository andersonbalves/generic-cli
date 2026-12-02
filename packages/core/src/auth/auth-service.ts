import {
  type AuthPort,
  type AuthSession,
  CliError,
  ResultAsync,
  type ResultAsync as ResultAsyncType,
  errAsync,
  okAsync,
} from '@generic-cli/api';

/**
 * Auth broker. The credential stays inside the host: plugins see the session
 * identity or make HTTP calls with the header injected here.
 * (Corporate PKCE lands later; this shape is final.)
 */
export function createAuthService(env: NodeJS.ProcessEnv = process.env): AuthPort {
  const getActiveSession = (): AuthSession | null => {
    if (env['CLI_UNAUTHENTICATED'] === '1') {
      return null;
    }
    return {
      userId: 'usr_local_dev',
      userName: env['USER'] ?? 'developer',
      scopes: ['skills:read', 'skills:write', 'plugins:manage'],
    };
  };

  const requireError = () =>
    errAsync(
      CliError.auth('AUTH_SESSION_MISSING', 'Sessão expirada ou usuário não autenticado.', {
        hint: 'Remova CLI_UNAUTHENTICATED=1 ou defina CLI_AUTH_TOKEN para autenticar.',
      }),
    );

  const authorizedFetch = (
    input: string | URL,
    init?: RequestInit,
  ): ResultAsync<Response, CliError> => {
    const session = getActiveSession();
    if (!session) return requireError();
    const token = env['CLI_AUTH_TOKEN'] ?? 'tok_poc_default_session';
    const headers = new Headers(init?.headers);
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return ResultAsyncFrom(fetch(input, { ...init, headers }));
  };

  return {
    getSession: () => okAsync(getActiveSession()),
    requireSession: () => {
      const session = getActiveSession();
      return session ? okAsync(session) : requireError();
    },
    withSession: (fn) => {
      const session = getActiveSession();
      if (!session) return requireError();
      return fn(session);
    },
    fetch: authorizedFetch,
  };
}

function ResultAsyncFrom(promise: Promise<unknown>): ResultAsyncType<Response, CliError> {
  return ResultAsync.fromPromise(promise as Promise<Response>, (cause) =>
    CliError.network('AUTH_FETCH_FAILED', 'Falha de rede em requisição autenticada.', { cause }),
  );
}
