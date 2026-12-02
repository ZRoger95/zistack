import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { findCssComments } from '../check-css-comments.ts';

describe('findCssComments', () => {
  test('找到块注释', () => {
    assert.deepEqual(findCssComments('a { color: red; /* explain */ }'), [{ offset: 16 }]);
  });

  test('字符串与转义引号里的注释分隔符不算', () => {
    assert.deepEqual(findCssComments('a::before { content: "/* text */"; } b::after { content: "\\"/* text */"; }'), []);
  });
});
