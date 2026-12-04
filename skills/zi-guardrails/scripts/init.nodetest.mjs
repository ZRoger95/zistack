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
import { detectLintStaged, runCli } from './init.mjs';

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

  test('无 predict 时只有四节', () => {
    const report = renderReport({
      detection: fakeDetection(),
      options: { mode: 'audit', tools: 'web' },
      plan: { conflicts: [], ready: [], write: [] },
    });
    for (const heading of ['## 预计首次 check', '## 生成物与格式检查', '## 运行环境提示']) {
      assert.equal(report.includes(heading), false);
    }
  });

  test('predict 全空时不追加空节', () => {
    const report = renderReport({
      detection: fakeDetection(),
      options: { mode: 'audit', tools: 'web' },
      plan: { conflicts: [], ready: [], write: [] },
      predict: { uncoveredFiles: [{ ext: '.vue', count: 0 }], buildScripts: [], envNotes: [] },
    });
    assert.equal(report.includes('## 预计首次 check'), false);
    assert.equal(report.includes('## 生成物与格式检查'), false);
    assert.equal(report.includes('## 运行环境提示'), false);
  });

  test('predict 有内容时三节按序追加在四节之后', () => {
    const report = renderReport({
      detection: fakeDetection(),
      options: { mode: 'audit', tools: 'web' },
      plan: { conflicts: [], ready: [], write: [] },
      predict: {
        sourceComments: 3,
        cssComments: 1,
        uncoveredFiles: [{ ext: '.vue', count: 7 }],
        style: { semi: false, withSemi: 12, total: 210, decided: true },
        buildScripts: ['node scripts/build-dict.mjs'],
        envNotes: ['仓库未关联远端，CI 不会运行'],
      },
    });

    assert.match(report, /source-comments：3 条/u);
    assert.match(report, /CSS 注释：1 条/u);
    assert.match(report, /\.vue 未覆盖 7 个文件/u);
    assert.match(report, /风格：semi:false（12\/210 行带分号）/u);

    const order = [
      '## 已就绪',
      '## 本次写入',
      '## 冲突待决定',
      '## 需要人补的项',
      '## 预计首次 check',
      '## 生成物与格式检查',
      '## 运行环境提示',
    ].map((heading) => report.indexOf(heading));

    assert.ok(order.every((position) => position >= 0));
    assert.deepEqual([...order].sort((left, right) => left - right), order);
  });

  test('风格无法判定时给样本量而不是结论', () => {
    const report = renderReport({
      detection: fakeDetection(),
      options: { mode: 'audit', tools: 'web' },
      plan: { conflicts: [], ready: [], write: [] },
      predict: { style: { semi: true, withSemi: 30, total: 40, decided: false } },
    });
    assert.match(report, /无法判定（样本 40 行/u);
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
    const code = await runCli(['--target', target, '--audit', '--patch-package-json', '--with', 'docs', '--tools', 'web'], io);
    assert.equal(code, 0);
    assert.equal(existsSync(join(target, 'AGENTS.md')), false);
    assert.match(stdout.text(), /## 已就绪/u);
  });

  test('--apply 写入 AGENTS.md 与报告', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    const { io } = ioFor(target);
    const code = await runCli(['--target', target, '--apply', '--patch-package-json', '--with', 'docs', '--tools', 'web'], io);
    assert.equal(code, 0);
    assert.equal(existsSync(join(target, 'AGENTS.md')), true);
    assert.equal(existsSync(join(target, 'guardrails-report.md')), true);
  });

  test('再次 --apply 幂等，已有文件 mtime 不变', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    const first = ioFor(target);
    await runCli(['--target', target, '--apply', '--patch-package-json', '--with', 'docs', '--tools', 'web'], first.io);
    const agents = join(target, 'AGENTS.md');
    const before = statSync(agents).mtimeMs;
    const second = ioFor(target);
    const code = await runCli(['--target', target, '--apply', '--patch-package-json', '--with', 'docs', '--tools', 'web'], second.io);
    assert.equal(code, 0);
    assert.equal(statSync(agents).mtimeMs, before);
  });

  test('冲突返回 1 且不覆盖，--force 才覆盖', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    writeFileSync(join(target, 'AGENTS.md'), 'custom\n');
    const first = ioFor(target);
    const code = await runCli(['--target', target, '--apply', '--patch-package-json', '--with', 'docs', '--tools', 'web'], first.io);
    assert.equal(code, 1);
    assert.equal(readFileSync(join(target, 'AGENTS.md'), 'utf8'), 'custom\n');

    const second = ioFor(target);
    const forced = await runCli(
      ['--target', target, '--apply', '--force', '--patch-package-json', '--with', 'docs', '--tools', 'web'],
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
      ['--target', target, '--apply', '--patch-package-json', '--with', 'docs,pr-gate,smoke,fuzz', '--tools', 'web'],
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

describe('风格探测接线', () => {
  function noSemiProject() {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x","scripts":{"build":"vite build"}}');
    mkdirSync(join(target, 'src'), { recursive: true });
    const lines = Array.from({ length: 80 }, (_, index) => `const v${index} = ${index}`).join('\n');
    writeFileSync(join(target, 'src', 'main.ts'), lines);
    return target;
  }

  test('apply 时按探测结果写入 semi:false', async () => {
    const target = noSemiProject();
    const { io } = ioFor(target);

    const code = await runCli(['--target', target, '--apply', '--patch-package-json'], io);

    assert.equal(code, 0);
    const config = JSON.parse(readFileSync(join(target, '.prettierrc.json'), 'utf8'));
    assert.equal(config.semi, false);
  });

  test('报告给出风格证据', async () => {
    const target = noSemiProject();
    const { io, stdout } = ioFor(target);

    await runCli(['--target', target, '--audit'], io);

    assert.match(stdout.text(), /风格：semi:false（0\/80 行带分号）/u);
  });

  test('audit 不写 prettierrc', async () => {
    const target = noSemiProject();
    const { io } = ioFor(target);

    await runCli(['--target', target, '--audit'], io);

    assert.equal(existsSync(join(target, '.prettierrc.json')), false);
  });

  test('样本不足时不改写 prettierrc', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    mkdirSync(join(target, 'src'), { recursive: true });
    writeFileSync(join(target, 'src', 'a.ts'), 'export const a = 1;\n');
    const { io } = ioFor(target);

    const code = await runCli(['--target', target, '--apply', '--patch-package-json'], io);

    assert.equal(code, 0);
    const config = JSON.parse(readFileSync(join(target, '.prettierrc.json'), 'utf8'));
    assert.equal(config.semi, true);
  });

  test('预判行随 apply 报告输出', async () => {
    const target = noSemiProject();
    writeFileSync(join(target, 'src', 'notes.ts'), '// 一条普通注释\nexport const a = 1;\n');
    const { io, stdout } = ioFor(target);

    await runCli(['--target', target, '--apply'], io);

    const report = readFileSync(join(target, 'guardrails-report.md'), 'utf8');
    assert.match(report, /## 生成物与格式检查/u);
    assert.match(report, /build: vite build/u);
  });
});

describe('注释预判接线', () => {
  function project(files) {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    mkdirSync(join(target, 'src'), { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(target, 'src', name), content);
    }
    return target;
  }

  test('字符串、模板、正则里的注释样式预判为 0', async () => {
    const target = project({
      'a.ts': ["const u = 'http://a'", 'const t = `/* not a comment */`', 'const re = /https?:\\/\\//', 'export const all = [u, t, re]'].join('\n'),
    });
    const { io, stdout } = ioFor(target);

    await runCli(['--target', target, '--audit'], io);

    assert.match(stdout.text(), /source-comments：0 条/u);
    assert.match(stdout.text(), /CSS 注释：0 条/u);
  });

  test('eslint 指令与 reference 不算，普通注释照算', async () => {
    const target = project({
      'a.ts': [
        '// eslint-disable-next-line',
        '/// <reference types="vite/client" />',
        '// 真注释一',
        'export const a = 1;',
        '// 真注释二',
        'export const b = a;',
      ].join('\n'),
    });
    const { io, stdout } = ioFor(target);

    await runCli(['--target', target, '--audit'], io);

    assert.match(stdout.text(), /source-comments：2 条/u);
  });

  test('.vue 与 .mjs 不进预判，.vue 单列文件数', async () => {
    const target = project({
      'ACard.vue': ['<script setup lang="ts">', '// vue 注释一', '// vue 注释二', 'const a = 1', '</script>'].join('\n'),
      'legacy.mjs': '// mjs 注释一\n// mjs 注释二\nexport const a = 1;\n',
    });
    const { io, stdout } = ioFor(target);

    await runCli(['--target', target, '--audit'], io);

    assert.match(stdout.text(), /source-comments：0 条/u);
    assert.match(stdout.text(), /\.vue 未覆盖 1 个文件（本期不检查、不计入预判）|\.vue 未覆盖 1 个文件/u);
  });
});

describe('框架感知 typecheck', () => {
  function tsProject(pkg = {}, extraFiles = {}) {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), JSON.stringify({ name: 'x', ...pkg }, null, 2));
    writeFileSync(join(target, 'tsconfig.json'), '{}');
    for (const [name, content] of Object.entries(extraFiles)) {
      const path = join(target, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    return target;
  }

  function detectWith(overrides) {
    return { detect: () => fakeDetection({ profile: 'ts', ...overrides }) };
  }

  test('vue 项目补 vue-tsc 脚本与依赖', async () => {
    const target = tsProject({ devDependencies: { vue: '^3.5.0' } });
    const { io, stdout } = ioFor(target, detectWith({ hasVue: true }));

    const code = await runCli(['--target', target, '--apply', '--patch-package-json'], io);

    assert.equal(code, 0);
    assert.equal(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).scripts.typecheck, 'vue-tsc --noEmit');
    assert.match(readFileSync(join(target, 'guardrails-report.md'), 'utf8'), /vue-tsc/u);
  });

  test('svelte 项目补 svelte-check 脚本与依赖', async () => {
    const target = tsProject({ devDependencies: { svelte: '^5.0.0' } });
    const { io, stdout } = ioFor(target, detectWith({ hasSvelte: true }));

    await runCli(['--target', target, '--apply', '--patch-package-json'], io);

    assert.equal(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).scripts.typecheck, 'svelte-check');
    assert.match(readFileSync(join(target, 'guardrails-report.md'), 'utf8'), /svelte-check/u);
  });

  test('纯 ts 项目仍是 tsc，且清单不带 vue-tsc', async () => {
    const target = tsProject({});
    const { io, stdout } = ioFor(target, detectWith({}));

    await runCli(['--target', target, '--apply', '--patch-package-json'], io);

    assert.equal(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).scripts.typecheck, 'tsc --noEmit');
    assert.doesNotMatch(readFileSync(join(target, 'guardrails-report.md'), 'utf8'), /vue-tsc/u);
  });

  test('已有 typecheck 脚本保持原样', async () => {
    const target = tsProject({ scripts: { typecheck: 'custom' }, devDependencies: { vue: '^3.5.0' } });
    const { io } = ioFor(target, detectWith({ hasVue: true }));

    await runCli(['--target', target, '--apply', '--patch-package-json'], io);

    assert.equal(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).scripts.typecheck, 'custom');
  });

  test('vue 项目报告 .vue 未覆盖文件数', async () => {
    const target = tsProject(
      { devDependencies: { vue: '^3.5.0' } },
      {
        'src/ACard.vue': '<template><div /></template>\n',
        'src/BCard.vue': '<template><div /></template>\n',
      },
    );
    const { io, stdout } = ioFor(target, detectWith({ hasVue: true }));

    await runCli(['--target', target, '--audit'], io);

    assert.match(stdout.text(), /\.vue 未覆盖 2 个文件/u);
  });
});

