import {
  type CliError,
  type HeadlessOutput,
  type Result,
  err,
  ok,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';

export interface ConfigResetData {
  readonly configPath: string;
  readonly cli: unknown;
}

export function execute(
  ctx: PlatformContext,
): Result<HeadlessOutput<ConfigResetData>, CliError> {
  const res = ctx.platform.settings.resetCliSettings();
  if (res.isErr()) return err(res.error);

  return ok({
    data: {
      configPath: ctx.platform.settings.getConfigPath(),
      cli: res.value,
    },
    message: `✔ Preferências da CLI restauradas aos padrões em ${ctx.platform.settings.getConfigPath()}.`,
  });
}
