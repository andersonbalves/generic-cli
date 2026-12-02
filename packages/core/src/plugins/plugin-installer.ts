import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CliError,
  ResultAsync,
  type InstalledPluginConfigEntry,
  type PluginOrigin,
  type PluginPermissions,
  type Result,
  err,
  errAsync,
  ok,
  okAsync,
} from '@generic-cli/api';
import type {
  CatalogEntry,
  InstalledPackageInfo,
  InstalledPluginView,
  InstallRequestOptions,
} from '@generic-cli/platform-api';
import type { CliConfigStore } from '../config/cli-config-store.js';
import { loadInstalledPluginManifest } from './load-installed-plugin.js';
import {
  type PluginHomePaths,
  ensurePluginHome,
  readInstalledPackageInfo,
  readLockfileEntry,
  readPluginHomeDependencies,
} from './plugin-home.js';
import { runNpm } from './npm-client.js';
import { parseInstallSpec } from './install-spec.js';
import { computeTrustTier } from './trust.js';

export interface PluginInstallerDeps {
  readonly configStore: CliConfigStore;
  readonly paths: PluginHomePaths;
  readonly catalog: readonly CatalogEntry[];
  readonly trustedRegistries: readonly string[];
  readonly env?: NodeJS.ProcessEnv;
}

/** Bridges an async step returning Result into ResultAsync (neverthrow idiom). */
function lift<T>(step: () => Promise<Result<T, CliError>>): ResultAsync<T, CliError> {
  return ResultAsync.fromPromise(
    (async () => {
      const outcome = await step();
      if (outcome.isErr()) throw outcome.error;
      return outcome.value;
    })(),
    (cause) => cause as CliError,
  );
}

function describePermissions(permissions: PluginPermissions): string {
  const parts: string[] = [];
  if (permissions.auth === true) parts.push('auth');
  if (permissions.env && permissions.env.length > 0) {
    parts.push(`env: ${permissions.env.join(', ')}`);
  }
  return parts.length > 0 ? parts.join('; ') : 'nenhuma declarada';
}

function buildGrant(info: InstalledPackageInfo): PluginPermissions {
  if (info.trustTier !== 'community') {
    return {
      auth: info.declaredPermissions.auth === true,
      env: info.declaredPermissions.env ? [...info.declaredPermissions.env] : undefined,
    };
  }
  // Community: recorded grant starts closed; the user opens it via the install
  // confirmation (setPluginPermissions). Effective grant = grant ∩ declared.
  return {
    auth: false,
    env: info.declaredPermissions.env ? [...info.declaredPermissions.env] : undefined,
  };
}

/**
 * Real plugin lifecycle over npm (plugin home as an npm project):
 * install → inspect manifest (id alignment + declared permissions) →
 * compute trust → require trust for community (rollback otherwise) →
 * record the registry entry in config.yaml.
 */
export class PluginInstaller {
  private readonly configStore: CliConfigStore;
  private readonly paths: PluginHomePaths;
  private readonly catalog: readonly CatalogEntry[];
  private readonly trustedRegistries: readonly string[];
  private readonly env: NodeJS.ProcessEnv;

  constructor(deps: PluginInstallerDeps) {
    this.configStore = deps.configStore;
    this.paths = deps.paths;
    this.catalog = deps.catalog;
    this.trustedRegistries = deps.trustedRegistries;
    this.env = deps.env ?? process.env;
  }

  private catalogEntryFor(packageName: string): CatalogEntry | null {
    return this.catalog.find((entry) => entry.packageName === packageName) ?? null;
  }

  install(
    spec: string,
    options?: InstallRequestOptions,
  ): ResultAsync<InstalledPackageInfo, CliError> {
    const parsed = parseInstallSpec(spec);
    if (parsed.isErr()) return errAsync(parsed.error);

    const value = parsed.value;
    if (value.kind === 'tarball' && !existsSync(resolve(value.tarballPath))) {
      return errAsync(
        CliError.notFound(
          'INSTALL_TARBALL_NOT_FOUND',
          `Arquivo .tgz não encontrado: "${value.tarballPath}".`,
        ),
      );
    }

    const isCatalogPackage =
      value.kind === 'registry' && this.catalogEntryFor(value.name) !== null;
    const gate = this.precheckInstallGate(
      value.kind === 'registry' ? value.name : value.tarballPath,
      isCatalogPackage,
    );
    if (gate.isErr()) return errAsync(gate.error);

    const installTarget =
      value.kind === 'registry' ? spec.trim() : resolve(value.tarballPath);
    const depsBefore = readPluginHomeDependencies(this.paths);
    if (depsBefore.isErr()) return errAsync(depsBefore.error);
    const beforeNames = new Set(depsBefore.value.map((dep) => dep.name));

    // The plugin home is an npm project owned by the CLI: create it before
    // spawning npm (spawn requires an existing cwd).
    const ensured = ensurePluginHome(this.paths);
    if (ensured.isErr()) return errAsync(ensured.error);

    return runNpm(['install', installTarget], {
      prefix: this.paths.pluginsDir,
      registry: options?.registry,
      env: this.env,
    })
      .andThen(() =>
        lift<InstalledPackageInfo>(async (): Promise<Result<InstalledPackageInfo, CliError>> => {
          const depsAfter = readPluginHomeDependencies(this.paths);
          if (depsAfter.isErr()) {
            return err(depsAfter.error);
          }
          const added = depsAfter.value.find((dep) => !beforeNames.has(dep.name))?.name;
          const targetName = value.kind === 'registry' ? value.name : added;
          if (!targetName) {
            return err(
              CliError.internal(
                'INSTALL_TARGET_UNRESOLVED',
                `Não foi possível determinar o pacote instalado a partir de "${installTarget}".`,
              ),
            );
          }
          return this.inspectByPackageName(targetName);
        }),
      )
      .andThen((info) => this.registerOrRollback(info, options));
  }

