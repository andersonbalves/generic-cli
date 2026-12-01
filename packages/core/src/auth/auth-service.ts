import {
  type AuthPort,
  type AuthSession,
  CliError,
  errAsync,
  okAsync,
} from '@generic-cli/api';

export function createAuthService(env: NodeJS.ProcessEnv = process.env): AuthPort {
  const getActiveSession = (): AuthSession | null => {
    if (env['CLI_UNAUTHENTICATED'] === '1') {
      return null;
    }
    return {
      userId: 'usr_local_dev',
      userName: env['USER'] ?? 'developer',
      token: env['CLI_AUTH_TOKEN'] ?? 'tok_poc_default_session',
      scopes: ['skills:read', 'skills:write', 'plugins:manage'],
    };
  };

  return {
    getSession: () => okAsync(getActiveSession()),
    requireSession: () => {
      const session = getActiveSession();
      if (!session) {
        return errAsync(
          CliError.auth(
            'AUTH_SESSION_MISSING',
            'Sessão expirada ou usuário não autenticado.',
            {
              hint: 'Remova CLI_UNAUTHENTICATED=1 ou defina CLI_AUTH_TOKEN para autenticar.',
            },
          ),
        );
      }
      return okAsync(session);
    },
  };
}
