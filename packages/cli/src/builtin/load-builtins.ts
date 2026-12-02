import { CliError, type Result, err, ok } from '@generic-cli/api';

/**
 * Resolves and imports the manifests of extensions that ship with the CLI
 * (platform modules and built-in plugins). The host has no static imports of
 * them — discovery is by package name, loading is lazy via dynamic import().
 */
export async function loadBuiltinManifest(
  hostRequire: NodeRequire,
  packageName: string,
): Promise<Result<unknown, CliError>> {
  try {
    const entryPath = hostRequire.resolve(packageName);
    const entryUrl = entryPath.startsWith('file:')
      ? entryPath
      : `file://${entryPath}`;
    const mod = (await import(entryUrl)) as {
      manifest?: unknown;
      default?: unknown;
    };
    return ok(mod.manifest ?? mod.default);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return err(
      CliError.internal(
        'BUILTIN_EXTENSION_LOAD_FAILED',
        `Falha ao carregar a extensão built-in "${packageName}": ${message}`,
        { cause },
      ),
    );
  }
}
