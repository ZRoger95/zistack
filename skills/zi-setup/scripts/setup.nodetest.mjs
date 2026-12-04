import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readBinding, writeBinding } from './lib/binding.mjs';
import { detectHarness } from './lib/detect-harness.mjs';
import { installSkills } from './lib/install.mjs';
import { runSetup, DEFAULT_SKILLS } from './setup.mjs';

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function tempDir(prefix = 'zi-setup-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

function capture() {
  const chunks = [];
  return { chunks, write: (chunk) => chunks.push(String(chunk)), text: () => chunks.join('') };
}

function makeRepo(names) {
  const repo = tempDir('zi-repo-');
  mkdirSync(join(repo, 'skills'));
  for (const name of names) {
    mkdirSync(join(repo, 'skills', name));
    writeFileSync(join(repo, 'skills', name, 'SKILL.md'), `# ${name}\n`);
  }
  return repo;
}

const CURSOR = {
  canSelectModel: true,
  headlessClis: [],
  name: 'cursor',
  scheduler: 'native',
  subagentTool: 'Task',
};

const PRINCIPLE_NAMES = [
  'principle-laziness-protocol',
  'principle-foundational-thinking',
  'principle-redesign-from-first-principles',
  'principle-attack-the-premise',
  'principle-subtract-before-you-add',
  'principle-minimize-reader-load',
  'principle-model-the-domain',
  'principle-migrate-callers-then-delete-legacy-apis',
  'principle-separate-before-serializing-shared-state',
  'principle-prove-it-works',
  'principle-fix-root-causes',
  'principle-sequence-verifiable-units',
  'principle-test-behavior-not-implementation',
  'principle-guard-the-context-window',
  'principle-build-the-lever',
  'principle-encode-lessons-in-structure',
];

describe('detectHarness', () => {
  test('工具标记优先识别 doubao', () => {
    assert.equal(detectHarness({ tools: ['doubao_browser'] }).name, 'doubao');
  });

  test('只有 .cursor 目录识别为 cursor', () => {
    assert.equal(detectHarness({ dirs: ['.cursor'] }).name, 'cursor');
  });

  test('只有 .claude 目录识别为 claude-code', () => {
    const info = detectHarness({ dirs: ['.claude'] });
    assert.equal(info.name, 'claude-code');
    assert.equal(info.subagentTool, 'Agent');
    assert.deepEqual(info.headlessClis, ['claude']);
    assert.equal(info.scheduler, 'local-script');
  });

  test('cursor 保留子代理与选模型能力，调度退本地脚本', () => {
    const info = detectHarness({ dirs: ['.cursor'] });
    assert.equal(info.subagentTool, 'Task');
    assert.equal(info.canSelectModel, true);
    assert.equal(info.scheduler, 'local-script');
  });

  test('doubao 暴露多代理入口，未验证项给保守值', () => {
    assert.equal(detectHarness({ markers: ['doubao'] }).subagentTool, 'create_agent');
    const qoder = detectHarness({ markers: ['qoder'] });
    assert.equal(qoder.subagentTool, null);
    assert.equal(qoder.canSelectModel, false);
    assert.equal(qoder.scheduler, 'local-script');
  });

  test('空环境返回 unknown 不抛异常', () => {
    assert.equal(detectHarness({}).name, 'unknown');
  });
});

describe('binding', () => {
  test('只写当前 harness，其余绑定内容与 mtime 不变', () => {
    const root = tempDir();
    const cursorPath = writeBinding(root, CURSOR, new Date('2026-12-01T00:00:00.000Z'));
    const before = { content: readFileSync(cursorPath, 'utf8'), mtime: statSync(cursorPath).mtimeMs };

    writeBinding(root, detectHarness({ markers: ['doubao'] }), new Date('2026-12-02T00:00:00.000Z'));

    assert.equal(readFileSync(cursorPath, 'utf8'), before.content);
    assert.equal(statSync(cursorPath).mtimeMs, before.mtime);
    assert.equal(existsSync(join(root, '.agents', 'bindings', 'doubao.md')), true);
  });

  test('readBinding 读回字段且 detected-at 为 ISO', () => {
    const root = tempDir();
    writeBinding(root, CURSOR, new Date('2026-12-01T00:00:00.000Z'));
    const binding = readBinding(root, 'cursor', new Date('2026-12-02T00:00:00.000Z'));
    assert.equal(binding.name, 'cursor');
    assert.equal(binding.subagentTool, 'Task');
    assert.equal(binding.canSelectModel, true);
    assert.deepEqual(binding.headlessClis, []);
    assert.equal(binding.scheduler, 'native');
    assert.equal(binding.capabilitySource, 'assumed');
    assert.match(binding.detectedAt, /^2026-12-01T00:00:00\.000Z$/u);
  });

  test('过期绑定返回 null', () => {
    const root = tempDir();
    writeBinding(root, CURSOR, new Date('2026-01-01T00:00:00.000Z'));
    assert.equal(readBinding(root, 'cursor', new Date('2026-12-01T00:00:00.000Z')), null);
  });
});

describe('installSkills', () => {
  test('链接到 .agents/skills 且内容同源', () => {
    const repo = makeRepo(['demo']);
    const target = tempDir();
    const result = installSkills(repo, target, ['demo']);
    assert.equal(result.failed.length, 0);
    assert.equal(result.linked.length, 1);
    assert.equal(readFileSync(join(target, '.agents', 'skills', 'demo', 'SKILL.md'), 'utf8'), '# demo\n');
  });

  test('链接失败回退复制并标记 copied', () => {
    const repo = makeRepo(['demo']);
    const target = tempDir();
    const result = installSkills(repo, target, ['demo'], {
      link: () => {
        throw new Error('EPERM');
      },
    });
    assert.equal(result.copied.length, 1);
    assert.match(result.copied[0].reason, /EPERM/u);
    assert.equal(existsSync(join(target, '.agents', 'skills', 'demo', 'SKILL.md')), true);
  });

  test('额外路径同时挂载', () => {
    const repo = makeRepo(['demo']);
    const target = tempDir();
    installSkills(repo, target, ['demo'], { extraDirs: ['.cursor/skills'] });
    assert.equal(existsSync(join(target, '.cursor', 'skills', 'demo', 'SKILL.md')), true);
  });
});

describe('runSetup', () => {
  test('--audit 零写入', async () => {
    const repo = makeRepo(DEFAULT_SKILLS);
    const target = tempDir();
    const stdout = capture();
    const code = await runSetup(['--target', target, '--audit'], {
      cwd: target,
      detectHarness: () => CURSOR,
      repoRoot: repo,
      stderr: capture(),
      stdout,
    });
    assert.equal(code, 0);
    assert.deepEqual(readdirSync(target), []);
    assert.match(stdout.text(), /cursor/u);
  });

  test('安装成功写入绑定与技能，返回 0', async () => {
    const repo = makeRepo(DEFAULT_SKILLS);
    const target = tempDir();
    const code = await runSetup(['--target', target], {
      cwd: target,
      detectHarness: () => CURSOR,
      env: { dirs: ['.cursor'] },
      repoRoot: repo,
      stderr: capture(),
      stdout: capture(),
    });
    assert.equal(code, 0);
    assert.equal(existsSync(join(target, '.agents', 'bindings', 'cursor.md')), true);
    assert.equal(existsSync(join(target, '.agents', 'skills', 'zi-guardrails', 'SKILL.md')), true);
    assert.equal(existsSync(join(target, '.cursor', 'skills', 'zi-guardrails', 'SKILL.md')), true);
    assert.equal(readBinding(target, 'cursor').capabilitySource, 'probed');
  });

  test('--harness 覆盖自动探测并写 user 来源', async () => {
    const repo = makeRepo(DEFAULT_SKILLS);
    const target = tempDir();
    const stdout = capture();
    const code = await runSetup(['--target', target, '--harness', 'doubao'], {
      cwd: target,
      repoRoot: repo,
      stderr: capture(),
      stdout,
    });
    assert.equal(code, 0);
    assert.equal(existsSync(join(target, '.agents', 'bindings', 'doubao.md')), true);
    assert.equal(readBinding(target, 'doubao').capabilitySource, 'user');
    assert.match(stdout.text(), /能力来源：user/u);
  });

  test('ZISTACK_HARNESS 环境变量作为覆盖入口', async () => {
    const repo = makeRepo(DEFAULT_SKILLS);
    const target = tempDir();
    process.env.ZISTACK_HARNESS = 'cursor';
    try {
      const code = await runSetup(['--target', target], {
        cwd: target,
        repoRoot: repo,
        stderr: capture(),
        stdout: capture(),
      });
      assert.equal(code, 0);
      assert.equal(existsSync(join(target, '.agents', 'bindings', 'cursor.md')), true);
    } finally {
      delete process.env.ZISTACK_HARNESS;
    }
  });

  test('未知 harness 取值拒绝', async () => {
    const target = tempDir();
    const code = await runSetup(['--target', target, '--harness', 'nope'], {
      cwd: target,
      repoRoot: makeRepo(['zi-guardrails']),
      stderr: capture(),
      stdout: capture(),
    });
    assert.equal(code, 2);
  });

  test('自动探测落 unknown 时提示手动指定', async () => {
    const repo = makeRepo(DEFAULT_SKILLS);
    const target = tempDir();
    const stdout = capture();
    const code = await runSetup(['--target', target, '--audit'], {
      cwd: target,
      detectHarness: () => ({ ...CURSOR, name: 'unknown' }),
      env: {},
      repoRoot: repo,
      stderr: capture(),
      stdout,
    });
    assert.equal(code, 2);
    assert.match(stdout.text(), /--harness/u);
    assert.match(stdout.text(), /能力来源：assumed/u);
    assert.match(stdout.text(), /不写绑定文件/u);
  });

  test('unknown 安装只链接技能，不落占位绑定', async () => {
    const repo = makeRepo(DEFAULT_SKILLS);
    const target = tempDir();
    const stdout = capture();
    const code = await runSetup(['--target', target], {
      cwd: target,
      detectHarness: () => ({ ...CURSOR, name: 'unknown' }),
      env: {},
      repoRoot: repo,
      stderr: capture(),
      stdout,
    });
    assert.equal(code, 2);
    assert.equal(existsSync(join(target, '.agents', 'bindings', 'unknown.md')), false);
    assert.equal(existsSync(join(target, '.agents', 'skills', 'zi-guardrails', 'SKILL.md')), true);
    assert.match(stdout.text(), /绑定文件：未写入/u);
  });

  test('unknown 安装清理历史占位绑定', async () => {
    const repo = makeRepo(DEFAULT_SKILLS);
    const target = tempDir();
    const stale = join(target, '.agents', 'bindings', 'unknown.md');
    mkdirSync(dirname(stale), { recursive: true });
    writeFileSync(stale, '# unknown\n');
    const stdout = capture();
    const code = await runSetup(['--target', target], {
      cwd: target,
      detectHarness: () => ({ ...CURSOR, name: 'unknown' }),
      env: {},
      repoRoot: repo,
      stderr: capture(),
      stdout,
    });
    assert.equal(code, 2);
    assert.equal(existsSync(stale), false);
    assert.match(stdout.text(), /已清理历史占位绑定/u);
  });

  test('安装失败返回 1', async () => {
    const repo = makeRepo(['zi-guardrails']);
    const target = tempDir();
    const code = await runSetup(['--target', target], {
      cwd: target,
      detectHarness: () => CURSOR,
      install: () => ({ copied: [], failed: [{ name: 'zi-guardrails', reason: 'boom' }], linked: [] }),
      repoRoot: repo,
      stderr: capture(),
      stdout: capture(),
    });
    assert.equal(code, 1);
  });

  test('非技能仓库返回 2', async () => {
    const target = tempDir();
    const code = await runSetup(['--target', target], {
      cwd: target,
      detectHarness: () => CURSOR,
      repoRoot: tempDir(),
      stderr: capture(),
      stdout: capture(),
    });
    assert.equal(code, 2);
  });

  test('默认清单含 22 项 B 期技能', async () => {
    assert.equal(DEFAULT_SKILLS.length, 22);
    const repo = makeRepo(DEFAULT_SKILLS);
    const target = tempDir();
    const stdout = capture();
    const code = await runSetup(['--target', target, '--audit'], {
      cwd: target,
      detectHarness: () => CURSOR,
      repoRoot: repo,
      stderr: capture(),
      stdout,
    });
    assert.equal(code, 0);
    const text = stdout.text();
    for (const name of ['zi-mode', 'zi-panel', 'zi-reflect', 'zi-correct', ...PRINCIPLE_NAMES]) {
      assert.ok(text.includes(`- ${name}`), `计划安装缺少 ${name}`);
    }
  });

  test('--skills 指定时只装指定项', async () => {
    const repo = makeRepo(DEFAULT_SKILLS);
    const target = tempDir();
    const stdout = capture();
    const code = await runSetup(['--target', target, '--audit', '--skills', 'zi-mode'], {
      cwd: target,
      detectHarness: () => CURSOR,
      repoRoot: repo,
      stderr: capture(),
      stdout,
    });
    assert.equal(code, 0);
    assert.ok(stdout.text().includes('- zi-mode'));
    assert.equal(stdout.text().includes('- zi-panel'), false);
  });

  test('默认清单有目录缺失时退出 1 并报告未找到', async () => {
    const missingName = 'principle-laziness-protocol';
    const repo = makeRepo(DEFAULT_SKILLS.filter((name) => name !== missingName));
    const target = tempDir();
    const stdout = capture();
    const code = await runSetup(['--target', target, '--audit'], {
      cwd: target,
      detectHarness: () => CURSOR,
      repoRoot: repo,
      stderr: capture(),
      stdout,
    });
    assert.equal(code, 1);
    assert.match(stdout.text(), /未找到/u);
    assert.ok(stdout.text().includes(missingName));
  });

  test('SKILL.md 引用路径一致', () => {
    const source = readFileSync(join(SKILL_ROOT, 'SKILL.md'), 'utf8');
    assert.match(source, /^description: Use when/mu);
    const matches = source.match(/(?:scripts|references|assets)\/[A-Za-z0-9_./-]+/gu) ?? [];
    assert.ok(matches.length > 0);
    for (const match of matches) {
      assert.equal(existsSync(join(SKILL_ROOT, match)), true, `缺少 ${match}`);
    }
  });
});

describe('绑定层', () => {
  const UNKNOWN = { ...CURSOR, name: 'unknown' };
  const REPO = () => makeRepo(['zi-guardrails']);

  function run(target, args, extra = {}) {
    const stdout = capture();
    const stderr = capture();
    return runSetup(['--target', target, '--skills', 'zi-guardrails', ...args], {
      cwd: target,
      detectHarness: (env) =>
        Array.isArray(env?.markers) && env.markers.includes('doubao') ? { ...CURSOR, name: 'doubao' } : UNKNOWN,
      env: {},
      repoRoot: REPO(),
      stderr,
      stdout,
      ...extra,
    }).then((code) => ({ code, stderr, stdout }));
  }

  test('无信号无绑定：退出 2，stderr 给可复制命令', async () => {
    const target = tempDir();
    const { code, stderr } = await run(target, []);
    assert.equal(code, 2);
    assert.match(stderr.text(), /--harness doubao/u);
    assert.equal(existsSync(join(target, '.agents', 'skills', 'zi-guardrails', 'SKILL.md')), true);
  });

  test('--harness 写绑定并记 origin-source: user', async () => {
    const target = tempDir();
    const { code } = await run(target, ['--harness', 'doubao']);
    assert.equal(code, 0);
    const text = readFileSync(join(target, '.agents', 'bindings', 'doubao.md'), 'utf8');
    assert.match(text, /^- origin-source: user$/mu);
    assert.match(text, /^- last-used-at: /mu);
  });

  test('再不带参：命中绑定层，只更 last-used-at', async () => {
    const target = tempDir();
    writeBinding(
      target,
      { canSelectModel: true, capabilitySource: 'user', headlessClis: [], name: 'cursor', scheduler: 'native', subagentTool: 'Task' },
      new Date('2026-12-01T00:00:00.000Z'),
    );
    const before = readFileSync(join(target, '.agents', 'bindings', 'cursor.md'), 'utf8');

    const { code, stdout } = await run(target, []);

    assert.equal(code, 0);
    assert.match(stdout.text(), /能力来源：binding（源自 user）/u);
    const after = readFileSync(join(target, '.agents', 'bindings', 'cursor.md'), 'utf8');
    assert.match(after, /^- detected-at: 2026-12-01T00:00:00\.000Z$/mu);
    assert.doesNotMatch(after, /^- last-used-at: 2026-12-01T00:00:00\.000Z$/mu);
    assert.notEqual(after, before);
  });

  test('--audit 命中绑定层：零写入', async () => {
    const target = tempDir();
    writeBinding(target, CURSOR, new Date('2026-12-01T00:00:00.000Z'));
    const path = join(target, '.agents', 'bindings', 'cursor.md');
    const before = { content: readFileSync(path, 'utf8'), mtime: statSync(path).mtimeMs };

    const { code } = await run(target, ['--audit']);

    assert.equal(code, 0);
    assert.equal(readFileSync(path, 'utf8'), before.content);
    assert.equal(statSync(path).mtimeMs, before.mtime);
  });

  test('两份有效绑定：退出 2，stderr 列候选', async () => {
    const target = tempDir();
    writeBinding(target, CURSOR, new Date('2026-12-01T00:00:00.000Z'));
    writeBinding(
      target,
      { canSelectModel: false, capabilitySource: 'user', headlessClis: [], name: 'doubao', scheduler: 'native', subagentTool: null },
      new Date('2026-12-01T00:00:00.000Z'),
    );

    const { code, stderr } = await run(target, []);

    assert.equal(code, 2);
    assert.match(stderr.text(), /cursor/u);
    assert.match(stderr.text(), /doubao/u);
  });

  test('绑定超 30 天：视为无效，退出 2', async () => {
    const target = tempDir();
    writeBinding(target, CURSOR, new Date('2026-01-01T00:00:00.000Z'));

    const { code } = await run(target, []);

    assert.equal(code, 2);
  });

  test('链接失败叠加无信号：2 优先于 1', async () => {
    const target = tempDir();
    const { code } = await run(target, [], {
      install: () => ({ copied: [], failed: [{ name: 'zi-guardrails', reason: 'boom' }], linked: [] }),
    });

    assert.equal(code, 2);
  });
});
