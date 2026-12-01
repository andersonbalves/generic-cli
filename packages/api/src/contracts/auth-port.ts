import type { CliError } from '../errors/cli-error.js';
import type { ResultAsync } from '../fp/result.js';

export interface AuthSession {
  readonly userId: string;
  readonly userName: string;
  readonly token: string;
  readonly scopes: readonly string[];
}

export interface AuthPort {
  getSession(): ResultAsync<AuthSession | null, CliError>;
  requireSession(): ResultAsync<AuthSession, CliError>;
}
