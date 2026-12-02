import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUBSET_PLAYBOOKS = [
  'investigation',
  'bug-fix',
  'feature',
  'refactoring',
  'shipping',
  'babysit',
  'opening-a-pr',
];

export const BANNED_TERMS = [
  'claude-',
  'opus',
  'sonnet',
  'haiku',
  'fable',
  'gemini',
  'subagent_type',
  'run_in_background',
  'cursor-team-kit',
  'bugbot',
  'graphite',
  'origin pr',
  '/loop',
  'poteto',
  'figure-it-out',
  'show-me-your-work',
  'benchmark-checklist',
  'control-ui',
  'control-cli',
  'deslop',
  'interrogate',
  'unslop',
  'arena',
  'swarm',
  'architect',
  '.cursor/rules',
  'plugins/cache',
  'disable-model-invocation',
];

const SCAN_SKILL_DIRS = ['zi-mode', 'zi-panel', 'zi-reflect', 'zi-correct'];
const FALLBACK_PR_HEADINGS = ['背景', '改动', '验证', '备注'];
const LINK_PATTERN = /(?<!!)\[[^\]]*\]\(([^)\s]+)\)/gu;
const BACKTICK_PATH_PATTERN = /`([^`\s]+\.md)`/gu;
const FRONTMATTER_KEY_PATTERN = /^([A-Za-z0-9_-]+):/u;

function walk(dir, collected) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(absolute, collected);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.md')) {
      collected.push(absolute);
    }
  }
}

function scanFiles(root) {
  const skillsRoot = join(root, 'skills');
  const files = [];
  if (!existsSync(skillsRoot) || !statSync(skillsRoot).isDirectory()) {
    return files;
  }

  for (const name of SCAN_SKILL_DIRS) {
    const dir = join(skillsRoot, name);
    if (existsSync(dir) && statSync(dir).isDirectory()) {
      walk(dir, files);
    }
  }

  for (const entry of readdirSync(skillsRoot, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith('principle-')) {
      walk(join(skillsRoot, entry.name), files);
    }
  }

  return files;
}

function relativePath(root, file) {
  return relative(root, file).split(sep).join('/');
}

function isExternalTarget(target) {
  return (
    target.startsWith('http://') ||
    target.startsWith('https://') ||
    target.startsWith('mailto:') ||
    target.startsWith('#') ||
    target.includes('<') ||
    target.includes('>') ||
    target.includes('{') ||
    target.includes('*')
  );
}

function checkLinks(rel, absolute, source, violations) {
  const lines = source.split(/\r?\n/u);
  const seen = new Set();
  for (const [index, line] of lines.entries()) {
    const targets = [];
    for (const match of line.matchAll(LINK_PATTERN)) {
      targets.push(match[1]);
    }
    for (const match of line.matchAll(BACKTICK_PATH_PATTERN)) {
      targets.push(match[1]);
    }
    for (const rawTarget of targets) {
      if (isExternalTarget(rawTarget)) {
        continue;
      }
      const target = rawTarget.split('#')[0].split('?')[0];
      if (target === '' || !target.endsWith('.md')) {
        continue;
      }
      const key = `${index}:${target}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      if (!existsSync(resolve(dirname(absolute), target))) {
        violations.push({
          file: rel,
          rule: 'link',
          detail: `第 ${index + 1} 行：链接目标不存在（${target}）`,
        });
      }
    }
  }
}

function checkBannedTerms(rel, source, violations) {
  const lines = source.split(/\r?\n/u);
  const reported = new Set();
  for (const [index, line] of lines.entries()) {
    const lower = line.toLowerCase();
    for (const term of BANNED_TERMS) {
      if (!lower.includes(term) || reported.has(term)) {
        continue;
      }
      reported.add(term);
      violations.push({
        file: rel,
        rule: 'banned-term',
        detail: `第 ${index + 1} 行：命中禁词「${term}」`,
      });
    }
  }
}

function parseFrontmatter(source) {
  const lines = source.split(/\r?\n/u);
  if (lines[0]?.trim() !== '---') {
    return null;
  }
  const keys = [];
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === '---') {
      return keys;
    }
    const match = FRONTMATTER_KEY_PATTERN.exec(line);
    if (match !== null) {
      keys.push(match[1]);
    }
  }
  return null;
}

function checkFrontmatter(rel, source, violations) {
  const keys = parseFrontmatter(source);
  const expected = ['name', 'description'];
  if (keys === null) {
    violations.push({ file: rel, rule: 'frontmatter', detail: '缺少 frontmatter 块' });
    return;
  }
  const sorted = [...keys].sort();
  if (sorted.length !== expected.length || sorted[0] !== 'description' || sorted[1] !== 'name') {
    violations.push({
      file: rel,
      rule: 'frontmatter',
      detail: `frontmatter 键必须恰为 name 与 description，实际为：${keys.join(', ') || '空'}`,
    });
  }
}

