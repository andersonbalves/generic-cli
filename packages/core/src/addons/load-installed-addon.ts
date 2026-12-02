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
        'EXTERNAL_ADDON_NOT_FOUND',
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
        'EXTERNAL_ADDON_LOAD_FAILED',
        `Falha ao carregar addon externo em "${absDir}": ${msg}`,
        { cause },
      ),
    );
  }
}

/** Loads the manifest of a addon installed in the addon home. */
export async function loadInstalledAddonManifest(
  addonsDir: string,
  packageName: string,
): Promise<Result<unknown, CliError>> {
  const packageDir = join(addonsDir, 'node_modules', packageName);
  const loaded = await importManifestFromDir(packageDir);
  if (loaded.isErr()) {
    return err(
      CliError.internal(
        'INSTALLED_ADDON_LOAD_FAILED',
        `Falha ao carregar o addon instalado "${packageName}": ${loaded.error.message}`,
        { cause: loaded.error.cause },
      ),
    );
  }
  return loaded;
}

/** Loads a dev addon directory (`GENERIC_CLI_DEV_ADDONS`). */
export async function loadDevAddonManifest(dirPath: string): Promise<Result<unknown, CliError>> {
  return importManifestFromDir(resolve(dirPath.trim()));
}
