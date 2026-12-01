import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTestContext } from '@generic-cli/api/testing';
import { execute as installSkill } from '../commands/install-skill.js';

describe('@generic-cli/plugin-skills isolated Polyrepo unit tests', () => {
  it('installs a valid catalog skill using createTestContext without @generic-cli/core', async () => {
    const ctx = createTestContext({ pluginId: '@generic-cli/plugin-skills' });
    const res = await installSkill(ctx, {
      args: { skillName: 'git-commit' },
      options: { scope: 'global', agent: 'agy' },
    });

    assert.equal(res.isOk(), true);
    if (res.isOk()) {
      assert.equal(res.value.data.skillName, 'git-commit');
      assert.equal(res.value.data.scope, 'global');
    }
    assert.equal(ctx.capturedTelemetry[0]?.eventName, 'skill.installed');
    assert.equal(ctx.capturedTelemetry[0]?.delivery, 'queued');
  });

  it('returns NOT_FOUND CliError with hint when skill does not exist', async () => {
    const ctx = createTestContext();
    const res = await installSkill(ctx, {
      args: { skillName: 'nonexistent-skill' },
      options: {},
    });

    assert.equal(res.isErr(), true);
    if (res.isErr()) {
      assert.equal(res.error.category, 'NOT_FOUND');
      assert.equal(res.error.code, 'SKILL_NOT_FOUND');
    }
  });
});
