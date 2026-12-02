import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTestContext } from '@generic-cli/api/testing';
import type { PluginContext } from '@generic-cli/api';
import {
  type CatalogEntry,
  type PlatformContext,
  definePlatformModule,
} from '../index.js';

describe('@generic-cli/platform-api privileged contracts', () => {
  it('defines a platform module manifest and attaches privileged ports to a context', () => {
    const module = definePlatformModule({
      id: '@generic-cli/plugin-manager',
      name: 'CLI Plugin Platform Manager',
      version: '1.0.0',
      apiVersion: 3,
      description: 'Gerencia cli-plugins',
      commands: [],
    });
    assert.equal(module.apiVersion, 3);

    const entry: CatalogEntry = {
      packageName: '@generic-cli/plugin-skills',
      label: 'SkillFlow',
      category: 'SkillFlow',
      builtin: true,
      preinstalled: true,
    };
    assert.equal(entry.builtin, true);

    // PlatformContext extends PluginContext structurally: any plugin context is a
    // valid base; module code adds `moduleId` + the privileged `platform` ports.
    const base = createTestContext({ pluginId: '@generic-cli/plugin-manager' });
    const platformCtx: PluginContext = base; // upcast must typecheck
    const full: PlatformContext = {
      ...base,
      moduleId: base.pluginId,
      platform: {
        plugins: {} as PlatformContext['platform']['plugins'],
        settings: {} as PlatformContext['platform']['settings'],
        catalog: [entry],
      },
    };
    assert.equal(full.moduleId, full.pluginId);
    assert.equal(full.platform.catalog[0]?.packageName, entry.packageName);
    assert.equal(platformCtx.pluginId, '@generic-cli/plugin-manager');
  });
});
