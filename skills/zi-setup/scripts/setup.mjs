import { existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { bindingPath, readBindings, touchBinding, writeBinding } from './lib/binding.mjs';
import { collectEnv, detectHarness, HARNESS_NAMES, hasSignals } from './lib/detect-harness.mjs';
import { installSkills } from './lib/install.mjs';

export const DEFAULT_SKILLS = [
  'zi-guardrails',
  'zi-setup',
  'zi-mode',
  'zi-panel',
  'zi-reflect',
  'zi-correct',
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
const EXTRA_DIRS = {
  'claude-code': ['.claude/skills'],
  cursor: ['.cursor/skills'],
};

function parseSetupArgs(argv) {
  const options = { audit: false, harness: null, skills: null, target: '.' };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--audit') {
      options.audit = true;
      continue;
    }
    if (token === '--target' || token === '--skills' || token === '--harness') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        return { ok: false, error: `${token} 缺少取值` };
      }
      index += 1;
      if (token === '--target') {
        options.target = value;
      } else if (token === '--skills') {
        options.skills = value
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item !== '');
      } else {
        options.harness = value;
      }
      continue;
    }
    return { ok: false, error: `未识别参数：${token}` };
  }

  return { ok: true, options };
}

function describe(info) {
  const sourceText =
    info.capabilitySource === 'binding'
      ? `binding（源自 ${info.originSource ?? 'user'}）`
      : info.capabilitySource;
  return [
    `- harness：${info.name}`,
    `- 子代理工具：${info.subagentTool ?? '无'}`,
    `- 可选择模型：${info.canSelectModel ? '是' : '否'}`,
    `- headless CLI：${info.headlessClis.length === 0 ? '无' : info.headlessClis.join(', ')}`,
    `- 调度档位：${info.scheduler}`,
    `- 能力来源：${sourceText}（assumed 为假设默认值，probed 为环境探测，user 为显式指定，binding 为项目内既有绑定）`,
    '- 技能安装路径：.agents/skills/',
  ].join('\n');
}

