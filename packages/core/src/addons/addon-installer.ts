import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CliError,
  ResultAsync,
  type InstalledAddonConfigEntry,
  type AddonOrigin,
  type AddonPermissions,
  type Result,
  err,
  errAsync,
  ok,
  okAsync,
} from '@generic-cli/api';
import type {
  CatalogEntry,
  InstalledPackageInfo,
  InstalledAddonView,
  InstallRequestOptions,
} from '@generic-cli/platform-api';
import type { CliConfigStore } from '../config/cli-config-store.js';
import { loadInstalledAddonManifest } from './load-installed-addon.js';
import {
  type AddonHomePaths,
  ensureAddonHome,
  readInstalledPackageInfo,
  readLockfileEntry,
  readAddonHomeDependencies,
} from './addon-home.js';
import { runNpm } from './npm-client.js';
import { parseInstallSpec } from './install-spec.js';
import { computeTrustTier } from './trust.js';

export interface AddonInstallerDeps {
  readonly configStore: CliConfigStore;
  readonly paths: AddonHomePaths;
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

function describePermissions(permissions: AddonPermissions): string {
  const parts: string[] = [];
  if (permissions.auth === true) parts.push('auth');
  if (permissions.env && permissions.env.length > 0) {
    parts.push(`env: ${permissions.env.join(', ')}`);
  }
  return parts.length > 0 ? parts.join('; ') : 'nenhuma declarada';
}

function buildGrant(info: InstalledPackageInfo): AddonPermissions {
  if (info.trustTier !== 'community') {
    return {
      auth: info.declaredPermissions.auth === true,
      env: info.declaredPermissions.env ? [...info.declaredPermissions.env] : undefined,
    };
  }
  // Community: recorded grant starts closed; the user opens it via the install
  // confirmation (setAddonPermissions). Effective grant = grant ∩ declared.
  return {
    auth: false,
    env: info.declaredPermissions.env ? [...info.declaredPermissions.env] : undefined,
  };
}

/**
 * Real addon lifecycle over npm (addon home as an npm project):
 * install → inspect manifest (id alignment + declared permissions) →
 * compute trust → require trust for community (rollback otherwise) →
 * record the registry entry in config.yaml.
 */
export class AddonInstaller {
  private readonly configStore: CliConfigStore;
  private readonly paths: AddonHomePaths;
  private readonly catalog: readonly CatalogEntry[];
  private readonly trustedRegistries: readonly string[];
  private readonly env: NodeJS.ProcessEnv;

