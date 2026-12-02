import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const REDIRECTED_MODULE_NAMES = [
  '@generic-cli/api',
  '@generic-cli/components',
  'react',
  'react/jsx-runtime',
  'ink',
] as const;

const REDIRECT_GUARD = Symbol.for('generic-cli.peer-dependency-redirect');

export interface PeerRedirectOptions {
  /** `require` anchored at the host package (resolves host's own copies). */
  readonly hostRequire: NodeRequire;
  /** Roots whose imports must be redirected (plugin home, dev plugin dirs). */
  readonly roots: readonly string[];
}

function isUnderRoots(parentURL: string | undefined, rootUrls: readonly string[]): boolean {
  if (!parentURL) return false;
  return rootUrls.some((root) => parentURL === root || parentURL.startsWith(root));
}

/**
 * Guarantees a single instance of react/ink/SDK inside the process: imports
 * coming from the plugin home (or dev plugin dirs) resolve to the host's own
 * copies, including subpaths (`@generic-cli/api/testing`, `react/jsx-runtime`).
 * Without this, a second react copy breaks hooks ("Invalid hook call").
 *
 * Uses `module.registerHooks` (synchronous, Node >= 23.5). Installed once per
 * process, before any plugin import.
 */
export function installPeerDependencyRedirect(options: PeerRedirectOptions): void {
  const globalState = globalThis as unknown as Record<symbol, unknown>;
  if (globalState[REDIRECT_GUARD]) return;
  globalState[REDIRECT_GUARD] = true;

  const rootUrls = options.roots
    .filter((root) => root.trim().length > 0)
    .map((root) => pathToFileURL(resolve(root)).href);

  if (rootUrls.length === 0) return;

  const cache = new Map<string, string>();

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (isUnderRoots(context.parentURL, rootUrls)) {
        const isRedirected =
          (REDIRECTED_MODULE_NAMES as readonly string[]).includes(specifier) ||
          REDIRECTED_MODULE_NAMES.some((name) => specifier.startsWith(`${name}/`));
        if (isRedirected) {
          const cached = cache.get(specifier);
          if (cached) return { url: cached, shortCircuit: true };
          try {
            const entryUrl = pathToFileURL(options.hostRequire.resolve(specifier)).href;
            cache.set(specifier, entryUrl);
            return { url: entryUrl, shortCircuit: true };
          } catch {
            // Fall through to normal resolution when the host lacks the copy.
          }
        }
      }
      return nextResolve(specifier, context);
    },
  });
}

/** Convenience: `require` anchored at the host package.json. */
export function createHostRequire(hostPackageJsonPath: string): NodeRequire {
  return createRequire(hostPackageJsonPath);
}
