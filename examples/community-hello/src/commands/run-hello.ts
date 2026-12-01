import { type HeadlessHandler, ok } from '@generic-cli/api';

export const runHelloCommand: HeadlessHandler = (ctx) => {
  ctx.telemetry.track('community.hello_invoked', { apiVersion: 1 });
  return ok({
    data: {
      pluginId: ctx.pluginId,
      trustTier: ctx.trustTier,
      greeting: 'Olá a partir de um módulo NPM comunitário desacoplado!',
    },
    message: `👋 Olá! Executado via ${ctx.pluginId} (trustTier=${ctx.trustTier}, adaptado de apiVersion 1 → 2).`,
  });
};
