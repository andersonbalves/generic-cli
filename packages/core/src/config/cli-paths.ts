import { homedir } from 'node:os';
import { join } from 'node:path';

export interface CliPaths {
  readonly homeDir: string;
  readonly configPath: string;
  readonly themesDir: string;
  readonly outboxDir: string;
  /** npm-managed plugin home (`~/.generic-cli/plugins/`), owned by the CLI. */
  readonly pluginsDir: string;
}

export function resolveCliPaths(options?: {
  readonly homeDir?: string;
  readonly env?: NodeJS.ProcessEnv;
}): CliPaths {
  const env = options?.env ?? process.env;
  const customHome = options?.homeDir ?? env['GENERIC_CLI_HOME'];
  const homeDir =
    customHome && customHome.trim().length > 0
      ? customHome.trim()
      : join(homedir(), '.generic-cli');

  return {
    homeDir,
    configPath: join(homeDir, 'config.yaml'),
    themesDir: join(homeDir, 'themes'),
    outboxDir: join(homeDir, 'outbox'),
    pluginsDir: join(homeDir, 'plugins'),
  };
}