export async function runSetup(argv, io = {}) {
  const cwd = io.cwd ?? process.cwd();
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const parsed = parseSetupArgs(argv);

  if (parsed.ok === false) {
    stderr.write(`${parsed.error}\n`);
    return 2;
  }

  const options = parsed.options;
  const explicit = options.harness ?? process.env.ZISTACK_HARNESS ?? null;
  if (explicit !== null && !HARNESS_NAMES.includes(explicit)) {
    stderr.write(`--harness 只接受：${HARNESS_NAMES.join(' | ')}，收到：${explicit}\n`);
    return 2;
  }

  const target = resolve(cwd, options.target);
  if (!existsSync(target)) {
    stderr.write(`目标目录不存在：${target}\n`);
    return 2;
  }

  const repoRoot = io.repoRoot ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  if (!existsSync(join(repoRoot, 'skills'))) {
    stderr.write(`不是技能仓库：${repoRoot} 下没有 skills/\n`);
    return 2;
  }

  const bindings = readBindings(target);
  const uniqueBinding = explicit === null && bindings.length === 1 ? bindings[0] : null;

  let info;
  if (explicit !== null) {
    const env = { markers: [explicit] };
    const detected = (io.detectHarness ?? detectHarness)(env);
    info = { ...detected, capabilitySource: 'user', originSource: 'user' };
  } else if (uniqueBinding !== null) {
    info = {
      canSelectModel: uniqueBinding.canSelectModel,
      capabilitySource: 'binding',
      headlessClis: uniqueBinding.headlessClis,
      name: uniqueBinding.harness,
      originSource: uniqueBinding.originSource,
      scheduler: uniqueBinding.scheduler,
      subagentTool: uniqueBinding.subagentTool,
    };
  } else {
    const env = io.env ?? collectEnv(target);
    const detected = (io.detectHarness ?? detectHarness)(env);
    const capabilitySource = detected.name === 'unknown' ? 'assumed' : hasSignals(env) ? 'probed' : 'assumed';
    info = { ...detected, capabilitySource, originSource: capabilitySource };
  }

  const skills = (options.skills ?? DEFAULT_SKILLS).filter((name) => existsSync(join(repoRoot, 'skills', name)));
  const missing = (options.skills ?? DEFAULT_SKILLS).filter((name) => !skills.includes(name));

  const lines = ['# 环境绑定报告', '', describe(info), ''];

  const isUnknown = info.name === 'unknown';
  if (isUnknown) {
    lines.push(`未识别当前工具：可用 --harness 指定（${HARNESS_NAMES.join(' | ')}）后重跑刷新绑定。`, '');
  }

  if (bindings.length > 1 && explicit === null) {
    stderr.write(`发现多份有效绑定，已跳过绑定层：${bindings.map((item) => item.harness).join(', ')}\n`);
    stderr.write(`用 --harness 明确指定后再重跑：node skills/zi-setup/scripts/setup.mjs --target ${target} --harness ${HARNESS_NAMES[0]}\n`);
  } else if (isUnknown) {
    stderr.write(
      `未识别 harness。重跑：node skills/zi-setup/scripts/setup.mjs --target ${target} --harness ${HARNESS_NAMES[0]}\n`,
    );
  }

  if (options.audit) {
    lines.push('## 已安装技能', '', '- 无（audit 不写入）', '');
    lines.push('## 计划安装', '', ...(skills.length === 0 ? ['- 无'] : skills.map((name) => `- ${name}`)), '');
    if (missing.length > 0) {
      lines.push('## 未找到', '', ...missing.map((name) => `- ${name}：技能仓库里没有这个技能`), '');
    }
    lines.push('下一步：确认后去掉 --audit 重跑；再用工程的护栏入口装项目机械层。', '');
    if (isUnknown) {
      lines.push('注：未识别 harness 时不写绑定文件，只链接技能。', '');
    }
    stdout.write(`${lines.join('\n')}\n`);
    if (isUnknown) {
      return 2;
    }
    return missing.length > 0 ? 1 : 0;
  }

  const staleBinding = isUnknown ? bindingPath(target, 'unknown') : null;
  const removedStale = staleBinding !== null && existsSync(staleBinding);
  if (removedStale) {
    rmSync(staleBinding, { force: true });
  }
  if (uniqueBinding !== null) {
    touchBinding(uniqueBinding.path);
    lines.push('绑定层：命中既有绑定，本次只更新 last-used-at（detected-at 不动）', '');
  } else if (!isUnknown) {
    writeBinding(target, info);
  }
  const result = (io.install ?? installSkills)(repoRoot, target, skills, {
    extraDirs: EXTRA_DIRS[info.name] ?? [],
    link: io.link,
  });

  lines.push('## 已链接', '', ...(result.linked.length === 0 ? ['- 无'] : result.linked.map((item) => `- ${item.name} → ${item.path}`)), '');
  if (result.copied.length > 0) {
    lines.push('## 回退复制', '', '以下路径无法创建链接，已复制：内容会与源技能漂移，刷新时重新运行本脚本。', '');
    lines.push(...result.copied.map((item) => `- ${item.name} → ${item.path}`), '');
  }
  if (result.failed.length > 0) {
    lines.push('## 失败', '', ...result.failed.map((item) => `- ${item.name}：${item.reason}`), '');
  }
  if (missing.length > 0) {
    lines.push('## 未找到', '', ...missing.map((name) => `- ${name}：技能仓库里没有这个技能`), '');
  }
  if (removedStale) {
    lines.push('已清理历史占位绑定：.agents/bindings/unknown.md', '');
  }
  if (isUnknown) {
    lines.push(
      '绑定文件：未写入（未识别 harness 时不落占位文件，技能已按中性方式链接）',
      '',
      '下一步：在目标工具里打开一次本项目，或用 --harness 指定后重跑本脚本，再跑工程护栏入口。',
      '',
    );
  } else {
    lines.push(`绑定文件：.agents/bindings/${info.name}.md`, '');
    lines.push('下一步：运行工程的护栏入口装项目机械层与 AGENTS.md 索引。', '');
  }

  stdout.write(`${lines.join('\n')}\n`);
  if (isUnknown) {
    return 2;
  }
  return result.failed.length > 0 || missing.length > 0 ? 1 : 0;
}

const entry = process.argv[1];
if (entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runSetup(process.argv.slice(2));
}
