import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { type GhRunner, parseArgs, runPrMerge } from '../pr-merge.ts';

type FakeResponse = { status?: number; stderr?: string; stdout?: string } | string;

function fakeGh(responses: Record<string, FakeResponse[]>): { calls: string[][]; gh: GhRunner } {
  const calls: string[][] = [];
  const queues = new Map(Object.entries(responses).map(([key, value]) => [key, [...value]]));
  const gh: GhRunner = (args) => {
    calls.push(args);
    const key = args[0] === '--version' ? 'version' : args.slice(0, 3).join(' ');
    const queue = queues.get(key);
    if (queue === undefined || queue.length === 0) {
      return { status: 1, stderr: `unexpected gh call: ${args.join(' ')}`, stdout: '' };
    }
    const item = queue.length > 1 ? (queue.shift() ?? queue[0]) : queue[0];
    if (typeof item === 'string') {
      return { status: 0, stderr: '', stdout: item };
    }
    return { status: item.status ?? 0, stderr: item.stderr ?? '', stdout: item.stdout ?? '' };
  };
  return { calls, gh };
}

const VERSION_OK = 'gh version 2.106.0 (2025-10-01)';
const AUTH_OK = 'Logged in to github.com account tester';
const REPO_OK = JSON.stringify({ nameWithOwner: 'owner/repo', defaultBranchRef: { name: 'master' } });

function viewPayload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    state: 'OPEN',
    baseRefName: 'master',
    mergeCommit: null,
    ...overrides,
  });
}

function run(argv: string[], gh: GhRunner, overrides: Record<string, unknown> = {}) {
  const logs: string[] = [];
  const promise = runPrMerge(argv, {
    gh,
    log: (line) => logs.push(line),
    now: () => 0,
    pollIntervalMs: 1,
    sleep: () => Promise.resolve(),
    timeoutMs: 1000,
    ...overrides,
  });
  return { logs, promise };
}

function baseResponses(extra: Record<string, FakeResponse[]> = {}) {
  return {
    version: [VERSION_OK],
    'auth status': [AUTH_OK],
    'repo view --json': [REPO_OK],
    'api repos/owner/repo --jq': ['true'],
    ...extra,
  };
}

describe('parseArgs', () => {
  test('缺省 PR 号报错', () => {
    assert.deepEqual(parseArgs([]), { ok: false, error: '缺少 PR 号' });
  });

  test('非正整数报错', () => {
    assert.deepEqual(parseArgs(['abc']), { ok: false, error: 'PR 号必须是正整数：abc' });
    assert.deepEqual(parseArgs(['0']), { ok: false, error: 'PR 号必须是正整数：0' });
    assert.deepEqual(parseArgs(['-3']), { ok: false, error: 'PR 号必须是正整数：-3' });
  });

  test('多余参数一律视为未识别', () => {
    assert.deepEqual(parseArgs(['6', '--now']), { ok: false, error: '未识别参数：--now' });
    assert.deepEqual(parseArgs(['6', '--subject']), { ok: false, error: '未识别参数：--subject' });
  });

  test('合法输入返回 PR 号', () => {
    assert.deepEqual(parseArgs(['6']), { ok: true, prNumber: 6 });
  });
});

