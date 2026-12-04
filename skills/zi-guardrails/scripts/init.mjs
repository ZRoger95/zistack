import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseArgs } from './lib/args.mjs';
import { buildScripts, installDependencies, listAssets } from './lib/assets.mjs';
import { scanComments } from './lib/comment-scan.mjs';
import { detect, stackLabel } from './lib/detect.mjs';
import { classify, readAssetContent } from './lib/plan.mjs';
import { renderReport } from './lib/report.mjs';
import { auditRuleset, renderAuditFindings } from './lib/ruleset-audit.mjs';
import { probeSemi } from './lib/style-probe.mjs';

const NODE_VERSION = '24';

// 顺序与 node_modules/lint-staged/lib/configFiles.js 一致（package.json → package.yaml|yml → .lintstagedrc* → lint-staged.config.*）。
const LINT_STAGED_FILES = [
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

const LINT_STAGED_CONFIG = {
  '*.{ts,tsx,js,mjs,cjs}': ['eslint --fix --no-warn-ignored', 'prettier --write'],
  '*.{vue,css,html,json,md,yml,yaml}': ['prettier --write'],
};

function lintStagedIsOwnConfig(root) {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    return JSON.stringify(pkg['lint-staged']) === JSON.stringify(LINT_STAGED_CONFIG);
  } catch {
    return false;
  }
}

export function detectLintStaged(root) {  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
      if (pkg['lint-staged'] !== undefined) {
        return { form: 'package.json#lint-staged', path: 'package.json' };
      }
    } catch {
      // package.json 坏了不归这里管，继续看独立配置文件
    }
  }

  for (const name of LINT_STAGED_FILES) {
    const full = join(root, name);
    if (!existsSync(full)) {
      continue;
    }
    if (name === 'package.yaml' || name === 'package.yml') {
      const source = readFileSync(full, 'utf8');
      if (!/(^|\n)\s*lint-staged\s*:/u.test(source)) {
        continue;
      }
    }
    return { form: name, path: name };
  }

  return null;
}

export function refusalFor(detection, options) {
  if (detection.isEmpty) {
    if (options.scaffold === null || options.scaffold === undefined) {
      return [
        '目标目录是空目录：不代选技术栈，零写入。',
        '先建项目（如 npm create vite、uv init、cargo new），再回来装护栏；',
        '确实要 Node 最小骨架时显式加 --scaffold node-ts 或 --scaffold node-js。',
      ].join('\n');
    }
    return null;
  }

  if (detection.stack !== 'node') {
    const evidence = detection.stackEvidence === null ? '未命中标记文件' : `检测到 ${detection.stackEvidence}`;
    return [
      `目标目录不是 Node 项目：${evidence}（${stackLabel(detection.stack)}），零写入。`,
      '当前只支持 Node / TypeScript 项目的护栏，该栈暂不支持。',
    ].join('\n');
  }

  return null;
}

const SKILL_NAMES = ['zi-guardrails', 'zi-setup', 'zi-mode', 'zi-panel'];

export function verifySkillLinks(target) {
  const root = join(target, '.agents', 'skills');
  if (!existsSync(root)) {
    return { state: 'no-setup', missing: [] };
  }
  const missing = SKILL_NAMES.filter((name) => !existsSync(join(root, name, 'SKILL.md')));
  return { state: missing.length > 0 ? 'missing' : 'ok', missing };
}

export function applyPlaceholders(content, options, detection) {
  const replacements = {
    BRANCH: options.branch ?? detection.branch ?? 'master',
    NODE_VERSION,
    PM: options.pm ?? detection.pm ?? 'npm',
  };
  return content.replace(/\{\{(\w+)\}\}/gu, (match, key) => (Object.hasOwn(replacements, key) ? replacements[key] : match));
}

function resolveOptions(options, detection) {
  const resolved = { ...options };
  if (resolved.profile !== 'auto') {
    detection.profile = resolved.profile;
  } else {
    resolved.profile = detection.profile;
  }
  if (resolved.pm !== 'auto') {
    detection.pm = resolved.pm;
  } else {
    resolved.pm = detection.pm;
  }
  if (resolved.branch !== 'auto') {
    detection.branch = resolved.branch;
  } else {
    resolved.branch = detection.branch ?? 'master';
  }
  if (resolved.tools === 'auto') {
    resolved.tools = detection.tools;
  }
  const notes = [];
  if (resolved.tools === 'gh' && detection.tools !== 'gh') {
    resolved.tools = 'web';
    notes.push('请求了命令行档但未检测到可用的登录态，已降级为网页档');
  }
  return { resolved, notes };
}

function writeAsset(target, asset) {
  const path = resolve(target, asset.path);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, readAssetContent(asset));
}

