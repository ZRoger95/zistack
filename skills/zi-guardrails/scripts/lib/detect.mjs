import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const NEUTRAL_ENTRIES = new Set(['.git', '.gitignore', '.agents', '.claude', '.cursor', '.qoder', '.trae']);

// 只认根目录标记文件，顺序即优先级：同时存在时按最靠前的栈判定。
const STACK_MARKERS = [
  ['node', ['package.json']],
  ['python', ['pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile']],
  ['rust', ['Cargo.toml']],
  ['go', ['go.mod']],
  ['java', ['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts']],
  ['dotnet', []],
  ['php', ['composer.json']],
  ['ruby', ['Gemfile']],
];

const DOTNET_SUFFIXES = ['.csproj', '.sln', '.fsproj'];

function detectStack(root) {
  for (const [stack, markers] of STACK_MARKERS) {
    const hit = markers.find((marker) => existsSync(join(root, marker)));
    if (hit !== undefined) {
      return { stack, stackEvidence: hit };
    }
  }

  let entries = [];
  try {
    entries = readdirSync(root);
  } catch {
    entries = [];
  }
  const dotnet = entries.find((name) => DOTNET_SUFFIXES.some((suffix) => name.endsWith(suffix)));
  if (dotnet !== undefined) {
    return { stack: 'dotnet', stackEvidence: dotnet };
  }
  return { stack: 'unknown', stackEvidence: null };
}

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
  return existsSync(join(root, '.github'));
}

function readRemoteUrl(root) {
  try {
    const result = spawnSync('git', ['-C', root, 'remote', 'get-url', 'origin'], { encoding: 'utf8', shell: false });
    if (result.status === 0 && typeof result.stdout === 'string' && result.stdout.trim() !== '') {
      return result.stdout.trim();
    }
  } catch {
    // git 不可用时退回读 .git/config
  }
  const config = readText(join(root, '.git', 'config'));
  const match = /\[remote "origin"\][^[]*?url\s*=\s*(\S+)/u.exec(config);
  return match === null ? null : match[1];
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
  const remoteUrl = readRemoteUrl(root);
  const isEmpty = readIsEmpty(root);
  const { stack, stackEvidence } = isEmpty ? { stack: 'empty', stackEvidence: null } : detectStack(root);

  return {
    isNode,
    isEmpty,
    profile: hasTsconfig ? 'ts' : 'js',
    stack,
    stackEvidence,
    hasReact: Object.hasOwn(merged, 'react'),
    hasSvelte: Object.hasOwn(merged, 'svelte'),
    hasVue: Object.hasOwn(merged, 'vue'),
    pm: readPnpm(root) ? 'pnpm' : 'npm',
    branch,
    hasGit: existsSync(join(root, '.git')),
    hasGitHub: readGitHub(root),
    hasRemote: remoteUrl !== null,
    remoteUrl,
    tools: runGh() ? 'gh' : 'web',
  };
}

export function describeDetection(detection) {
  const stackText =
    detection.scaffolded !== undefined
      ? `空目录（按 --scaffold ${detection.scaffolded} 写入最小骨架）`
      : detection.stack === 'empty'
        ? '空目录（先建项目，或显式 --scaffold node-ts|node-js）'
        : detection.stackEvidence === null || detection.stackEvidence === undefined
          ? `${detection.stack}（未命中标记文件）`
          : `${detection.stack}（${detection.stackEvidence}）`;
  const typeText =
    detection.scaffolded !== undefined
      ? '空目录起步（本次写入最小骨架）'
      : detection.isNode
        ? 'Node 项目（package.json 存在）'
        : detection.isEmpty
          ? '空目录（未写入任何文件）'
          : '非 Node 项目';
  return [
    `- 项目类型：${typeText}`,
    `- 栈：${stackText}`,
    `- profile：${detection.profile}（${
      detection.scaffolded !== undefined
        ? '--scaffold 指定'
        : detection.profile === 'ts'
          ? 'tsconfig.json 存在'
          : '未发现 tsconfig.json'
    }）`,
    `- 包管理器：${detection.pm}（${detection.pm === 'pnpm' ? 'pnpm-lock.yaml 存在' : '未发现 pnpm-lock.yaml'}）`,
    `- 分支：${detection.branch ?? '未知（.git/HEAD 不可判定）'}`,
    `- GitHub：${
      detection.hasGitHub
        ? '是（.github/）'
        : detection.hasRemote === true && /github\.com/u.test(detection.remoteUrl ?? '')
          ? '是（远端地址）'
          : '否'
    }`,
    `- 工具档位：${detection.tools}（${detection.tools === 'gh' ? '命令行已登录' : '未检测到可用的命令行登录态'}）`,
  ].join('\n');
}

export function stackLabel(stack) {
  const labels = {
    node: 'Node / TypeScript',
    python: 'Python',
    rust: 'Rust',
    go: 'Go',
    java: 'Java / JVM',
    dotnet: '.NET',
    php: 'PHP',
    ruby: 'Ruby',
    unknown: '未识别',
  };
  return labels[stack] ?? stack;
}
