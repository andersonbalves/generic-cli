import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CliError, type Result, err, ok } from '@generic-cli/api';

export interface PluginHomePaths {
  readonly pluginsDir: string;
  readonly packageJsonPath: string;
  readonly lockfilePath: string;
}

export function resolvePluginHomePaths(homeDir: string): PluginHomePaths {
  const pluginsDir = join(homeDir, 'plugins');
  return {
    pluginsDir,
    packageJsonPath: join(pluginsDir, 'package.json'),
    lockfilePath: join(pluginsDir, 'package-lock.json'),
  };
}

export interface LockfileEntry {
  readonly version?: string;
  readonly resolved?: string;
  readonly integrity?: string;
}

interface PluginHomePackageJson {
  readonly name?: string;
  readonly version?: string;
  readonly private?: boolean;
  readonly dependencies?: Record<string, string>;
}

interface InstalledPackageJson {
  readonly name?: string;
  readonly version?: string;
}

/**
 * The plugin home (`~/.generic-cli/plugins/`) is an npm project owned by the
 * CLI: its `package.json` lists installed plugins (pinned) and its
 * `package-lock.json` keeps `resolved` + `integrity` per package.
 */
export function ensurePluginHome(paths: PluginHomePaths): Result<{ pluginsDir: string }, CliError> {
  try {
    mkdirSync(paths.pluginsDir, { recursive: true });
    if (!existsSync(paths.packageJsonPath)) {
      const manifest = {
        name: 'generic-cli-plugins',
        version: '1.0.0',
        private: true,
        description: 'Plugin home managed by Generic CLI. Do not edit manually.',
      };
      writeFileSync(paths.packageJsonPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    }
    return ok({ pluginsDir: paths.pluginsDir });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return err(
      CliError.internal(
        'PLUGIN_HOME_INIT_FAILED',
        `Falha ao preparar o plugin home em "${paths.pluginsDir}": ${message}`,
        { cause },
      ),
    );
  }
}

export function readPluginHomeDependencies(
  paths: PluginHomePaths,
): Result<ReadonlyArray<{ readonly name: string; readonly versionSpec: string }>, CliError> {
  if (!existsSync(paths.packageJsonPath)) return ok([]);
  try {
    const parsed = JSON.parse(readFileSync(paths.packageJsonPath, 'utf8')) as PluginHomePackageJson;
    const dependencies = parsed.dependencies ?? {};
    return ok(
      Object.entries(dependencies).map(([name, versionSpec]) => ({ name, versionSpec })),
    );
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return err(
      CliError.internal(
        'PLUGIN_HOME_PACKAGE_JSON_UNREADABLE',
        `Falha ao ler "${paths.packageJsonPath}": ${message}`,
        { cause },
      ),
    );
  }
}

/** Lockfile (npm v9+, `lockfileVersion: 3`) entry for a package. */
export function readLockfileEntry(
  paths: PluginHomePaths,
  packageName: string,
): Result<LockfileEntry | undefined, CliError> {
  if (!existsSync(paths.lockfilePath)) return ok(undefined);
  try {
    const lock = JSON.parse(readFileSync(paths.lockfilePath, 'utf8')) as {
      packages?: Record<string, LockfileEntry>;
    };
    return ok(lock.packages?.[`node_modules/${packageName}`]);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return err(
      CliError.internal(
        'PLUGIN_HOME_LOCKFILE_UNREADABLE',
        `Falha ao ler "${paths.lockfilePath}": ${message}`,
        { cause },
      ),
    );
  }
}

/** Reads `name` and `version` from the installed package directory on disk. */
export function readInstalledPackageInfo(
  paths: PluginHomePaths,
  packageName: string,
): Result<{ readonly name: string; readonly version: string; readonly dir: string }, CliError> {
  const packageDir = join(paths.pluginsDir, 'node_modules', packageName);
  const packageJsonPath = join(packageDir, 'package.json');
  if (!existsSync(packageJsonPath)) {
    return err(
      CliError.notFound(
        'INSTALLED_PLUGIN_PACKAGE_MISSING',
        `O pacote "${packageName}" não está presente em "${packageDir}".`,
      ),
    );
  }
  try {
    const parsed = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as InstalledPackageJson;
    return ok({
      name: parsed.name ?? packageName,
      version: parsed.version ?? '0.0.0',
      dir: packageDir,
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return err(
      CliError.internal(
        'INSTALLED_PLUGIN_PACKAGE_UNREADABLE',
        `Falha ao ler "${packageJsonPath}": ${message}`,
        { cause },
      ),
    );
  }
}

/** Default plugin home under the user profile (used by standalone tooling). */
export function defaultPluginHome(): string {
  return join(homedir(), '.generic-cli');
}
