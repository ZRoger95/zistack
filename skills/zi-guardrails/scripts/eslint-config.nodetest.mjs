import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function severity(config, name) {
  const value = config.rules[name];
  if (value === undefined) {
    return undefined;
  }
  return Array.isArray(value) ? value[0] : value;
}

describe('根 eslint 配置', () => {
  test('覆盖资产文件，且不把源码注释规则套到资产上', async () => {
    const eslint = new ESLint({ cwd: ROOT, overrideConfigFile: join(ROOT, 'eslint.config.ts') });
    const config = await eslint.calculateConfigForFile('skills/zi-guardrails/assets/checks/pr-merge.ts');

    assert.ok(Object.keys(config.rules).length > 0, '资产文件必须命中规则');
    assert.equal(config.rules['source-comments/no-comments'], undefined, '资产里的解释性注释不能被禁止');
    assert.equal(severity(config, 'no-console'), 0, '资产是 CLI，console 必须放行');
  });

  test('assets 之外的文件不在自检范围', async () => {
    const eslint = new ESLint({ cwd: ROOT, overrideConfigFile: join(ROOT, 'eslint.config.ts') });
    const config = await eslint.calculateConfigForFile('docs/superpowers/specs/2026-12-04-zistack-first-run-fixes.md');

    assert.equal(config === undefined || Object.keys(config.rules).length === 0, true);
  });
});