  constructor(deps: AddonInstallerDeps) {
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
    const depsBefore = readAddonHomeDependencies(this.paths);
    if (depsBefore.isErr()) return errAsync(depsBefore.error);
    const beforeNames = new Set(depsBefore.value.map((dep) => dep.name));

    // The addon home is an npm project owned by the CLI: create it before
    // spawning npm (spawn requires an existing cwd).
    const ensured = ensureAddonHome(this.paths);
    if (ensured.isErr()) return errAsync(ensured.error);

    return runNpm(['install', installTarget], {
      prefix: this.paths.addonsDir,
      registry: options?.registry,
      env: this.env,
    })
      .andThen(() =>
        lift<InstalledPackageInfo>(async (): Promise<Result<InstalledPackageInfo, CliError>> => {
          const depsAfter = readAddonHomeDependencies(this.paths);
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
    if (!settings.allowAddonInstall) {
      return err(
        CliError.validation(
          'ADDON_INSTALL_DISABLED',
          'A instalação de novos addons está desativada nas configurações da CLI (allowAddonInstall=false).',
          { hint: 'Ative executando: generic-cli config set allowAddonInstall true' },
        ),
      );
    }
    if (!inCatalog && !settings.allowCommunityAddons) {
      return err(
        CliError.validation(
          'COMMUNITY_ADDONS_DISABLED',
          `O módulo npm "${target}" é não-oficial e allowCommunityAddons=false em ~/.generic-cli/config.yaml.`,
          {
            hint:
              'Para permitir módulos npm externos, execute: generic-cli config set allowCommunityAddons true',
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

    const entry = this.configStore.getInstalledAddonEntry(packageName);
    const origin: AddonOrigin =
      entry?.origin ??
      (lockEntry.value?.resolved?.startsWith('file:') ? 'tarball' : 'registry');
    const source =
      origin === 'tarball'
        ? entry?.source ?? lockEntry.value?.integrity
        : lockEntry.value?.resolved ?? entry?.source;

    const manifest = await loadInstalledAddonManifest(this.paths.addonsDir, packageName);
    if (manifest.isErr()) return err(manifest.error);

    const rawId = (manifest.value as { id?: unknown } | null)?.id;
    if (typeof rawId !== 'string' || rawId.length === 0) {
      return err(
        CliError.validation(
          'INVALID_ADDON_MANIFEST',
          `O addon "${packageName}" não expõe um manifesto com id.`,
        ),
      );
    }
    if (rawId !== packageName) {
      return err(
        CliError.validation(
          'ADDON_ID_MISMATCH',
          `O manifesto declara id "${rawId}", mas o pacote instalado é "${packageName}".`,
          { hint: 'Alinhe o campo `id` do manifesto ao `name` do package.json.' },
        ),
      );
    }

    const declaredPermissions = ((manifest.value as { permissions?: unknown }).permissions ??
      {}) as AddonPermissions;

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
      const saved = this.configStore.upsertInstalledAddon(
        this.buildRegistryEntry(info, options),
      );
      if (saved.isErr()) return errAsync(saved.error);
      return ResultAsync.fromSafePromise(Promise.resolve(info));
    }

    // Community without trust → roll back the npm install, report permissions.
    return runNpm(['uninstall', info.packageName], {
      prefix: this.paths.addonsDir,
      env: this.env,
    }).andThen(() =>
      errAsync(
        CliError.validation(
          'UNTRUSTED_COMMUNITY_ADDON',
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
  ): InstalledAddonConfigEntry {
    const existing = this.configStore.getInstalledAddonEntry(info.packageName);
    const grant: AddonPermissions =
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
    const exists = this.configStore.getInstalledAddonEntry(packageName);
    if (!exists) {
      return errAsync(
        CliError.notFound(
          'INSTALLED_ADDON_NOT_FOUND',
          `Addon "${packageName}" não consta no registro de addons instalados.`,
        ),
      );
    }
    return runNpm(['uninstall', packageName], {
      prefix: this.paths.addonsDir,
      env: this.env,
    }).andThen(() =>
      lift(async () => {
        const removed = this.configStore.removeInstalledAddon(packageName);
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
    if (packageName && !settings.installedAddons.some((p) => p.packageName === packageName)) {
      return errAsync(
        CliError.notFound(
          'INSTALLED_ADDON_NOT_FOUND',
          `Addon "${packageName}" não consta no registro de addons instalados.`,
        ),
      );
    }
    const targets = packageName
      ? [packageName]
      : settings.installedAddons.map((p) => p.packageName);
    if (targets.length === 0) return okAsync([]);

    let accumulated: InstalledPackageInfo[] = [];
    let pending: ResultAsync<readonly InstalledPackageInfo[], CliError> = okAsync([]);
    for (const name of targets) {
      pending = pending.andThen(() =>
        runNpm(['install', `${name}@latest`], {
          prefix: this.paths.addonsDir,
          registry: options?.registry,
          env: this.env,
        })
          .andThen(() => lift(() => this.inspectByPackageName(name)))
          .andThen((info) => {
            // Preserve the recorded grant; effective permissions are computed
            // at boot as grant ∩ declared, so stale over-grants are inert.
            const existing = this.configStore.getInstalledAddonEntry(info.packageName);
            const saved = this.configStore.upsertInstalledAddon({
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

  listInstalled(): readonly InstalledAddonView[] {
    const settings = this.configStore.getCliSettings();
    return settings.installedAddons.map((entry) => {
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