import {
  CliError,
  type HeadlessOutput,
  type RawCommandInput,
  type Result,
  err,
  ok,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';

export interface ConfigSetData {
  readonly key: string;
  readonly value: string;
  readonly configPath: string;
}

export function execute(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput<ConfigSetData>, CliError> {
  const key = typeof rawInput.args['key'] === 'string' ? rawInput.args['key'] : '';
  const value = typeof rawInput.args['value'] === 'string' ? rawInput.args['value'] : '';

  const res = ctx.platform.settings.setCliSetting(key, value);
  if (res.isErr()) return err(res.error);

  return ok({
    data: { key, value, configPath: ctx.platform.settings.getConfigPath() },
    message: `✔ Configuração "cli.${key}" atualizada para "${value}" em ${ctx.platform.settings.getConfigPath()}.`,
  });
}