describe('runPrMerge', () => {
  test('缺参数直接退出 1 且不调用 gh', async () => {
    const { calls, gh } = fakeGh({});
    const { logs, promise } = run([], gh);
    assert.equal(await promise, 1);
    assert.equal(calls.length, 0);
    assert.match(logs.join('\n'), /用法/u);
  });

  test('gh 版本过低退出 1 且不合并', async () => {
    const { calls, gh } = fakeGh({ version: ['gh version 2.10.0 (2023-01-01)'] });
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 1);
    assert.equal(calls.some((args) => args.includes('merge')), false);
    assert.match(logs.join('\n'), /版本/u);
  });

  test('未登录退出 1 且不合并', async () => {
    const { calls, gh } = fakeGh({
      version: [VERSION_OK],
      'auth status': [{ status: 1, stderr: 'not logged in' }],
    });
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 1);
    assert.equal(calls.some((args) => args.includes('merge')), false);
    assert.match(logs.join('\n'), /gh auth login/u);
  });

  test('未开启 auto-merge 时退出 1 并提示 Settings', async () => {
    const { calls, gh } = fakeGh(
      baseResponses({
        'api repos/owner/repo --jq': ['false'],
        'pr view 6': [viewPayload()],
      }),
    );
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 1);
    assert.equal(calls.some((args) => args.includes('merge')), false);
    assert.match(logs.join('\n'), /Settings/u);
    assert.match(logs.join('\n'), /Allow auto-merge/u);
  });

  test('auto-merge 读取失败只警告并继续', async () => {
    const { gh } = fakeGh(
      baseResponses({
        'api repos/owner/repo --jq': [{ status: 1, stderr: 'offline' }],
        'pr view 6': [viewPayload({ state: 'MERGED', mergeCommit: { oid: 'abc123' } })],
      }),
    );
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 0);
    assert.match(logs.join('\n'), /警告/u);
    assert.match(logs.join('\n'), /已合并 PR #6：abc123/u);
  });

  test('PR 已合并退出 0 且不重复合并', async () => {
    const { calls, gh } = fakeGh(
      baseResponses({
        'pr view 6': [viewPayload({ state: 'MERGED', mergeCommit: { oid: 'abc123' } })],
      }),
    );
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 0);
    assert.equal(calls.some((args) => args.includes('merge')), false);
    assert.match(logs.join('\n'), /已合并 PR #6：abc123/u);
  });

  test('PR 非 OPEN 退出 1 且不合并', async () => {
    const { calls, gh } = fakeGh(baseResponses({ 'pr view 6': [viewPayload({ state: 'CLOSED' })] }));
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 1);
    assert.equal(calls.some((args) => args.includes('merge')), false);
    assert.match(logs.join('\n'), /CLOSED/u);
  });

  test('目标分支非默认分支退出 1 且不合并', async () => {
    const { calls, gh } = fakeGh(baseResponses({ 'pr view 6': [viewPayload({ baseRefName: 'develop' })] }));
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 1);
    assert.equal(calls.some((args) => args.includes('merge')), false);
    assert.match(logs.join('\n'), /master/u);
  });

  test('启用自动合并失败退出 1 且不轮询', async () => {
    const { calls, gh } = fakeGh(
      baseResponses({
        'pr view 6': [viewPayload()],
        'pr merge 6': [{ status: 1, stderr: 'Auto-merge is not allowed for this repository' }],
      }),
    );
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 1);
    assert.match(logs.join('\n'), /Auto-merge is not allowed/u);
    assert.equal(calls.filter((args) => args.slice(0, 3).join(' ') === 'pr view 6').length, 1);
  });

  test('合并时不传标题与正文，合并完成后退出 0', async () => {
    const { calls, gh } = fakeGh(
      baseResponses({
        'pr view 6': [viewPayload(), viewPayload({ state: 'MERGED', mergeCommit: { oid: 'abc123' } })],
        'pr merge 6': [''],
      }),
    );
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 0);
    const mergeCall = calls.find((args) => args.includes('merge'));
    assert.deepEqual(mergeCall, ['pr', 'merge', '6', '--squash', '--auto']);
    assert.match(logs.join('\n'), /已合并 PR #6：abc123/u);
    assert.match(logs.join('\n'), /git switch master/u);
  });

  test('轮询期间 PR 被关闭退出 1', async () => {
    const { gh } = fakeGh(
      baseResponses({
        'pr view 6': [viewPayload(), viewPayload({ state: 'CLOSED' })],
        'pr merge 6': [''],
      }),
    );
    const { promise, logs } = run(['6'], gh);
    assert.equal(await promise, 1);
    assert.match(logs.join('\n'), /未合并/u);
  });

  test('等待超时退出 1 且提示自动合并仍启用', async () => {
    const { calls, gh } = fakeGh(
      baseResponses({
        'pr view 6': [viewPayload()],
        'pr merge 6': [''],
      }),
    );
    let clock = 0;
    const { promise, logs } = run(['6'], gh, {
      now: () => {
        clock += 600000;
        return clock;
      },
    });
    assert.equal(await promise, 1);
    assert.equal(calls.filter((args) => args.includes('merge')).length, 1);
    assert.match(logs.join('\n'), /自动合并保持启用/u);
  });
});
