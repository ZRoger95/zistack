import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildCommand, parsePanelArgs, probeClis, runPanel } from './panel.mjs';

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'zi-panel-'));
}

function capture() {
  const chunks = [];
  return { chunks, write: (chunk) => chunks.push(String(chunk)), text: () => chunks.join('') };
}

function fakeChild({ stdout = '', stderr = '', code = 0, hang = false }) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => {
    child.killed = true;
  };
  setTimeout(() => {
    if (hang) {
      return;
    }
    if (stdout !== '') {
      child.stdout.emit('data', stdout);
    }
    if (stderr !== '') {
      child.stderr.emit('data', stderr);
    }
    child.emit('close', code);
  }, 5);
  return child;
}

describe('parsePanelArgs', () => {
  test('完整参数与默认值', () => {
    const parsed = parsePanelArgs(['--brief', 'b.md', '--out', 'out']);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.options.brief, 'b.md');
    assert.equal(parsed.options.out, 'out');
    assert.equal(parsed.options.clis, 'auto');
    assert.equal(parsed.options.timeoutSec, 600);
  });

  test('--brief 缺值、--timeoutSec 非数字、未知参数都拒绝', () => {
    assert.equal(parsePanelArgs(['--brief']).ok, false);
    assert.equal(parsePanelArgs(['--brief', 'b.md', '--out', 'o', '--timeoutSec', 'abc']).ok, false);
    assert.equal(parsePanelArgs(['--brief', 'b.md', '--out', 'o', '--bogus']).ok, false);
  });

  test('--clis 逗号分隔', () => {
    const parsed = parsePanelArgs(['--brief', 'b.md', '--out', 'o', '--clis', 'claude, codex']);
    assert.deepEqual(parsed.options.clis, ['claude', 'codex']);
  });
});

describe('probeClis', () => {
  test('成功进 available，失败进 missing', () => {
    const result = probeClis(['claude', 'codex'], {
      spawnSync: (name) => (name === 'claude' ? { status: 0 } : { status: 1 }),
    });
    assert.deepEqual(result.available, ['claude']);
    assert.equal(result.missing.length, 1);
    assert.equal(result.missing[0].name, 'codex');
  });

  test('抛异常也归入 missing', () => {
    const result = probeClis(['claude'], {
      spawnSync: () => {
        throw new Error('ENOENT');
      },
    });
    assert.deepEqual(result.available, []);
    assert.match(result.missing[0].reason, /ENOENT/u);
  });
});

describe('buildCommand', () => {
  test('三个适配项的参数精确，未知返回 null', () => {
    assert.deepEqual(buildCommand('claude', 'brief'), {
      cmd: 'claude',
      args: ['-p', 'brief', '--output-format', 'text'],
    });
    assert.deepEqual(buildCommand('codex', 'brief'), { cmd: 'codex', args: ['exec', 'brief'] });
    assert.deepEqual(buildCommand('gemini', 'brief'), { cmd: 'gemini', args: ['-p', 'brief'] });
    assert.equal(buildCommand('nope', 'brief'), null);
  });
});

describe('runPanel', () => {
  const baseOptions = (dir) => ({ brief: 'brief.md', clis: ['claude', 'codex'], out: join(dir, 'out'), timeoutSec: 5 });

  test('两路全成功：退出 0，两份 report 与 index', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'brief.md'), '同一份 brief');
    const code = await runPanel(baseOptions(dir), {
      cwd: dir,
      spawn: (cmd) => fakeChild({ stdout: `${cmd} 的报告` }),
      spawnSync: () => ({ status: 0 }),
      stderr: capture(),
      stdout: capture(),
    });

    assert.equal(code, 0);
    const out = join(dir, 'out');
    assert.equal(readFileSync(join(out, 'claude', 'report.md'), 'utf8'), 'claude 的报告');
    assert.equal(readFileSync(join(out, 'codex', 'report.md'), 'utf8'), 'codex 的报告');
    const index = readFileSync(join(out, 'index.md'), 'utf8');
    assert.match(index, /ran/u);
    assert.match(index, /brief\.md/u);
  });

  test('一路超时：退出 1，error.txt 与 dropout 标记', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'brief.md'), 'brief');
    const options = { ...baseOptions(dir), timeoutSec: 0.05 };
    const code = await runPanel(options, {
      cwd: dir,
      spawn: (cmd) => (cmd === 'claude' ? fakeChild({ stdout: 'ok' }) : fakeChild({ hang: true })),
      spawnSync: () => ({ status: 0 }),
      stderr: capture(),
      stdout: capture(),
    });

    assert.equal(code, 1);
    const out = join(dir, 'out');
    assert.equal(existsSync(join(out, 'codex', 'error.txt')), true);
    const index = readFileSync(join(out, 'index.md'), 'utf8');
    assert.match(index, /timeout/u);
    assert.match(index, /dropout/u);
  });

  test('零可用 CLI：退出 2，提示降级档③，零写入', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'brief.md'), 'brief');
    const stderr = capture();
    const code = await runPanel(baseOptions(dir), {
      cwd: dir,
      spawnSync: () => ({ status: 1 }),
      stderr,
      stdout: capture(),
    });

    assert.equal(code, 2);
    assert.match(stderr.text(), /降级档③/u);
    assert.equal(existsSync(join(dir, 'out')), false);
  });

  test('brief 不存在：退出 2，零写入', async () => {
    const dir = tempDir();
    const stderr = capture();
    const code = await runPanel(baseOptions(dir), {
      cwd: dir,
      spawnSync: () => ({ status: 0 }),
      stderr,
      stdout: capture(),
    });

    assert.equal(code, 2);
    assert.match(stderr.text(), /brief/u);
    assert.equal(existsSync(join(dir, 'out')), false);
  });
});
