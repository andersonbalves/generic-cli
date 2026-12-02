import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTestContext } from '@generic-cli/api/testing';
import type { AddonContext } from '@generic-cli/api';
import {
  type CatalogEntry,
  type PlatformContext,
  definePlatformModule,
} from '../index.js';

describe('@generic-cli/platform-api privileged contracts', () => {
  it('defines a platform module manifest and attaches privileged ports to a context', () => {
    const module = definePlatformModule({
      id: '@generic-cli/addon-manager',
      name: 'CLI Addon Platform Manager',
      version: '1.0.0',
      apiVersion: 3,
      description: 'Gerencia addons',
      commands: [],
    });
    assert.equal(module.apiVersion, 3);

    const entry: CatalogEntry = {
      packageName: '@generic-cli/addon-skills',
      label: 'SkillFlow',
      category: 'SkillFlow',
      builtin: true,
      preinstalled: true,
    };
    assert.equal(entry.builtin, true);

    // PlatformContext extends AddonContext structurally: any addon context is a
    // valid base; module code adds `moduleId` + the privileged `platform` ports.
    const base = createTestContext({ addonId: '@generic-cli/addon-manager' });
    const platformCtx: AddonContext = base; // upcast must typecheck
    const full: PlatformContext = {
      ...base,
      moduleId: base.addonId,
      platform: {
        addons: {} as PlatformContext['platform']['addons'],
        settings: {} as PlatformContext['platform']['settings'],
        catalog: [entry],
      },
    };
    assert.equal(full.moduleId, full.addonId);
    assert.equal(full.platform.catalog[0]?.packageName, entry.packageName);
    assert.equal(platformCtx.addonId, '@generic-cli/addon-manager');
  });
});
