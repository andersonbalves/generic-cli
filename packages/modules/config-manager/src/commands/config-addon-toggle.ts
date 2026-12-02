import {
  CliError,
  type HeadlessOutput,
  type RawCommandInput,
  type Result,
  err,
  ok,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';

export interface AddonToggleData {
  readonly packageName: string;
  readonly enabled: boolean;
  readonly configPath: string;
}

function toggle(
  ctx: PlatformContext,
  packageName: string,
  enabled: boolean,
  verb: string,
): Result<HeadlessOutput<AddonToggleData>, CliError> {
  const res = ctx.platform.settings.toggleInstalledAddon(packageName, enabled);
  if (res.isErr()) return err(res.error);

  return ok({
    data: {
      packageName,
      enabled,
      configPath: ctx.platform.settings.getConfigPath(),
    },
    message: `✔ Addon "${packageName}" ${verb} em ${ctx.platform.settings.getConfigPath()}.`,
  });
}

export function executeEnable(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput<AddonToggleData>, CliError> {
  const pkg =
    typeof rawInput.args['packageName'] === 'string' ? rawInput.args['packageName'] : '';
  return toggle(ctx, pkg, true, 'ativado');
}

export function executeDisable(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput<AddonToggleData>, CliError> {
  const pkg =
    typeof rawInput.args['packageName'] === 'string' ? rawInput.args['packageName'] : '';
  return toggle(ctx, pkg, false, 'desativado');
}
