import type { CliError } from '../errors/cli-error.js';
import type { ResultAsync } from '../fp/result.js';

/**
 * Session identity without the raw credential: the token never leaves the host.
 * (Real authentication — corporate PKCE — lands later; the broker shape is final.)
 */
export interface AuthSession {
  readonly userId: string;
  readonly userName: string;
  readonly scopes: readonly string[];
}

export interface RequireSessionOptions {
  /** Scopes required for the operation; missing scopes fail with `INSUFFICIENT_SCOPES`. */
  readonly scopes?: readonly string[];
}

/**
 * Auth broker. When the `auth` capability was not granted to the addon,
 * every method resolves to `CliError.auth('CAPABILITY_DENIED')`.
 */
export interface AuthPort {
  getSession(): ResultAsync<AuthSession | null, CliError>;
  requireSession(options?: RequireSessionOptions): ResultAsync<AuthSession, CliError>;
  /**
   * Runs `fn` with the active session. The addon receives the session
   * identity — never the credential.
   */
  withSession<T>(
    fn: (session: AuthSession) => ResultAsync<T, CliError>,
    options?: RequireSessionOptions,
  ): ResultAsync<T, CliError>;
  /**
   * HTTP in the user's name: the host injects the `Authorization` header
   * (and refreshes credentials when applicable).
   */
  fetch(input: string | URL, init?: RequestInit): ResultAsync<Response, CliError>;
}
