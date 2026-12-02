import {
  CliError,
  type HeadlessOutput,
  type RawCommandInput,
  type Result,
  err,
  ok,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';

export interface ConfigValueData {
  readonly key: string;
  readonly value: unknown;
}

export function execute(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput<ConfigValueData>, CliError> {
  const key = typeof rawInput.args['key'] === 'string' ? rawInput.args['key'] : '';
  const settings = ctx.platform.settings.getCliSettings();

  if (!(key in settings)) {
    return err(CliError.validation(
      'UNKNOWN_CONFIG_KEY',
      `Chave "${key}" não encontrada em cli.*.`,
      {
        hint: `Chaves válidas: ${Object.keys(settings).join(', ')}`,
      }),
    );
  }

  const value = settings[key as keyof typeof settings];
  return ok({
    data: { key, value },
    message:
      typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value),
  });
}
