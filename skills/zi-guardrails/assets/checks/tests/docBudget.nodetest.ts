import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { countBudgetChars, DOC_BUDGETS, measureDocBudget } from '../check-doc-budget.ts';

describe('countBudgetChars', () => {
  test('忽略空白与表格对齐空格', () => {
    assert.equal(countBudgetChars('|a   |b|'), 5);
    assert.equal(countBudgetChars('|a|b|'), 5);
    assert.equal(countBudgetChars('a b\n中 文'), 4);
  });

  test('按 code point 计数', () => {
    assert.equal(countBudgetChars('🙂'), 1);
  });
});

describe('measureDocBudget', () => {
  test('未超限时 overBy 为 0', () => {
    assert.deepEqual(measureDocBudget('a b', 2), { chars: 2, limit: 2, overBy: 0 });
  });

  test('超限时给出超出量', () => {
    assert.deepEqual(measureDocBudget('abc', 2), { chars: 3, limit: 2, overBy: 1 });
  });
});

test('预算表为正整数', () => {
  for (const limit of Object.values(DOC_BUDGETS)) {
    assert.ok(Number.isInteger(limit));
    assert.ok(limit > 0);
  }
});
