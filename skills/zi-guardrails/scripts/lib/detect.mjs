import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const NEUTRAL_ENTRIES = new Set(['.git', '.gitignore', '.agents', '.claude', '.cursor', '.qoder', '.trae']);

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

function readBranch(root) {
  const head = readText(join(root, '.git', 'HEAD')).trim();
  const match = /^ref:\s*refs\/heads\/(.+)$/u.exec(head);
  if (match === null) {
    return null;
  }
  const name = match[1].trim();
  return name === 'master' || name === 'main' ? name : null;
}

function readPnpm(root) {
  return existsSync(join(root, 'pnpm-lock.yaml'));
}

function readGitHub(root) {
  if (existsSync(join(root, '.github'))) {
    return true;
  }
  return readText(join(root, '.git', 'config')).includes('github.com');
}

function readIsEmpty(root) {
  try {
    return readdirSync(root).every((name) => NEUTRAL_ENTRIES.has(name));
  } catch {
    return false;
  }
}

function defaultRunGh() {
  try {
    const result = spawnSync('gh', ['auth', 'status'], { encoding: 'utf8', shell: false });
    return result.status === 0;
  } catch {
    return false;
  }
}

export function detect(root, deps = {}) {
  const runGh = deps.runGh ?? defaultRunGh;
  const isNode = existsSync(join(root, 'package.json'));
  const pkg = isNode ? readJson(join(root, 'package.json')) : null;
  const merged = {
    ...(pkg?.dependencies ?? {}),
    ...(pkg?.devDependencies ?? {}),
  };
  const hasTsconfig = existsSync(join(root, 'tsconfig.json'));
  const branch = readBranch(root);

  return {
    isNode,
    isEmpty: readIsEmpty(root),
    profile: hasTsconfig ? 'ts' : 'js',
    hasReact: Object.hasOwn(merged, 'react'),
    pm: readPnpm(root) ? 'pnpm' : 'npm',
    branch,
    hasGit: existsSync(join(root, '.git')),
    hasGitHub: readGitHub(root),
    tools: runGh() ? 'gh' : 'web',
  };
}

export function describeDetection(detection) {
  return [
    `- 项目类型：${detection.isNode ? 'Node 项目（package.json 存在）' : detection.isEmpty ? '空目录（将写入最小骨架）' : '非 Node 项目（缺少 package.json）'}`,
    `- profile：${detection.profile}（${detection.profile === 'ts' ? 'tsconfig.json 存在' : '未发现 tsconfig.json'}）`,
    `- 包管理器：${detection.pm}（${detection.pm === 'pnpm' ? 'pnpm-lock.yaml 存在' : '未发现 pnpm-lock.yaml'}）`,
    `- 分支：${detection.branch ?? '未知（.git/HEAD 不可判定）'}`,
    `- GitHub：${detection.hasGitHub ? '是（.github/ 或远端地址）' : '否'}`,
    `- 工具档位：${detection.tools}（${detection.tools === 'gh' ? '命令行已登录' : '未检测到可用的命令行登录态'}）`,
  ].join('\n');
}
