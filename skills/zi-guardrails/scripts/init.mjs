import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseArgs } from './lib/args.mjs';
import { buildScripts, installDependencies, listAssets } from './lib/assets.mjs';
import { detect, stackLabel } from './lib/detect.mjs';
import { classify, readAssetContent } from './lib/plan.mjs';
import { renderReport } from './lib/report.mjs';
import { auditRuleset, renderAuditFindings } from './lib/ruleset-audit.mjs';

const NODE_VERSION = '24';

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

function patchPackageJson(target, options, detection) {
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

function repoSlug(runGh) {
  try {
    const result = runGh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']);
    if (result.status !== 0) {
      return null;
    }
    const slug = result.stdout.trim();
    return slug === '' ? null : slug;
  } catch {
    return null;
  }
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
  const assets = listAssets(resolved, detection).map((item) => ({
    ...item,
    content: applyPlaceholders(readAssetContent(item), resolved, detection),
  }));

  const plan = classify(target, assets);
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
  }

  const deps = installDependencies(resolved, detection);
  manual.push(`安装依赖：${detection.pm} add -D ${deps.join(' ')}`);
  manual.push(`安装后初始化提交钩子：${detection.pm} run prepare`);

  if (withSet.has('pr-gate') && resolved.tools === 'none') {
    manual.push('未支持 GitHub 门禁：不生成 .github/，PR 流程按所用平台指引手动配置');
  }
  let audit = null;
  if (withSet.has('pr-gate') && resolved.tools === 'gh' && detection.hasGitHub) {
    const repo = repoSlug(runGh);
    if (repo === null) {
      manual.push('仓库规则：未能识别当前仓库，标记为未检测（不算失败）');
    } else {
      audit = auditRuleset(repo, runGh);
      manual.push(...renderAuditFindings(audit));
    }
  }

  if (resolved.mode === 'audit') {
    const report = renderReport({ detection, options: resolved, plan, manual });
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
    plan.write.push(...conflicts.map((entry) => entry.asset));
    plan.conflicts = [];
  }

  try {
    for (const asset of plan.write) {
      writeAsset(target, asset);
    }

    let patched = null;
    if (resolved.patchPackageJson && detection.isNode) {
      patched = patchPackageJson(target, resolved, detection);
      if (patched.added.length > 0) {
        manual.push(`已合并 package.json scripts：${patched.added.join(', ')}（备份 package.json.bak）`);
      }
    }

    const report = renderReport({ detection, options: resolved, plan, manual });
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