describe('lint-staged 配置落点', () => {
  function nodeTsProject(pkg = {}) {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), JSON.stringify({ name: 'x', ...pkg }, null, 2));
    writeFileSync(join(target, 'tsconfig.json'), '{}');
    return target;
  }

  test('detectLintStaged 覆盖 19 项搜索顺序', () => {
    const forms = [
      'package.yaml',
      'package.yml',
      '.lintstagedrc',
      '.lintstagedrc.json',
      '.lintstagedrc.yaml',
      '.lintstagedrc.yml',
      '.lintstagedrc.js',
      '.lintstagedrc.cjs',
      '.lintstagedrc.mjs',
      '.lintstagedrc.mts',
      '.lintstagedrc.cts',
      '.lintstagedrc.ts',
      'lint-staged.config.js',
      'lint-staged.config.mjs',
      'lint-staged.config.mts',
      'lint-staged.config.ts',
      'lint-staged.config.cjs',
      'lint-staged.config.cts',
    ];

    for (const form of forms) {
      const target = tempDir();
      const body = form.startsWith('package.y') ? 'lint-staged:\n  "*.ts": prettier\n' : 'export default {};\n';
      writeFileSync(join(target, form), body);
      assert.deepEqual(detectLintStaged(target), { form, path: form }, form);
    }

    const keyed = tempDir();
    writeFileSync(join(keyed, 'package.json'), JSON.stringify({ 'lint-staged': { '*.ts': 'prettier --write' } }));
    assert.deepEqual(detectLintStaged(keyed), { form: 'package.json#lint-staged', path: 'package.json' });
    assert.equal(detectLintStaged(tempDir()), null);
  });

  test('package.yaml 里没有 lint-staged 键不算配置', () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.yaml'), 'name: x\nscripts:\n  test: vitest\n');
    assert.equal(detectLintStaged(target), null);
  });

  test('package.json 键优先于独立配置文件', () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), JSON.stringify({ 'lint-staged': {} }));
    writeFileSync(join(target, '.lintstagedrc.json'), '{}');
    assert.equal(detectLintStaged(target).form, 'package.json#lint-staged');
  });

  test('--patch-package-json 写入 lint-staged 键并留备份', async () => {
    const target = nodeTsProject({});
    const { io } = ioFor(target, { detect: () => fakeDetection({ profile: 'ts' }) });

    const code = await runCli(['--target', target, '--apply', '--patch-package-json'], io);

    assert.equal(code, 0);
    const pkg = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'));
    assert.deepEqual(pkg['lint-staged']['*.{ts,tsx,js,mjs,cjs}'], ['eslint --fix --no-warn-ignored', 'prettier --write']);
    assert.equal(existsSync(join(target, 'package.json.bak')), true);
    assert.equal(existsSync(join(target, '.husky', 'pre-commit')), true);
  });

  test('已有 package.json#lint-staged → 冲突且不覆盖', async () => {
    const original = { '*.ts': 'custom' };
    const target = nodeTsProject({ 'lint-staged': original });
    const { io, stdout } = ioFor(target, { detect: () => fakeDetection({ profile: 'ts' }) });

    const code = await runCli(['--target', target, '--apply', '--patch-package-json'], io);

    assert.equal(code, 1);
    assert.deepEqual(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'))['lint-staged'], original);
    assert.match(readFileSync(join(target, 'guardrails-report.md'), 'utf8'), /package\.json：已有 lint-staged 配置形态/u);
  });

  test('已有 .lintstagedrc.json → 冲突且不写键', async () => {
    const target = nodeTsProject({});
    writeFileSync(join(target, '.lintstagedrc.json'), '{}\n');
    const { io } = ioFor(target, { detect: () => fakeDetection({ profile: 'ts' }) });

    const code = await runCli(['--target', target, '--apply', '--patch-package-json'], io);

    assert.equal(code, 1);
    assert.equal(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'))['lint-staged'], undefined);
  });

  test('无既有配置且未加 --patch-package-json → 冲突且不写钩子', async () => {
    const target = nodeTsProject({});
    const { io, stdout } = ioFor(target, { detect: () => fakeDetection({ profile: 'ts' }) });

    const code = await runCli(['--target', target, '--apply'], io);

    assert.equal(code, 1);
    assert.equal(existsSync(join(target, '.husky', 'pre-commit')), false);
    assert.match(readFileSync(join(target, 'guardrails-report.md'), 'utf8'), /pre-commit 会调到空配置/u);
  });

  test('--scaffold 直出不判冲突，键随模板自带', async () => {
    const target = tempDir();
    const { io, stdout } = ioFor(target, {
      detect: () => fakeDetection({ isEmpty: true, isNode: false, profile: 'js', stack: 'empty', stackEvidence: null }),
    });

    const code = await runCli(['--target', target, '--scaffold', 'node-ts', '--apply'], io);

    assert.equal(code, 0);
    assert.equal(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'))['lint-staged'] !== undefined, true);
    assert.match(readFileSync(join(target, 'guardrails-report.md'), 'utf8'), /lint-staged 配置：随骨架 package\.json 自带（已就绪）/u);
    assert.doesNotMatch(stdout.text(), /缺少 lint-staged 配置/u);
  });
});

describe('技能链接自检', () => {
  function projectWithLinks(names) {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    if (names !== null) {
      const root = join(target, '.agents', 'skills');
      mkdirSync(root, { recursive: true });
      for (const name of names) {
        mkdirSync(join(root, name), { recursive: true });
        writeFileSync(join(root, name, 'SKILL.md'), `# ${name}\n`);
      }
    }
    return target;
  }

  test('未跑 setup：报未运行 zi-setup，不因此失败', async () => {
    const target = projectWithLinks(null);
    const { io, stdout } = ioFor(target);

    const code = await runCli(['--target', target, '--audit', '--patch-package-json'], io);

    assert.equal(code, 0);
    assert.match(stdout.text(), /未运行 zi-setup/u);
  });

  test('链接齐全：不出现自检提示', async () => {
    const target = projectWithLinks(['zi-guardrails', 'zi-setup', 'zi-mode', 'zi-panel']);
    const { io, stdout } = ioFor(target);

    await runCli(['--target', target, '--audit', '--patch-package-json'], io);

    assert.doesNotMatch(stdout.text(), /技能链接自检/u);
  });

  test('缺一个链接：报技能名', async () => {
    const target = projectWithLinks(['zi-guardrails', 'zi-setup', 'zi-mode']);
    const { io, stdout } = ioFor(target);

    const code = await runCli(['--target', target, '--audit', '--patch-package-json'], io);

    assert.equal(code, 0);
    assert.match(stdout.text(), /技能缺失：zi-panel/u);
  });

  test('AGENTS.md 链接指向 .agents/skills/', async () => {
    const target = projectWithLinks(null);
    const { io } = ioFor(target);

    await runCli(['--target', target, '--apply', '--patch-package-json', '--with', 'docs', '--tools', 'web'], io);

    const doc = readFileSync(join(target, 'AGENTS.md'), 'utf8');
    assert.match(doc, /\(\.agents\/skills\/zi-mode\/SKILL\.md\)/u);
    assert.doesNotMatch(doc, /\]\(skills\/zi-/u);
  });
});

describe('远端三态', () => {
  function nodeProject() {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    return target;
  }

  test('无 remote → 报未关联远端，不误报 gh 未登录', async () => {
    const target = nodeProject();
    const { io, stdout } = ioFor(target, {
      detect: () => fakeDetection({ hasGitHub: true, hasRemote: false, remoteUrl: null }),
      runGh: () => false,
    });

    await runCli(['--target', target, '--audit', '--with', 'pr-gate', '--tools', 'gh'], io);

    assert.match(stdout.text(), /仓库未关联远端，CI 不会运行/u);
    assert.doesNotMatch(stdout.text(), /gh 未登录/u);
  });

  test('有 remote 但 gh 未登录 → 报 gh 未登录', async () => {
    const target = nodeProject();
    mkdirSync(join(target, '.git'), { recursive: true });
    writeFileSync(
      join(target, '.git', 'config'),
      '[remote "origin"]\n\turl = git@github.com:o/r.git\n',
    );
    const { io, stdout } = ioFor(target, { detect: () => detect(target, { runGh: () => false }) });

    await runCli(['--target', target, '--audit', '--with', 'pr-gate', '--tools', 'gh'], io);

    assert.match(stdout.text(), /gh 未登录，跳过 ruleset 审计/u);
  });

  test('gh 调用抛错 → 报首行', async () => {
    const target = nodeProject();
    const { io, stdout } = ioFor(target, {
      detect: () => fakeDetection({ hasGitHub: true, hasRemote: true, remoteUrl: null, tools: 'gh' }),
      runGh: () => {
        throw new Error('401 Bad credentials');
      },
    });

    await runCli(['--target', target, '--audit', '--with', 'pr-gate', '--tools', 'gh'], io);

    assert.match(stdout.text(), /gh 调用失败：(.*)401 Bad credentials，跳过 ruleset 审计/u);
  });

  test('有 remote 但无 .github/ → 审计照常进入', async () => {
    const target = nodeProject();
    const { io, stdout } = ioFor(target, {
      detect: () => fakeDetection({ hasGitHub: false, hasRemote: true, remoteUrl: 'git@github.com:o/r.git', tools: 'gh' }),
      runGh: (args) => {
        const apiPath = args[1];
        if (apiPath === 'repos/o/r/rulesets') {
          return { status: 0, stdout: JSON.stringify([{ id: 1, name: 'main', target: 'branch' }]) };
        }
        if (apiPath === 'repos/o/r/rulesets/1') {
          return { status: 0, stdout: JSON.stringify({ rules: [] }) };
        }
        if (apiPath === 'repos/o/r') {
          return { status: 0, stdout: JSON.stringify({ allow_auto_merge: true, delete_branch_on_merge: true }) };
        }
        return { status: 1, stdout: '', stderr: 'unexpected' };
      },
    });

    await runCli(['--target', target, '--audit', '--with', 'pr-gate', '--tools', 'gh'], io);

    assert.match(stdout.text(), /仓库规则：/u);
    assert.doesNotMatch(stdout.text(), /跳过 ruleset 审计/u);
  });
  test('tsconfig 纳入 scripts 但缺选项 → 报告给出补齐提示', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    writeFileSync(
      join(target, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { strict: true, noEmit: true }, include: ['scripts/**/*.ts'] }),
    );
    const { io, stdout } = ioFor(target, { detect: () => fakeDetection({ profile: 'ts' }) });

    await runCli(['--target', target, '--audit'], io);

    assert.match(stdout.text(), /allowImportingTsExtensions/u);
  });

  test('没有 tsconfig 时不提示 typecheck 选项', async () => {
    const target = tempDir();
    writeFileSync(join(target, 'package.json'), '{"name":"x"}');
    const { io, stdout } = ioFor(target);

    await runCli(['--target', target, '--audit'], io);

    assert.doesNotMatch(stdout.text(), /allowImportingTsExtensions/u);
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
