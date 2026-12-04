import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { countCodeComments, countCssComments, scanComments } from './comment-scan.mjs';

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'zi-scan-'));
}

describe('countCodeComments', () => {
  test('普通行注释计入', () => {
    const source = ['// 第一条', 'const a = 1;', '// 第二条', 'export const b = a;'].join('\n');
    assert.equal(countCodeComments(source), 2);
  });

  test('字符串、模板、正则里的注释样式不计入', () => {
    const source = [
      "const u = 'http://a';",
      'const t = `/* not a comment */`;',
      'const re = /https?:\\/\\//;',
      'export const all = [u, t, re];',
    ].join('\n');
    assert.equal(countCodeComments(source), 0);
  });

  test('eslint 指令与 triple-slash 不计入', () => {
    const source = [
      '// eslint-disable-next-line',
      '/// <reference types="vite/client" />',
      '/* eslint-disable */',
      '// 真注释一',
      'const x = 1;',
      '// 真注释二',
      'export const y = x;',
    ].join('\n');
    assert.equal(countCodeComments(source), 2);
  });

  test('模板插值里的注释计入，模板文本不计入', () => {
    const source = ['const t = `a ${(() => {', '  // 插值里的注释', '  return 1;', '})()} b`;'].join('\n');
    assert.equal(countCodeComments(source), 1);
  });

  test('块注释计入', () => {
    const source = ['/*', ' * 说明', ' */', 'export const a = 1;'].join('\n');
    assert.equal(countCodeComments(source), 1);
  });
});

describe('countCssComments', () => {
  test('块注释计入，引号里的不计入', () => {
    const source = ['/* 真注释 */', '.a { content: "/* fake */"; }', '.b { color: red; }'].join('\n');
    assert.equal(countCssComments(source), 1);
  });
});

describe('scanComments', () => {
  test('域锁在规则覆盖范围：vue 与 mjs 都不进计数', () => {
    const root = tempDir();
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(
      join(root, 'src', 'Pick.vue'),
      ['<script setup lang="ts">', '// vue 里的注释一', '// vue 里的注释二', 'const a = 1', '</script>'].join('\n'),
    );
    writeFileSync(join(root, 'src', 'legacy.mjs'), ['// mjs 里的注释一', '// mjs 里的注释二', 'export const a = 1;'].join('\n'));
    writeFileSync(join(root, 'src', 'ok.ts'), ['// ts 里的注释', 'export const a = 1;'].join('\n'));

    const result = scanComments(root);

    assert.equal(result.sourceComments, 1);
    assert.deepEqual(
      result.uncovered.find((item) => item.ext === '.vue'),
      { ext: '.vue', count: 1 },
    );
    assert.deepEqual(
      result.uncovered.find((item) => item.ext === '.svelte'),
      { ext: '.svelte', count: 0 },
    );
  });

  test('css 单独计数，且不扫 src 之外', () => {
    const root = tempDir();
    mkdirSync(join(root, 'src'), { recursive: true });
    mkdirSync(join(root, 'public'), { recursive: true });
    writeFileSync(join(root, 'src', 'a.css'), '/* 一条 */\n.x { color: red; }\n');
    writeFileSync(join(root, 'public', 'b.css'), '/* 不该计入 */\n');

    const result = scanComments(root);

    assert.equal(result.cssComments, 1);
  });

  test('没有 src 时全为 0', () => {
    const result = scanComments(tempDir());
    assert.equal(result.sourceComments, 0);
    assert.equal(result.cssComments, 0);
  });
});
