import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CliError, type Result, err, ok } from '@generic-cli/api';

interface PackageJsonLike {
  readonly name?: string;
  readonly exports?: { '.'?: string | { default?: string } };
  readonly main?: string;
}

async function importManifestFromDir(absDir: string): Promise<Result<unknown, CliError>> {
  const pkgJsonPath = join(absDir, 'package.json');
  if (!existsSync(pkgJsonPath)) {
    return err(
      CliError.notFound(
        'EXTERNAL_PLUGIN_NOT_FOUND',
        `package.json não encontrado em "${absDir}".`,
      ),
    );
  }

  try {
    const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as PackageJsonLike;
    const dotExport = pkgJson.exports?.['.'];
    const relEntry =
      typeof dotExport === 'string'
        ? dotExport
        : dotExport?.default ?? pkgJson.main ?? './dist/index.js';
    const entryUrl = pathToFileURL(resolve(absDir, relEntry)).href;
    const mod = (await import(entryUrl)) as {
      manifest?: unknown;
      default?: unknown;
    };
    return ok(mod.manifest ?? mod.default);
  } catch (cause) {
    const msg = cause instanceof Error ? cause.message : String(cause);
    return err(
      CliError.internal(
        'EXTERNAL_PLUGIN_LOAD_FAILED',
        `Falha ao carregar plugin externo em "${absDir}": ${msg}`,
        { cause },
      ),
    );
  }
}

/** Loads the manifest of a plugin installed in the plugin home. */
export async function loadInstalledPluginManifest(
  pluginsDir: string,
  packageName: string,
): Promise<Result<unknown, CliError>> {
  const packageDir = join(pluginsDir, 'node_modules', packageName);
  const loaded = await importManifestFromDir(packageDir);
  if (loaded.isErr()) {
    return err(
      CliError.internal(
        'INSTALLED_PLUGIN_LOAD_FAILED',
        `Falha ao carregar o plugin instalado "${packageName}": ${loaded.error.message}`,
        { cause: loaded.error.cause },
      ),
    );
  }
  return loaded;
}

/** Loads a dev plugin directory (`CLI_DEV_PLUGINS`). */
export async function loadDevPluginManifest(dirPath: string): Promise<Result<unknown, CliError>> {
  return importManifestFromDir(resolve(dirPath.trim()));
}
