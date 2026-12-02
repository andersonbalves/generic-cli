import { CliError, type Result, err, ok } from '@generic-cli/api';

export type ParsedInstallSpec =
  | { readonly kind: 'registry'; readonly name: string; readonly versionSpec?: string }
  | { readonly kind: 'tarball'; readonly tarballPath: string };

const NPM_NAME_PATTERN = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const GIT_PREFIXES = ['git+', 'github:', 'gitlab:', 'bitbucket:', 'gist:', 'git://'] as const;

function isUnsupportedSource(raw: string): boolean {
  if (GIT_PREFIXES.some((prefix) => raw.startsWith(prefix))) return true;
  if (/^https?:\/\//i.test(raw)) return true;
  // `user/repo` shorthand (GitHub alias) — no scope, exactly one slash, no version tag.
  if (!raw.startsWith('@') && /^[^/@\s]+\/[^/@\s]+$/.test(raw)) return true;
  return false;
}

/**
 * Accepts `name`, `name@version`, `@scope/name[@version]` and local `.tgz`
 * paths. Git/URL sources are rejected so every install goes through the
 * validated npm registry pipeline (corporate CI/CD guarantees).
 */
export function parseInstallSpec(rawSpec: string): Result<ParsedInstallSpec, CliError> {
  const raw = rawSpec.trim();
  if (raw.length === 0) {
    return err(
      CliError.validation(
        'INVALID_INSTALL_SPEC',
        'Informe o nome do pacote (ex: @acme/plugin-x@1.2.0) ou o caminho de um .tgz local.',
      ),
    );
  }

  // Remote URLs are checked BEFORE the tarball shape test (a remote .tgz is
  // still a remote source and must be rejected).
  if (isUnsupportedSource(raw)) {
    return err(
      CliError.validation(
        'UNSUPPORTED_INSTALL_SOURCE',
        `A origem "${raw}" não é suportada.`,
        {
          hint: 'Instale a partir do registry corporativo (nome[@versão]) ou de um arquivo .tgz local. Origens git/URL contornam as validações de CI/CD do registry.',
        },
      ),
    );
  }

  if (raw.endsWith('.tgz') || raw.startsWith('./') || raw.startsWith('../') || raw.startsWith('/')) {
    return ok({ kind: 'tarball', tarballPath: raw });
  }

  const atSplit = splitNameAndVersion(raw);
  if (!atSplit) {
    return err(
      CliError.validation(
        'INVALID_INSTALL_SPEC',
        `Spec de instalação inválida: "${raw}".`,
        { hint: 'Use o formato @escopo/nome[@versão] ou o caminho de um .tgz.' },
      ),
    );
  }

  const { name, versionSpec } = atSplit;
  if (!NPM_NAME_PATTERN.test(name) || (versionSpec !== undefined && /\s/.test(versionSpec))) {
    return err(
      CliError.validation(
        'INVALID_INSTALL_SPEC',
        `Nome de pacote npm inválido: "${raw}".`,
        { hint: 'Exemplos válidos: @acme/plugin-x, @acme/plugin-x@1.4.2, plugin-x@latest.' },
      ),
    );
  }

  return ok({ kind: 'registry', name, versionSpec });
}

function splitNameAndVersion(
  raw: string,
): { readonly name: string; readonly versionSpec?: string } | undefined {
  const withoutFile = raw.replace(/^file:/, '');
  if (withoutFile.startsWith('@')) {
    const slashIndex = withoutFile.indexOf('/');
    if (slashIndex < 0) return undefined;
    const scope = withoutFile.slice(0, slashIndex);
    const rest = withoutFile.slice(slashIndex + 1);
    const atIndex = rest.lastIndexOf('@');
    if (atIndex <= 0) return { name: `${scope}/${rest}` };
    return { name: `${scope}/${rest.slice(0, atIndex)}`, versionSpec: rest.slice(atIndex + 1) };
  }
  const atIndex = raw.lastIndexOf('@');
  if (atIndex <= 0) return { name: raw };
  return { name: raw.slice(0, atIndex), versionSpec: raw.slice(atIndex + 1) };
}
