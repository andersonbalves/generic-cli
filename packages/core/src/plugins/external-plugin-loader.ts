import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CliError, type Result, err, ok } from '@generic-cli/api';

export async function loadManifestFromExternalDir(
  rawDir: string,
): Promise<Result<unknown, CliError>> {
  const absDir = resolve(rawDir.trim());
  const pkgJsonPath = resolve(absDir, 'package.json');

  if (!existsSync(pkgJsonPath)) {
    return err(
      CliError.notFound(
        'EXTERNAL_PLUGIN_NOT_FOUND',
        `package.json não encontrado em "${absDir}".`,
      ),
    );
  }

  try {
    const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as {
      exports?: { '.'?: string | { default?: string } };
      main?: string;
    };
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
