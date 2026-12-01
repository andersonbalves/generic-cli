import type { LegacyPluginManifestV1 } from '@generic-cli/api';
import { runHelloCommand } from '../commands/run-hello.js';

export const communityHelloV1Manifest: LegacyPluginManifestV1 = {
  id: '@community/plugin-hello',
  name: 'Community Hello Extension',
  version: '0.5.0',
  apiVersion: 1,
  description: 'Módulo NPM externo comunitário usando apiVersion 1 depreciada.',
  legacyCommands: [
    {
      commandPath: 'hello',
      summary: 'Saudação de exemplo vinda de um módulo NPM comunitário (v1)',
      run: runHelloCommand,
    },
  ],
};
