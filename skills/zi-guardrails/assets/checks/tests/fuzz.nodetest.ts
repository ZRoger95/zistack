import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { buildFuzzReport, type FuzzVitestReport } from '../../fuzz/fuzz-report.ts';
import { fuzzRuns, resolveFuzzParams } from '../../fuzz/fuzz-params.ts';

const baseInput = {
  generatedAt: '2026-11-25T03:00:00.000Z',
  multiplier: 20,
  seed: 12_345,
};

function reportWith(failed: boolean): FuzzVitestReport {
  return {
    numFailedTests: failed ? 1 : 0,
    numPassedTests: failed ? 1 : 2,
    numTotalTests: 2,
    testResults: [
      {
        assertionResults: [
          {
            failureMessages: failed ? ['Property failed after 37 tests\n{ seed: 12345, path: "36:2:1" }'] : [],
            fullName: '不变量示例',
            status: failed ? 'failed' : 'passed',
          },
          { failureMessages: [], fullName: '幂等示例', status: 'passed' },
        ],
        name: 'tests/example.property.test.ts',
      },
    ],
  };
}

describe('resolveFuzzParams', () => {
  test('未设置时倍数默认 1、seed 未定义', () => {
    assert.deepEqual(resolveFuzzParams(undefined, undefined), { multiplier: 1, seed: undefined });
  });

  test('空字符串按未设置处理', () => {
    assert.deepEqual(resolveFuzzParams('', ''), { multiplier: 1, seed: undefined });
  });

  test('合法值原样解析', () => {
    assert.deepEqual(resolveFuzzParams('20', '12345'), { multiplier: 20, seed: 12_345 });
  });

  test('seed 允许 0', () => {
    assert.deepEqual(resolveFuzzParams('2', '0'), { multiplier: 2, seed: 0 });
  });

  test('倍数与 seed 的非法值报错', () => {
    assert.throws(() => resolveFuzzParams('0', undefined), /FUZZ_RUNS_MULTIPLIER/u);
    assert.throws(() => resolveFuzzParams('1.5', undefined), /FUZZ_RUNS_MULTIPLIER/u);
    assert.throws(() => resolveFuzzParams(undefined, '-1'), /FUZZ_SEED/u);
    assert.throws(() => resolveFuzzParams(undefined, 'abc'), /FUZZ_SEED/u);
  });
});

describe('fuzzRuns', () => {
  test('内环未设置倍数时保持原值', () => {
    assert.equal(fuzzRuns(500), 500);
  });
});

describe('buildFuzzReport', () => {
  test('成功报告含 seed、倍数、统计与重放命令', () => {
    const markdown = buildFuzzReport({ ...baseInput, report: reportWith(false) });
    assert.match(markdown, /seed: 12345/u);
    assert.match(markdown, /轮数倍数: 20/u);
    assert.match(markdown, /2\/2/u);
    assert.match(markdown, /FUZZ_SEED=12345 FUZZ_MULTIPLIER=20 npm run fuzz/u);
    assert.match(markdown, /\$env:FUZZ_SEED='12345'/u);
  });

  test('失败报告含失败明细与收缩反例', () => {
    const markdown = buildFuzzReport({ ...baseInput, report: reportWith(true) });
    assert.match(markdown, /1\/2/u);
    assert.match(markdown, /失败明细/u);
    assert.match(markdown, /tests\/example\.property\.test\.ts > 不变量示例/u);
    assert.match(markdown, /Property failed/u);
  });

  test('JSON 报告缺失时仍记录 seed 并说明原因', () => {
    const markdown = buildFuzzReport({ ...baseInput, report: undefined });
    assert.match(markdown, /seed: 12345/u);
    assert.match(markdown, /缺失/u);
  });

  test('失败原文含代码围栏时升级围栏', () => {
    const report = reportWith(true);
    report.testResults[0].assertionResults[0].failureMessages = ['Counterexample: ["```"]'];
    const markdown = buildFuzzReport({ ...baseInput, report });
    assert.match(markdown, /````/u);
  });
});
