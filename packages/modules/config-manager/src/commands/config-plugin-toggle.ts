import {
  CliError,
  type HeadlessOutput,
  type RawCommandInput,
  type Result,
  err,
  ok,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';

export interface PluginToggleData {
  readonly packageName: string;
  readonly enabled: boolean;
  readonly configPath: string;
}

function toggle(
  ctx: PlatformContext,
  packageName: string,
  enabled: boolean,
  verb: string,
): Result<HeadlessOutput<PluginToggleData>, CliError> {
  const res = ctx.platform.settings.toggleInstalledPlugin(packageName, enabled);
  if (res.isErr()) return err(res.error);

  return ok({
    data: {
      packageName,
      enabled,
      configPath: ctx.platform.settings.getConfigPath(),
    },
    message: `✔ Plugin "${packageName}" ${verb} em ${ctx.platform.settings.getConfigPath()}.`,
  });
}

export function executeEnable(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput<PluginToggleData>, CliError> {
  return toggle(ctx, rawInput.args['packageName'] ?? '', true, 'ativado');
}

export function executeDisable(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput<PluginToggleData>, CliError> {
  return toggle(ctx, rawInput.args['packageName'] ?? '', false, 'desativado');
}
