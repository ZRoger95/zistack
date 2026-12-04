import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseArgs } from './lib/args.mjs';
import { listAssets } from './lib/assets.mjs';
import { detect } from './lib/detect.mjs';
import { classify, normalizeContent } from './lib/plan.mjs';
import { renderReport } from './lib/report.mjs';
import { runCli } from './init.mjs';

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function tempDir(prefix = 'zi-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

function capture() {
  const chunks = [];
  return { chunks, write: (chunk) => chunks.push(String(chunk)), text: () => chunks.join('') };
}

function fakeDetection(overrides = {}) {
  return {
    branch: 'master',
    hasGit: true,
    hasGitHub: true,
    hasReact: false,
    isEmpty: false,
    isNode: true,
    pm: 'npm',
    profile: 'js',
    stack: 'node',
    stackEvidence: 'package.json',
    tools: 'web',
    ...overrides,
  };
}

function ioFor(target, overrides = {}) {
  const stdout = capture();
  const stderr = capture();
  return {
    io: {
      cwd: target,
      detect: () => fakeDetection(),
      runGh: () => false,
      stderr,
      stdout,
      ...overrides,
    },
    stderr,
    stdout,
  };
}

describe('detect', () => {
  test('空目录不是 Node 项目', () => {
    const root = tempDir();
    const result = detect(root, { runGh: () => false });
    assert.equal(result.isNode, false);
    assert.equal(result.profile, 'js');
    assert.equal(result.pm, 'npm');
    assert.equal(result.hasReact, false);
    assert.equal(result.branch, null);
  });

  test('只有 package.json 时是 js + npm', () => {
    const root = tempDir();
    writeFileSync(join(root, 'package.json'), '{"name":"x"}');
    const result = detect(root, { runGh: () => false });
    assert.equal(result.isNode, true);
    assert.equal(result.profile, 'js');
    assert.equal(result.pm, 'npm');
    assert.equal(result.hasReact, false);
  });

  test('tsconfig 判 ts，react 依赖与 profile 独立', () => {
    const root = tempDir();
    writeFileSync(join(root, 'package.json'), '{"devDependencies":{"react":"^19.0.0"}}');
    writeFileSync(join(root, 'tsconfig.json'), '{}');
    const result = detect(root, { runGh: () => false });
    assert.equal(result.profile, 'ts');
    assert.equal(result.hasReact, true);
  });

  test('pnpm-lock 判 pnpm', () => {
    const root = tempDir();
    writeFileSync(join(root, 'package.json'), '{}');
    writeFileSync(join(root, 'pnpm-lock.yaml'), '');
    assert.equal(detect(root, { runGh: () => false }).pm, 'pnpm');
  });

  test('git HEAD 只认 master / main', () => {
    const root = tempDir();
    mkdirSync(join(root, '.git'));
    writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    assert.equal(detect(root, { runGh: () => false }).branch, 'main');
    writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/feature/x\n');
    assert.equal(detect(root, { runGh: () => false }).branch, null);
  });

  test('命令行不可用时落到 web 档', () => {
    const root = tempDir();
    writeFileSync(join(root, 'package.json'), '{}');
    assert.equal(detect(root, { runGh: () => false }).tools, 'web');
    assert.equal(detect(root, { runGh: () => true }).tools, 'gh');
  });

  test('空目录判 empty 栈', () => {
    const root = tempDir();
    const result = detect(root, { runGh: () => false });
    assert.equal(result.stack, 'empty');
    assert.equal(result.stackEvidence, null);
  });

  test('只有 .git 与 .agents 仍算空目录', () => {
    const root = tempDir();
    mkdirSync(join(root, '.git'));
    mkdirSync(join(root, '.agents'));
    assert.equal(detect(root, { runGh: () => false }).stack, 'empty');
  });

  test('按根目录标记文件判栈并给出证据', () => {
    const cases = [
      ['python', 'pyproject.toml'],
      ['python', 'requirements.txt'],
      ['rust', 'Cargo.toml'],
      ['go', 'go.mod'],
      ['java', 'pom.xml'],
      ['java', 'build.gradle'],
      ['php', 'composer.json'],
      ['ruby', 'Gemfile'],
    ];
    for (const [stack, marker] of cases) {
      const root = tempDir();
      writeFileSync(join(root, marker), '');
      const result = detect(root, { runGh: () => false });
      assert.equal(result.stack, stack, `${marker} 应判 ${stack}`);
      assert.equal(result.stackEvidence, marker);
    }
  });

  test('.csproj 判 dotnet', () => {
    const root = tempDir();
    writeFileSync(join(root, 'App.csproj'), '<Project/>');
    assert.equal(detect(root, { runGh: () => false }).stack, 'dotnet');
  });

  test('有文件但无标记文件判 unknown', () => {
    const root = tempDir();
    writeFileSync(join(root, 'notes.txt'), 'hi');
    assert.equal(detect(root, { runGh: () => false }).stack, 'unknown');
  });
});

describe('classify', () => {
  test('目标不存在记为待写入', () => {
    const root = tempDir();
    const source = join(root, 'source.txt');
    writeFileSync(source, 'hello\n');
    const plan = classify(join(root, 'target'), [{ path: 'a.txt', source }]);
    assert.equal(plan.write.length, 1);
    assert.equal(plan.ready.length, 0);
  });

  test('CRLF 与末尾空行差异仍算已就绪', () => {
    const root = tempDir();
    const source = join(root, 'source.txt');
    writeFileSync(source, 'hello\n\n');
    const target = join(root, 'target');
    mkdirSync(target);
    writeFileSync(join(target, 'a.txt'), 'hello\r\n\r\n');
    const plan = classify(target, [{ path: 'a.txt', source }]);
    assert.equal(plan.ready.length, 1);
    assert.equal(plan.conflicts.length, 0);
  });

  test('内容不同记为冲突', () => {
    const root = tempDir();
    const source = join(root, 'source.txt');
    writeFileSync(source, 'hello\n');
    writeFileSync(join(root, 'a.txt'), 'other\n');
    const plan = classify(root, [{ path: 'a.txt', source }]);
    assert.equal(plan.conflicts.length, 1);
    assert.equal(plan.conflicts[0].reason, 'differs');
  });

  test('normalizeContent 去除末尾空行', () => {
    assert.equal(normalizeContent('a\r\n\r\n'), 'a');
  });
});

describe('renderReport', () => {
  test('四节标题齐全且顺序固定', () => {
    const report = renderReport({
      detection: fakeDetection(),
      options: { mode: 'audit', tools: 'web' },
      plan: { conflicts: [], ready: [], write: [] },
    });
    const headings = ['## 已就绪', '## 本次写入', '## 冲突待决定', '## 需要人补的项'];
    const positions = headings.map((heading) => report.indexOf(heading));
    assert.ok(positions.every((position) => position >= 0));
    assert.deepEqual([...positions].sort((left, right) => left - right), positions);
  });

  test('web 档人工项含 ruleset 与 auto-merge，且不声称已通过', () => {
    const report = renderReport({
      detection: fakeDetection(),
      options: { mode: 'audit', tools: 'web' },
      plan: { conflicts: [], ready: [], write: [] },
    });
    assert.match(report, /ruleset/iu);
    assert.match(report, /auto-merge/u);
    assert.doesNotMatch(report, /已通过/u);
  });
});

describe('parseArgs', () => {
  test('--target 缺值报错', () => {
    assert.equal(parseArgs(['--target']).ok, false);
    assert.match(parseArgs(['--target']).error, /缺少取值/u);
  });

  test('--tools 非法值报错', () => {
    assert.equal(parseArgs(['--tools', 'bad']).ok, false);
  });

  test('--with 逗号分隔解析为多元素', () => {
    const options = parseArgs(['--with', 'docs,pr-gate']);
    assert.deepEqual(options.with, ['docs', 'pr-gate']);
  });

  test('默认 audit 模式', () => {
    assert.equal(parseArgs([]).mode, 'audit');
  });

  test('audit 与 apply 同时给报错', () => {
    assert.equal(parseArgs(['--audit', '--apply']).ok, false);
  });
});

describe('runCli', () => {
  test('空目录拒绝：退出 2、零写入、提示 --scaffold', async () => {
    const target = tempDir();
    const { io, stderr } = ioFor(target, {
      detect: () => fakeDetection({ isEmpty: true, isNode: false, stack: 'empty', stackEvidence: null }),
    });
    const code = await runCli(['--target', target, '--apply'], io);
    assert.equal(code, 2);
    assert.deepEqual(readdirSync(target), []);
    assert.match(stderr.text(), /--scaffold/u);
  });

  test('Java 目录拒绝：退出 2、报到标记文件、零写入', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'pom.xml'), '<project/>');
    const before = readdirSync(target).sort();
    const { io, stderr } = ioFor(target, {
      detect: () => fakeDetection({ isNode: false, stack: 'java', stackEvidence: 'pom.xml' }),
    });
    const code = await runCli(['--target', target, '--apply'], io);
    assert.equal(code, 2);
    assert.deepEqual(readdirSync(target).sort(), before);
    assert.match(stderr.text(), /pom\.xml/u);
    assert.match(stderr.text(), /Java/u);
  });

  test('--scaffold node-ts 在空目录写入骨架', async () => {
    const target = tempDir();
    const { io } = ioFor(target, {
      detect: () => fakeDetection({ isEmpty: true, isNode: false, stack: 'empty', stackEvidence: null }),
    });
    const code = await runCli(['--target', target, '--apply', '--scaffold', 'node-ts', '--with', 'docs', '--tools', 'web'], io);
    assert.equal(code, 0);
    assert.equal(existsSync(join(target, 'package.json')), true);
    assert.equal(existsSync(join(target, 'tsconfig.json')), true);
  });

  test('--scaffold 在非空目录报错且零写入', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{}');
    const { io } = ioFor(target);
    const code = await runCli(['--target', target, '--scaffold', 'node-js'], io);
    assert.equal(code, 2);
    assert.equal(existsSync(join(target, 'AGENTS.md')), false);
  });

  test('--audit 不落盘且返回 0', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    const { io, stdout } = ioFor(target);
    const code = await runCli(['--target', target, '--audit', '--with', 'docs', '--tools', 'web'], io);
    assert.equal(code, 0);
    assert.equal(existsSync(join(target, 'AGENTS.md')), false);
    assert.match(stdout.text(), /## 已就绪/u);
  });

  test('--apply 写入 AGENTS.md 与报告', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    const { io } = ioFor(target);
    const code = await runCli(['--target', target, '--apply', '--with', 'docs', '--tools', 'web'], io);
    assert.equal(code, 0);
    assert.equal(existsSync(join(target, 'AGENTS.md')), true);
    assert.equal(existsSync(join(target, 'guardrails-report.md')), true);
  });

  test('再次 --apply 幂等，已有文件 mtime 不变', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    const first = ioFor(target);
    await runCli(['--target', target, '--apply', '--with', 'docs', '--tools', 'web'], first.io);
    const agents = join(target, 'AGENTS.md');
    const before = statSync(agents).mtimeMs;
    const second = ioFor(target);
    const code = await runCli(['--target', target, '--apply', '--with', 'docs', '--tools', 'web'], second.io);
    assert.equal(code, 0);
    assert.equal(statSync(agents).mtimeMs, before);
  });

  test('冲突返回 1 且不覆盖，--force 才覆盖', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    writeFileSync(join(target, 'AGENTS.md'), 'custom\n');
    const first = ioFor(target);
    const code = await runCli(['--target', target, '--apply', '--with', 'docs', '--tools', 'web'], first.io);
    assert.equal(code, 1);
    assert.equal(readFileSync(join(target, 'AGENTS.md'), 'utf8'), 'custom\n');

    const second = ioFor(target);
    const forced = await runCli(
      ['--target', target, '--apply', '--force', '--with', 'docs', '--tools', 'web'],
      second.io,
    );
    assert.equal(forced, 0);
    assert.match(readFileSync(join(target, 'AGENTS.md'), 'utf8'), /^# AGENTS\.md/u);
  });

  test('--patch-package-json 保留原脚本并备份', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x","scripts":{"dev":"vite"}}');
    const { io } = ioFor(target);
    const code = await runCli(
      ['--target', target, '--apply', '--with', 'docs', '--patch-package-json', '--tools', 'web'],
      io,
    );
    assert.equal(code, 0);
    const pkg = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts.dev, 'vite');
    assert.ok(pkg.scripts.check);
    assert.ok(pkg.scripts['check:docs']);
    assert.equal(pkg.scripts['pr:merge'], undefined);
    assert.equal(existsSync(join(target, 'package.json.bak')), true);
  });

  test('smoke / fuzz 只在显式请求时出现', () => {
    const detection = fakeDetection();
    const base = { pm: 'npm', tools: 'web', with: [] };
    const none = listAssets(base, detection).map((asset) => asset.path);
    assert.equal(none.includes('e2e/smoke.spec.ts'), false);
    assert.equal(none.includes('.github/workflows/fuzz.yml'), false);

    const both = listAssets({ ...base, with: ['smoke', 'fuzz'] }, detection).map((asset) => asset.path);
    assert.ok(both.includes('e2e/smoke.spec.ts'));
    assert.ok(both.includes('playwright.config.ts'));
    assert.ok(both.includes('.github/workflows/fuzz.yml'));

    const smokeOnly = listAssets({ ...base, with: ['smoke'] }, detection).map((asset) => asset.path);
    assert.ok(smokeOnly.includes('e2e/smoke.spec.ts'));
    assert.equal(smokeOnly.includes('.github/workflows/fuzz.yml'), false);
  });

  test('fuzz.yml 含 cron、seed/multiplier 输入、Step Summary 与 artifact', () => {
    const source = readFileSync(join(SKILL_ROOT, 'assets', 'fuzz', 'fuzz.yml'), 'utf8');
    assert.match(source, /schedule:\s*\n\s*- cron:/u);
    assert.match(source, /workflow_dispatch:/u);
    assert.match(source, /inputs:\s*\n\s*seed:/u);
    assert.match(source, /multiplier:/u);
    assert.match(source, /GITHUB_STEP_SUMMARY/u);
    assert.match(source, /upload-artifact/u);
  });

  test('空目录按 profile 写 bootstrap，pnpm 选 pnpm 版 CI 与安装命令', () => {
    const empty = fakeDetection({ isEmpty: true, isNode: false, pm: 'pnpm', profile: 'ts' });
    const assets = listAssets({ pm: 'pnpm', tools: 'web', with: ['pr-gate', 'fuzz'] }, empty);
    const paths = assets.map((asset) => asset.path);
    assert.ok(paths.includes('package.json'));
    assert.ok(paths.includes('tsconfig.json'));

    const ci = assets.find((asset) => asset.path === '.github/workflows/ci.yml');
    assert.match(ci.source, /ci\.pnpm\.yml$/u);

    const fuzz = assets.find((asset) => asset.path === '.github/workflows/fuzz.yml');
    assert.match(fuzz.content, /pnpm install --frozen-lockfile/u);
    assert.match(fuzz.content, /pnpm run fuzz/u);

    const jsAssets = listAssets({ pm: 'npm', tools: 'web', with: [] }, fakeDetection({ isEmpty: true, isNode: false }));
    assert.equal(jsAssets.some((asset) => asset.path === 'tsconfig.json'), false);
  });

  test('react 规则包按依赖门控', () => {
    const base = { pm: 'npm', tools: 'web', with: ['react'] };
    const withReact = readFileSync(listAssets(base, fakeDetection({ hasReact: true }))[0].source, 'utf8');
    const withoutReact = readFileSync(listAssets(base, fakeDetection({ hasReact: false }))[0].source, 'utf8');
    assert.match(withReact, /react-hooks/u);
    assert.doesNotMatch(withoutReact, /react-hooks/u);
  });

  test('react 规则包被跳过时报告注明', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    const { io, stdout } = ioFor(target);
    await runCli(['--target', target, '--audit', '--with', 'react', '--tools', 'web'], io);
    assert.match(stdout.text(), /已跳过 react 规则包/u);
  });

  test('全量 apply 后占位符无残留', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    const { io } = ioFor(target);
    const code = await runCli(
      ['--target', target, '--apply', '--with', 'docs,pr-gate,smoke,fuzz', '--tools', 'web'],
      io,
    );
    assert.equal(code, 0);

    for (const path of walk(target)) {
      if (path.endsWith('guardrails-report.md')) {
        continue;
      }
      assert.doesNotMatch(readFileSync(path, 'utf8'), /\{\{[A-Z_]+\}\}/u, `${path} 仍有占位符`);
    }
    assert.match(readFileSync(join(target, 'AGENTS.md'), 'utf8'), /npm run check/u);
  });
});

describe('SKILL.md', () => {
  test('description 以 Use when 开头，引用的相对路径都存在', () => {
    const source = readFileSync(join(SKILL_ROOT, 'SKILL.md'), 'utf8');
    assert.match(source, /^description: Use when/mu);

    const matches = source.match(/(?:assets|references|scripts)\/[A-Za-z0-9_./-]+/gu) ?? [];
    assert.ok(matches.length > 0);
    for (const match of matches) {
      assert.equal(existsSync(join(SKILL_ROOT, match)), true, `缺少 ${match}`);
    }
  });
});

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}
