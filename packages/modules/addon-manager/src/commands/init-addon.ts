import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  CliError,
  type HeadlessOutput,
  type AddonContext,
  type RawCommandInput,
  type Result,
  err,
  ok,
  parseSchema,
  safeTry,
} from '@generic-cli/api';
import { introspectLiveSdkVersions } from '../scaffold/introspect-sdk-versions.js';
import { renderScaffoldFiles } from '../scaffold/render-addon-files.js';
import {
  ScaffoldAddonInputSchema,
  deriveAddonSlug,
} from '../scaffold/scaffold-schema.js';

export interface ScaffoldCreatedResult {
  readonly packageName: string;
  readonly outputDir: string;
  readonly apiVersion: number;
  readonly commandPath: string;
  readonly includeTui: boolean;
  readonly filesCreated: readonly string[];
}

export function execute(
  ctx: AddonContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput<ScaffoldCreatedResult>, CliError> {
  return safeTry(function* () {
    if (rawInput.signal?.aborted) {
      return err(CliError.cancelled());
    }

    const argPkg =
      typeof rawInput.args['packageName'] === 'string'
        ? rawInput.args['packageName']
        : undefined;
    const rawPkg =
      argPkg ??
      (typeof rawInput.options['package'] === 'string'
        ? rawInput.options['package']
        : undefined);

    const candidate = {
      packageName: rawPkg,
      displayName:
        typeof rawInput.options['name'] === 'string'
          ? rawInput.options['name']
          : undefined,
      description:
        typeof rawInput.options['description'] === 'string'
          ? rawInput.options['description']
          : undefined,
      commandPath:
        typeof rawInput.options['command'] === 'string'
          ? rawInput.options['command']
          : rawPkg
            ? deriveAddonSlug(rawPkg)
            : undefined,
      includeTui: rawInput.options['headlessOnly'] === true ? false : true,
      targetDir:
        typeof rawInput.options['dir'] === 'string'
          ? rawInput.options['dir']
          : undefined,
      force: Boolean(rawInput.options['force']),
    };

    const input = yield* parseSchema(
      ScaffoldAddonInputSchema,
      candidate,
      'INVALID_SCAFFOLD_INPUT',
    );

    const slug = deriveAddonSlug(input.packageName);
    const outputDir = resolve(
      ctx.config.getCwd(),
      input.targetDir ?? `./${slug}`,
    );

    if (existsSync(join(outputDir, 'package.json')) && !input.force) {
      return err(
        CliError.conflict(
          'SCAFFOLD_DIR_NOT_EMPTY',
          `Já existe um package.json em "${outputDir}".`,
          {
            hint: 'Informe outro diretório com --dir <caminho> ou sobrescreva passando --force.',
          },
        ),
      );
    }

    const liveVersions = introspectLiveSdkVersions();
    const generatedFiles = renderScaffoldFiles(input, liveVersions);

    try {
      for (const file of generatedFiles) {
        const absFile = join(outputDir, file.relativePath);
        mkdirSync(dirname(absFile), { recursive: true });
        writeFileSync(absFile, file.content, 'utf8');
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      return err(
        CliError.internal(
          'SCAFFOLD_WRITE_FAILED',
          `Falha ao gravar arquivos do scaffold em "${outputDir}": ${reason}`,
          { cause },
        ),
      );
    }

    ctx.logger.info('Scaffold de addon gerado com sucesso', {
      packageName: input.packageName,
      outputDir,
      apiVersion: liveVersions.apiVersion,
    });
    ctx.telemetry.track('scaffolder.cli_addon_created', {
      includeTui: input.includeTui,
      apiVersion: liveVersions.apiVersion,
      fileCount: generatedFiles.length,
    });

    const data: ScaffoldCreatedResult = {
      packageName: input.packageName,
      outputDir,
      apiVersion: liveVersions.apiVersion,
      commandPath: input.commandPath,
      includeTui: input.includeTui,
      filesCreated: generatedFiles.map((f) => f.relativePath),
    };

    return ok({
      data,
      message: [
        `✔ Scaffold do addon "${input.packageName}" (apiVersion ${liveVersions.apiVersion}) criado em ${outputDir}`,
        `  Arquivos gerados: ${generatedFiles.length} (${input.includeTui ? 'Headless + TUI' : 'Apenas Headless'})`,
        `  Próximos passos:`,
        `    cd ${outputDir} && pnpm install && pnpm run build && pnpm test`,
        `    GENERIC_CLI_DEV_ADDONS=${outputDir} generic-cli ${input.commandPath} demo`,
      ].join('\n'),
    });
  });
}