  private precheckInstallGate(target: string, inCatalog: boolean): Result<void, CliError> {
    const settings = this.configStore.getCliSettings();
    if (!settings.allowPluginInstall) {
      return err(
        CliError.validation(
          'PLUGIN_INSTALL_DISABLED',
          'A instalação de novos plugins está desativada nas configurações da CLI (allowPluginInstall=false).',
          { hint: 'Ative executando: generic-cli config set allowPluginInstall true' },
        ),
      );
    }
    if (!inCatalog && !settings.allowCommunityPlugins) {
      return err(
        CliError.validation(
          'COMMUNITY_PLUGINS_DISABLED',
          `O módulo npm "${target}" é não-oficial e allowCommunityPlugins=false em ~/.generic-cli/config.yaml.`,
          {
            hint:
              'Para permitir módulos npm externos, execute: generic-cli config set allowCommunityPlugins true',
          },
        ),
      );
    }
    return ok(undefined);
  }

  /** Reads version/lockfile/manifest and computes trust for an installed package. */
  private async inspectByPackageName(
    packageName: string,
  ): Promise<Result<InstalledPackageInfo, CliError>> {
    const packageInfo = readInstalledPackageInfo(this.paths, packageName);
    if (packageInfo.isErr()) return err(packageInfo.error);

    const lockEntry = readLockfileEntry(this.paths, packageName);
    if (lockEntry.isErr()) return err(lockEntry.error);

    const entry = this.configStore.getInstalledPluginEntry(packageName);
    const origin: PluginOrigin =
      entry?.origin ??
      (lockEntry.value?.resolved?.startsWith('file:') ? 'tarball' : 'registry');
    const source =
      origin === 'tarball'
        ? entry?.source ?? lockEntry.value?.integrity
        : lockEntry.value?.resolved ?? entry?.source;

    const manifest = await loadInstalledPluginManifest(this.paths.pluginsDir, packageName);
    if (manifest.isErr()) return err(manifest.error);

    const rawId = (manifest.value as { id?: unknown } | null)?.id;
    if (typeof rawId !== 'string' || rawId.length === 0) {
      return err(
        CliError.validation(
          'INVALID_PLUGIN_MANIFEST',
          `O plugin "${packageName}" não expõe um manifesto com id.`,
        ),
      );
    }
    if (rawId !== packageName) {
      return err(
        CliError.validation(
          'PLUGIN_ID_MISMATCH',
          `O manifesto declara id "${rawId}", mas o pacote instalado é "${packageName}".`,
          { hint: 'Alinhe o campo `id` do manifesto ao `name` do package.json.' },
        ),
      );
    }

    const declaredPermissions = ((manifest.value as { permissions?: unknown }).permissions ??
      {}) as PluginPermissions;

    const trust = computeTrustTier({
      packageName,
      origin,
      resolvedUrl: origin === 'registry' ? source : undefined,
      builtin: false,
      catalogEntry: this.catalogEntryFor(packageName),
      trustedRegistries: this.trustedRegistries,
    });

    return ok({
      packageName,
      version: packageInfo.value.version,
      origin,
      source,
      trustTier: trust.trustTier,
      declaredPermissions,
    });
  }