function checkPlaybookTable(root, violations) {
  const skillPath = join(root, 'skills', 'zi-mode', 'SKILL.md');
  if (!existsSync(skillPath)) {
    return;
  }

  const source = readFileSync(skillPath, 'utf8');
  const listed = new Set();
  for (const match of source.matchAll(/playbooks\/([A-Za-z0-9_-]+)\.md/gu)) {
    listed.add(match[1]);
  }

  for (const name of SUBSET_PLAYBOOKS) {
    if (!listed.has(name)) {
      violations.push({
        file: 'skills/zi-mode/SKILL.md',
        rule: 'playbook-table',
        detail: `路由表缺少 playbook：${name}`,
      });
    }
    if (!existsSync(join(root, 'skills', 'zi-mode', 'playbooks', `${name}.md`))) {
      violations.push({
        file: 'skills/zi-mode/SKILL.md',
        rule: 'playbook-table',
        detail: `路由表引用的文件不存在：playbooks/${name}.md`,
      });
    }
  }

  for (const name of listed) {
    if (!SUBSET_PLAYBOOKS.includes(name)) {
      violations.push({
        file: 'skills/zi-mode/SKILL.md',
        rule: 'playbook-table',
        detail: `路由表列出了子集外 playbook：${name}`,
      });
    }
  }

  const playbooksDir = join(root, 'skills', 'zi-mode', 'playbooks');
  if (existsSync(playbooksDir) && statSync(playbooksDir).isDirectory()) {
    for (const entry of readdirSync(playbooksDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) {
        continue;
      }
      const name = entry.name.slice(0, -'.md'.length);
      if (!SUBSET_PLAYBOOKS.includes(name)) {
        violations.push({
          file: `skills/zi-mode/playbooks/${entry.name}`,
          rule: 'playbook-table',
          detail: `playbooks 目录存在未列入路由表的孤儿文件：${entry.name}`,
        });
      }
    }
  }
}

function prHeadings(root) {
  const templatePath = join(root, 'skills', 'zi-guardrails', 'assets', 'github', 'pull_request_template.md');
  if (!existsSync(templatePath)) {
    return FALLBACK_PR_HEADINGS;
  }
  const headings = [];
  for (const line of readFileSync(templatePath, 'utf8').split(/\r?\n/u)) {
    const match = /^##\s+(.+?)\s*$/u.exec(line);
    if (match !== null) {
      headings.push(match[1]);
    }
  }
  return headings.length === 0 ? FALLBACK_PR_HEADINGS : headings;
}

function checkPrAlignment(root, violations) {
  const workerPath = join(root, 'skills', 'zi-mode', 'worker.md');
  if (!existsSync(workerPath)) {
    return;
  }

  const headings = prHeadings(root);
  const lines = readFileSync(workerPath, 'utf8').split(/\r?\n/u);
  let cursor = 0;
  for (const heading of headings) {
    const found = lines.findIndex((line, index) => index >= cursor && line.trim() === `## ${heading}`);
    if (found === -1) {
      violations.push({
        file: 'skills/zi-mode/worker.md',
        rule: 'pr-alignment',
        detail: `缺少或顺序错误的 PR 标题：## ${heading}（须与 guardrails 模板一致）`,
      });
      return;
    }
    cursor = found + 1;
  }
}

export function checkRefs(root) {
  const violations = [];
  for (const absolute of scanFiles(root)) {
    const rel = relativePath(root, absolute);
    const source = readFileSync(absolute, 'utf8');
    checkLinks(rel, absolute, source, violations);
    checkBannedTerms(rel, source, violations);
    if (absolute.endsWith(`${sep}SKILL.md`)) {
      checkFrontmatter(rel, source, violations);
    }
  }
  checkPlaybookTable(root, violations);
  checkPrAlignment(root, violations);
  return { violations };
}

export async function runCli(argv, io = {}) {
  const cwd = io.cwd ?? process.cwd();
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  let root = cwd;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--root') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        stderr.write('--root 缺少取值\n');
        return 2;
      }
      root = resolve(cwd, value);
      index += 1;
      continue;
    }
    stderr.write(`未识别参数：${token}\n`);
    return 2;
  }

  if (!existsSync(root) || !statSync(root).isDirectory()) {
    stderr.write(`root 不存在或不是目录：${root}\n`);
    return 2;
  }

  const { violations } = checkRefs(root);
  if (violations.length === 0) {
    stdout.write('check-refs: 0 违规\n');
    return 0;
  }

  for (const violation of violations) {
    stderr.write(`${violation.file} [${violation.rule}] ${violation.detail}\n`);
  }
  stderr.write(`check-refs: ${violations.length} 违规\n`);
  return 1;
}

const entry = process.argv[1];
if (entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runCli(process.argv.slice(2));
}
