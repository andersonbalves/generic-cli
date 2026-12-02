import { CliError, GOVERNED_GROUPS, RESERVED_ROOTS, type Result, err, ok } from '@generic-cli/api';

const COMMAND_SEGMENT_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export interface NamespaceCheckInput {
  readonly manifestId: string;
  readonly commandPrefix?: string;
  readonly paths: ReadonlyArray<readonly string[]>;
  readonly isPlatformModule: boolean;
}

/**
 * Command namespace rules:
 * - `config` is reserved for platform modules;
 * - `install` / `list` / `init` are governed groups (plugins contribute nouns);
 * - any other first segment must match the manifest's own `commandPrefix`.
 */
export function validateCommandNamespace(input: NamespaceCheckInput): Result<void, CliError> {
  if (input.commandPrefix !== undefined && !COMMAND_SEGMENT_PATTERN.test(input.commandPrefix)) {
    return err(
      CliError.validation(
        'INVALID_COMMAND_PREFIX',
        `commandPrefix "${input.commandPrefix}" do plugin "${input.manifestId}" é inválido.`,
        { hint: 'Use um segmento em minúsculas (letras, números e hifens).' },
      ),
    );
  }

  for (const path of input.paths) {
    if (path.length === 0) {
      return err(
        CliError.validation(
          'INVALID_COMMAND_PATH',
          `O plugin "${input.manifestId}" tem um comando com caminho vazio.`,
        ),
      );
    }
    for (const segment of path) {
      if (!COMMAND_SEGMENT_PATTERN.test(segment)) {
        return err(
          CliError.validation(
            'INVALID_COMMAND_PATH',
            `Caminho de comando inválido em "${input.manifestId}": [${path.join(', ')}].`,
            {
              hint: 'Use segmentos em minúsculas (letras, números e hifens), ex: ["install", "skill"].',
            },
          ),
        );
      }
    }

    const root = path[0]!;
    const isReserved = RESERVED_ROOTS.includes(root);
    const isGoverned = GOVERNED_GROUPS.includes(root);

    if (isReserved && !input.isPlatformModule) {
      return err(
        CliError.validation(
          'COMMAND_NAMESPACE_RESERVED',
          `O plugin "${input.manifestId}" não pode usar o comando reservado "${root}".`,
          { hint: `"${root}" é exclusivo dos módulos de plataforma (packages/modules).` },
        ),
      );
    }

    if (path.length === 1 && isGoverned) {
      return err(
        CliError.validation(
          'COMMAND_NAMESPACE_RESERVED',
          `"${root}" é um grupo governado: registre substantivos (ex: ["${root}", "substantivo"]) em vez de uma folha.`,
        ),
      );
    }

    if (!isReserved && !isGoverned) {
      if (input.commandPrefix === undefined) {
        return err(
          CliError.validation(
            'PLUGIN_PREFIX_REQUIRED',
            `O plugin "${input.manifestId}" registra comandos fora dos grupos governados ("${root}") e precisa declarar commandPrefix: "${root}".`,
          ),
        );
      }
      if (input.commandPrefix !== root) {
        return err(
          CliError.validation(
            'COMMAND_NAMESPACE_MISMATCH',
            `O comando "${root}" do plugin "${input.manifestId}" difere do commandPrefix declarado ("${input.commandPrefix}").`,
          ),
        );
      }
    }
  }

  return ok(undefined);
}