function patchPackageJson(target, options, detection, { skipLintStaged = false } = {}) {
  const file = join(target, 'package.json');
  if (!existsSync(file)) {
    return { added: [], skipped: true };
  }
  const pkg = JSON.parse(readFileSync(file, 'utf8'));
  const scripts = buildScripts(options, detection);
  pkg.scripts = pkg.scripts ?? {};
  const added = [];
  for (const [name, command] of Object.entries(scripts)) {
    if (!Object.hasOwn(pkg.scripts, name)) {
      pkg.scripts[name] = command;
      added.push(name);
    }
  }
  if (!skipLintStaged && !Object.hasOwn(pkg, 'lint-staged')) {
    pkg['lint-staged'] = LINT_STAGED_CONFIG;
    added.push('lint-staged');
  }
  if (added.length === 0) {
    return { added, skipped: true };
  }
  copyFileSync(file, `${file}.bak`);
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  return { added, skipped: false };
}

function defaultRunGh(args, cwd) {
  try {
    const result = spawnSync('gh', args, { cwd, encoding: 'utf8', shell: false });
    return { status: result.status ?? 1, stderr: result.stderr ?? '', stdout: result.stdout ?? '' };
  } catch (error) {
    return { status: 1, stderr: error instanceof Error ? error.message : String(error), stdout: '' };
  }
}

function slugFromRemote(remoteUrl) {
  if (typeof remoteUrl !== 'string') {
    return null;
  }
  const match = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/u.exec(remoteUrl.trim());
  return match === null ? null : `${match[1]}/${match[2]}`;
}

function resolveRepo(detection, runGh) {
  const fromRemote = slugFromRemote(detection.remoteUrl);
  if (fromRemote !== null) {
    return { slug: fromRemote, error: null };
  }
  try {
    const result = runGh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']);
    if (result.status !== 0) {
      const firstLine = String(result.stderr ?? '').trim().split(/\r?\n/u)[0];
      return { slug: null, error: firstLine === '' ? 'gh repo view 失败' : firstLine };
    }
    const slug = result.stdout.trim();
    return slug === '' ? { slug: null, error: 'gh repo view 未返回仓库名' } : { slug, error: null };
  } catch (error) {
    return { slug: null, error: error instanceof Error ? error.message : String(error) };
  }
}

function readBuildScripts(root) {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    return Object.entries(pkg.scripts ?? {})
      .filter(([name]) => /^(?:build|generate)/u.test(name))
      .map(([name, command]) => `${name}: ${command}`);
  } catch {
    return [];
  }
}

function withSemi(content, semi) {
  const parsed = JSON.parse(content);
  parsed.semi = semi;
  return `${JSON.stringify(parsed, null, 2)}\n`;
}

export function buildPredict(target, detection) {
  if (!detection.isNode || detection.scaffolded !== undefined) {
    return null;
  }
  const scan = scanComments(target);
  return {
    sourceComments: scan.sourceComments,
    cssComments: scan.cssComments,
    uncoveredFiles: scan.uncovered,
    style: probeSemi(target),
    buildScripts: readBuildScripts(target),
  };
}

