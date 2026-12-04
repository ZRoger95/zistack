import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { probeSemi, probeSemiFromSources } from './style-probe.mjs';

function lines(count, suffix) {
  return Array.from({ length: count }, (_, index) => `const v${index} = ${index}${suffix}`).join('\n');
}

describe('probeSemiFromSources', () => {
  test('无分号 60 行判定 false', () => {
    const result = probeSemiFromSources([lines(60, '')]);
    assert.equal(result.decided, true);
    assert.equal(result.semi, false);
    assert.equal(result.total, 60);
    assert.equal(result.withSemi, 0);
  });

  test('全分号 60 行判定 true', () => {
    const result = probeSemiFromSources([lines(60, ';')]);
    assert.equal(result.decided, true);
    assert.equal(result.semi, true);
    assert.equal(result.withSemi, 60);
  });

  test('样本不足 50 行不判定，保持默认 true', () => {
    const result = probeSemiFromSources([lines(40, '')]);
    assert.equal(result.decided, false);
    assert.equal(result.semi, false);
  });

  test('混合比例落在中间不判定', () => {
    const source = [lines(30, ';'), lines(30, '')].join('\n');
    const result = probeSemiFromSources([source]);
    assert.equal(result.decided, false);
  });

  test('空行、注释行、纯括号行不计入样本', () => {
    const source = ['// 注释', '', '{', '}', ...Array.from({ length: 55 }, (_, i) => `const v${i} = ${i};`)].join('\n');
    const result = probeSemiFromSources([source]);
    assert.equal(result.total, 55);
    assert.equal(result.decided, true);
  });
});

describe('probeSemi', () => {
  test('没有 src 时不判定', () => {
    const result = probeSemi(mkdtempSync(join(tmpdir(), 'zi-style-')));
    assert.equal(result.decided, false);
    assert.equal(result.total, 0);
  });

  test('读 src 下的 ts 与 vue', () => {
    const root = mkdtempSync(join(tmpdir(), 'zi-style-'));
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'a.ts'), lines(30, ''));
    writeFileSync(join(root, 'src', 'B.vue'), ['<script setup>', lines(30, ''), '</script>'].join('\n'));

    const result = probeSemi(root);

    assert.equal(result.total, 62);
    assert.equal(result.decided, true);
    assert.equal(result.semi, false);
  });
});