  private registerOrRollback(
    info: InstalledPackageInfo,
    options?: InstallRequestOptions,
  ): ResultAsync<InstalledPackageInfo, CliError> {
    if (info.trustTier !== 'community' || options?.trust === true) {
      const saved = this.configStore.upsertInstalledPlugin(
        this.buildRegistryEntry(info, options),
      );
      if (saved.isErr()) return errAsync(saved.error);
      return ResultAsync.fromSafePromise(Promise.resolve(info));
    }

    // Community without trust → roll back the npm install, report permissions.
    return runNpm(['uninstall', info.packageName], {
      prefix: this.paths.pluginsDir,
      env: this.env,
    }).andThen(() =>
      errAsync(
        CliError.validation(
          'UNTRUSTED_COMMUNITY_PLUGIN',
          `O módulo npm "${info.packageName}" não consta no catálogo oficial (origem=${info.origin}).`,
          {
            hint: `Permissões solicitadas: ${describePermissions(info.declaredPermissions)}. Para confiar, instale novamente com --trust.`,
          },
        ),
      ),
    );
  }

  private buildRegistryEntry(
    info: InstalledPackageInfo,
    options?: InstallRequestOptions,
  ): InstalledPluginConfigEntry {
    const existing = this.configStore.getInstalledPluginEntry(info.packageName);
    const grant: PluginPermissions =
      info.trustTier === 'community' && options?.trust === true
        ? {
            auth: info.declaredPermissions.auth === true && info.origin !== 'tarball',
            env: info.declaredPermissions.env ? [...info.declaredPermissions.env] : undefined,
          }
        : existing?.permissions ?? buildGrant(info);
    return {
      packageName: info.packageName,
      trustTier: info.trustTier,
      enabled: existing?.enabled ?? true,
      installedAt: existing?.installedAt ?? new Date().toISOString(),
      version: info.version,
      origin: info.origin,
      source: info.source,
      permissions: grant,
    };
  }

  uninstall(packageName: string): ResultAsync<void, CliError> {
    const exists = this.configStore.getInstalledPluginEntry(packageName);
    if (!exists) {
      return errAsync(
        CliError.notFound(
          'INSTALLED_PLUGIN_NOT_FOUND',
          `Plugin "${packageName}" não consta no registro de plugins instalados.`,
        ),
      );
    }
    return runNpm(['uninstall', packageName], {
      prefix: this.paths.pluginsDir,
      env: this.env,
    }).andThen(() =>
      lift(async () => {
        const removed = this.configStore.removeInstalledPlugin(packageName);
        if (removed.isErr()) return err(removed.error);
        return ok(undefined);
      }),
    );
  }

  update(
    packageName: string | undefined,
    options?: InstallRequestOptions,
  ): ResultAsync<readonly InstalledPackageInfo[], CliError> {
    const settings = this.configStore.getCliSettings();
    if (packageName && !settings.installedPlugins.some((p) => p.packageName === packageName)) {
      return errAsync(
        CliError.notFound(
          'INSTALLED_PLUGIN_NOT_FOUND',
          `Plugin "${packageName}" não consta no registro de plugins instalados.`,
        ),
      );
    }
    const targets = packageName
      ? [packageName]
      : settings.installedPlugins.map((p) => p.packageName);
    if (targets.length === 0) return okAsync([]);

    let accumulated: InstalledPackageInfo[] = [];
    let pending: ResultAsync<readonly InstalledPackageInfo[], CliError> = okAsync([]);
    for (const name of targets) {
      pending = pending.andThen(() =>
        runNpm(['install', `${name}@latest`], {
          prefix: this.paths.pluginsDir,
          registry: options?.registry,
          env: this.env,
        })
          .andThen(() => lift(() => this.inspectByPackageName(name)))
          .andThen((info) => {
            // Preserve the recorded grant; effective permissions are computed
            // at boot as grant ∩ declared, so stale over-grants are inert.
            const existing = this.configStore.getInstalledPluginEntry(info.packageName);
            const saved = this.configStore.upsertInstalledPlugin({
              packageName: info.packageName,
              trustTier: info.trustTier,
              enabled: existing?.enabled ?? true,
              installedAt: existing?.installedAt ?? new Date().toISOString(),
              version: info.version,
              origin: info.origin,
              source: info.source,
              permissions: existing?.permissions ?? buildGrant(info),
            });
            if (saved.isErr()) return errAsync(saved.error);
            accumulated = [...accumulated, info];
            return okAsync(accumulated as readonly InstalledPackageInfo[]);
          }),
      );
    }
    return pending;
  }

  listInstalled(): readonly InstalledPluginView[] {
    const settings = this.configStore.getCliSettings();
    return settings.installedPlugins.map((entry) => {
      const catalogEntry = this.catalogEntryFor(entry.packageName);
      return {
        packageName: entry.packageName,
        version: entry.version,
        origin: entry.origin,
        trustTier: entry.trustTier,
        enabled: entry.enabled,
        installedAt: entry.installedAt,
        summary: catalogEntry?.summary,
        catalogLabel: catalogEntry?.label,
        grantedPermissions: entry.permissions
          ? {
              auth: entry.permissions.auth === true,
              env: entry.permissions.env ?? [],
            }
          : undefined,
      };
    });
  }
}