function typecheckNote(target) {
  const file = join(target, 'tsconfig.json');
  if (!existsSync(file)) {
    return null;
  }
  let tsconfig;
  try {
    tsconfig = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  const options = tsconfig.compilerOptions ?? {};
  const types = Array.isArray(options.types) ? options.types : [];
  const include = Array.isArray(tsconfig.include) ? tsconfig.include : null;
  const coversScripts = include === null || include.some((item) => String(item).includes('scripts'));

  if (!coversScripts) {
    return null;
  }
  if (options.allowImportingTsExtensions === true && types.includes('node')) {
    return null;
  }
  return 'tsconfig 会把 scripts/checks 的 `.ts` 相对导入与 Node 全局纳入编译：补 "allowImportingTsExtensions": true 与 "types": ["node"]，或把 scripts/** 移出 include';
}

export async function runCli(argv, io = {}) {
  const cwd = io.cwd ?? process.cwd();
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const parsed = parseArgs(argv);

  if (parsed.ok === false) {
    stderr.write(`${parsed.error}\n`);
    return 2;
  }

  const options = parsed;
  const target = resolve(cwd, options.target ?? '.');
  if (!existsSync(target)) {
    stderr.write(`目标目录不存在：${target}\n`);
    return 2;
  }

  const detection = (io.detect ?? detect)(target, { runGh: io.runGh });
  const refusal = refusalFor(detection, options);
  if (refusal !== null) {
    stderr.write(`${refusal}\n`);
    return 2;
  }
  if (options.scaffold !== null && options.scaffold !== undefined) {
    if (!detection.isEmpty) {
      stderr.write('--scaffold 只在空目录上生效：目标目录已有内容，零写入。\n');
      return 2;
    }
    detection.scaffolded = options.scaffold;
    detection.profile = options.scaffold === 'node-ts' ? 'ts' : 'js';
  }
  const runGh = io.runGh ?? ((args) => defaultRunGh(args, target));

  const { resolved, notes } = resolveOptions(options, detection);
  const withSet = new Set(resolved.with);
  const predict = buildPredict(target, detection);
  const assets = listAssets(resolved, detection).map((item) => ({
    ...item,
    content: applyPlaceholders(readAssetContent(item), resolved, detection),
  }));

  const prettierAsset = assets.find((item) => item.path === '.prettierrc.json');
  if (prettierAsset !== undefined && predict !== null && predict.style.decided && !predict.style.semi) {
    prettierAsset.content = withSemi(prettierAsset.content, false);
  }

  const plan = classify(target, assets);
  const lintStaged = detection.isNode ? detectLintStaged(target) : null;
  const lintStagedOurs = lintStaged !== null && lintStaged.form === 'package.json#lint-staged' && lintStagedIsOwnConfig(target);
  if (lintStaged !== null && !lintStagedOurs) {
    plan.conflicts.push({
      asset: { path: lintStaged.path },
      reason: `已有 lint-staged 配置形态（${lintStaged.form}），不写 package.json 键；如需统一，请人工合并`,
    });
  } else if (detection.isNode && detection.scaffolded === undefined) {
    const hookAsset = plan.write.find((item) => item.path === '.husky/pre-commit');
    if (hookAsset !== undefined && !resolved.patchPackageJson) {
      plan.write = plan.write.filter((item) => item !== hookAsset);
      plan.conflicts.push({
        asset: hookAsset,
        reason: '缺少 lint-staged 配置，且未加 --patch-package-json：pre-commit 会调到空配置，本次不写钩子',
      });
    }
  }
  const manual = [];

  if (notes.length > 0) {
    manual.push(...notes);
  }
  if (withSet.has('react') && !detection.hasReact) {
    manual.push('已跳过 react 规则包：探测到项目未声明 react 依赖');
  }
  if (detection.branch === null) {
    manual.push('未能判定默认分支：用 --branch master|main 显式指定后重跑');
  }
  if (detection.scaffolded !== undefined) {
    manual.push(`已按 --scaffold ${detection.scaffolded} 写入最小骨架：package.json 的 name 还是占位值，按项目真实名字改掉`);
    manual.push('lint-staged 配置：随骨架 package.json 自带（已就绪）');
  }

  const links = verifySkillLinks(target);
  if (links.state === 'no-setup') {
    manual.push(
      '技能链接自检：未运行 zi-setup（AGENTS.md 里的 .agents/skills/ 链接暂无可达目标，先跑 zi-setup）',
    );
  } else if (links.state === 'missing') {
    manual.push(`技能链接自检：技能缺失：${links.missing.join('、')}（重跑 zi-setup）`);
  }

  const deps = installDependencies(resolved, detection);
  manual.push(`安装依赖：${detection.pm} add -D ${deps.join(' ')}`);
  manual.push(`安装后初始化提交钩子：${detection.pm} run prepare`);
  const typecheckHint = detection.scaffolded === undefined ? typecheckNote(target) : null;
  if (typecheckHint !== null) {
    manual.push(typecheckHint);
  }

  if (withSet.has('pr-gate') && resolved.tools === 'none') {
    manual.push('未支持 GitHub 门禁：不生成 .github/，PR 流程按所用平台指引手动配置');
  }
  let audit = null;
  const wantsGh = resolved.tools === 'gh' || options.tools === 'gh';
  if (withSet.has('pr-gate') && wantsGh) {
    if (!detection.hasRemote) {
      manual.push('仓库未关联远端，CI 不会运行');
    } else if (detection.tools !== 'gh') {
      manual.push('gh 未登录，跳过 ruleset 审计');
    } else if (detection.hasGitHub || detection.hasRemote) {
      const repo = resolveRepo(detection, runGh);
      if (repo.slug === null) {
        manual.push(`gh 调用失败：${repo.error}，跳过 ruleset 审计`);
      } else {
        audit = auditRuleset(repo.slug, runGh);
        manual.push(...renderAuditFindings(audit));
      }
    }
  }

  if (resolved.mode === 'audit') {
    const report = renderReport({ detection, options: resolved, plan, manual, predict });
    if (resolved.out === null) {
      stdout.write(`${report}\n`);
    } else {
      const outPath = resolve(cwd, resolved.out);
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, `${report}\n`);
      stdout.write(`报告已写入 ${outPath}\n`);
    }
    return plan.conflicts.length > 0 ? 1 : 0;
  }

  const conflicts = [...plan.conflicts];
  if (resolved.force) {
    const overridable = conflicts.filter((entry) => entry.asset?.source !== undefined);
    plan.write.push(...overridable.map((entry) => entry.asset));
    plan.conflicts = conflicts.filter((entry) => entry.asset?.source === undefined);
  }

  try {
    for (const asset of plan.write) {
      writeAsset(target, asset);
    }

    let patched = null;
    if (resolved.patchPackageJson && detection.isNode) {
      patched = patchPackageJson(target, resolved, detection, { skipLintStaged: lintStaged !== null });
      if (patched.added.length > 0) {
        manual.push(`已合并 package.json：${patched.added.join(', ')}（备份 package.json.bak）`);
      }
    }

    const report = renderReport({ detection, options: resolved, plan, manual, predict });
    const reportPath = resolved.out === null ? join(target, 'guardrails-report.md') : resolve(cwd, resolved.out);
    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, `${report}\n`);
    stdout.write(`报告已写入 ${reportPath}\n`);
  } catch (error) {
    stderr.write(`写入失败：${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }

  return plan.conflicts.length > 0 ? 1 : 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runCli(process.argv.slice(2));
}
