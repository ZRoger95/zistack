import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Linter } from 'eslint';

import noSourceComments from '../no-source-comments-rule.ts';

const linter = new Linter();
const config = {
  plugins: { 'source-comments': { rules: { 'no-comments': noSourceComments } } },
  rules: { 'source-comments/no-comments': 'error' },
  languageOptions: { ecmaVersion: 'latest' as const, sourceType: 'module' as const },
  linterOptions: { reportUnusedDisableDirectives: 'off' as const },
};

function messages(code: string) {
  return linter.verify(code, config);
}

describe('no-source-comments', () => {
  test('普通行注释被拦', () => {
    assert.equal(messages('// explanation\nconst value = 1;')[0]?.message, '普通源码注释请移入文档。');
  });

  test('块注释被拦', () => {
    assert.equal(messages('/** explanation */\nfunction value() {}')[0]?.message, '普通源码注释请移入文档。');
  });

  test('eslint 指令注释放过', () => {
    assert.deepEqual(messages('/* eslint-disable no-alert -- required by this boundary */\nalert(value);'), []);
  });

  test('三斜线引用放过', () => {
    assert.deepEqual(messages('/// <reference types="vite/client" />\nconst value = 1;'), []);
  });

  test('字符串里的注释分隔符不算注释', () => {
    assert.deepEqual(messages('const example = "/* not a comment */";'), []);
  });
});
