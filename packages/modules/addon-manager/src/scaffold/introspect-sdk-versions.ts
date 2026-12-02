import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURRENT_API_VERSION } from '@generic-cli/api';

export interface LiveSdkVersions {
  readonly apiVersion: number;
  readonly nodeMajor: string;
  readonly apiPkgVersion: string;
  readonly componentsPkgVersion: string;
  readonly zodVersion: string;
  readonly reactVersion: string;
  readonly typescriptVersion: string;
  readonly typesNodeVersion: string;
  /** Git-hook & quality tooling versions, introspected from the host workspace. */
  readonly oxlintVersion: string;
  readonly prettierVersion: string;
  readonly lefthookVersion: string;
  readonly lintStagedVersion: string;
  readonly commitlintCliVersion: string;
  readonly commitlintConfigVersion: string;
}

function findNearestPackageJson(startFileUrl: string): Record<string, unknown> | null {
  try {
    let dir = dirname(fileURLToPath(startFileUrl));
    for (let depth = 0; depth < 6; depth++) {
      const candidate = join(dir, 'package.json');
      if (existsSync(candidate)) {
        return JSON.parse(readFileSync(candidate, 'utf8')) as Record<string, unknown>;
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveInstalledVersion(specifier: string, fallback: string): string {
  try {
    const resolvedUrl = import.meta.resolve(specifier);
    const pkg = findNearestPackageJson(resolvedUrl);
    if (pkg && typeof pkg['version'] === 'string') {
      return `^${pkg['version']}`;
    }
  } catch {
    // Fallback to declared peer/dev range if resolution is unavailable
  }
  return fallback;
}

/**
 * Dynamically introspects the currently running CLI/SDK versions and `CURRENT_API_VERSION`
 * at runtime so `init addon` stays automatically aligned with platform upgrades
 * without requiring manual hardcoded version edits.
 */
export function introspectLiveSdkVersions(): LiveSdkVersions {
  const selfPkg = findNearestPackageJson(import.meta.url);
  const selfDevDeps = (selfPkg?.['devDependencies'] ?? {}) as Record<string, string>;

  const nodeMajor = process.versions.node.split('.')[0] ?? '26';

  return {
    apiVersion: CURRENT_API_VERSION,
    nodeMajor: `>=${nodeMajor}.0.0`,
    apiPkgVersion: resolveInstalledVersion('@generic-cli/api', '^1.0.0'),
    componentsPkgVersion: resolveInstalledVersion('@generic-cli/components', '^1.0.0'),
    zodVersion: resolveInstalledVersion('zod', '^4.0.0'),
    reactVersion: resolveInstalledVersion('react', '^19.0.0'),
    typescriptVersion:
      typeof selfDevDeps['typescript'] === 'string' ? selfDevDeps['typescript'] : '^7.0.0',
    typesNodeVersion:
      typeof selfDevDeps['@types/node'] === 'string' ? selfDevDeps['@types/node'] : '^24.0.0',
    oxlintVersion: resolveInstalledVersion('oxlint', '^1.96.0'),
    prettierVersion: resolveInstalledVersion('prettier', '^3.10.1'),
    lefthookVersion: resolveInstalledVersion('lefthook', '^2.2.4'),
    lintStagedVersion: resolveInstalledVersion('lint-staged', '^17.6.3'),
    commitlintCliVersion: resolveInstalledVersion('@commitlint/cli', '^21.3.0'),
    commitlintConfigVersion: resolveInstalledVersion('@commitlint/config-conventional', '^21.3.0'),
  };
}
