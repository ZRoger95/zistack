import { existsSync } from 'node:fs';
import { join } from 'node:path';

// 本表是“假设默认值”，不是实时探测结果。真实能力以运行环境探测或用户刷新为准；
// qoder / trae 无真实验证依据，统一给保守值（不选模型、无子代理、退本地脚本），标“待验证”。
const PROFILES = {
  doubao: { canSelectModel: false, headlessClis: [], scheduler: 'native', subagentTool: 'create_agent' },
  qoder: { canSelectModel: false, headlessClis: [], scheduler: 'local-script', subagentTool: null },
  trae: { canSelectModel: false, headlessClis: [], scheduler: 'local-script', subagentTool: null },
  'claude-code': { canSelectModel: true, headlessClis: ['claude'], scheduler: 'local-script', subagentTool: 'Agent' },
  cursor: { canSelectModel: true, headlessClis: [], scheduler: 'local-script', subagentTool: 'Task' },
  unknown: { canSelectModel: false, headlessClis: [], scheduler: 'local-script', subagentTool: null },
};

const KNOWN = ['doubao', 'qoder', 'trae', 'claude-code', 'cursor'];

export const HARNESS_NAMES = [...KNOWN, 'unknown'];

function pick(signals) {
  for (const name of KNOWN) {
    if (signals.includes(name)) {
      return name;
    }
  }
  return 'unknown';
}

function dirSignals(dirs) {
  return dirs.flatMap((dir) => {
    const normalized = dir.replace(/\\/gu, '/').replace(/\/+$/u, '');
    return [
      normalized.includes('.claude') ? 'claude-code' : null,
      normalized.includes('.cursor') ? 'cursor' : null,
      normalized.includes('.qoder') ? 'qoder' : null,
      normalized.includes('.trae') ? 'trae' : null,
    ].filter((name) => name !== null);
  });
}

export function detectHarness(env = {}) {
  const markers = env.markers ?? [];
  const tools = env.tools ?? [];
  const dirs = env.dirs ?? [];

  const markerName = pick(markers);
  const toolName = pick(tools.flatMap((tool) => KNOWN.filter((name) => tool.toLowerCase().includes(name))));
  const dirName = pick(dirSignals(dirs));

  const name = markerName !== 'unknown' ? markerName : toolName !== 'unknown' ? toolName : dirName;
  return { name, ...PROFILES[name] };
}

function envMarkers() {
  // 环境变量名前缀是启发式信号，不是官方约定：只用来提高命中率，判不准时仍落到 unknown，
  // 由 --harness / ZISTACK_HARNESS 显式覆盖。未验证的 qoder / trae 标记同样只作提示。
  const keys = Object.keys(process.env);
  const prefixes = [
    ['doubao', /^DOUBAO/u],
    ['qoder', /^QODER/u],
    ['trae', /^TRAE/u],
    ['claude-code', /^CLAUDE/u],
    ['cursor', /^CURSOR/u],
  ];
  return prefixes.filter(([, pattern]) => keys.some((key) => pattern.test(key))).map(([name]) => name);
}

export function collectEnv(target) {
  const dirs = ['.cursor', '.claude', '.qoder', '.trae'].filter((dir) => existsSync(join(target, dir)));
  const tools = (process.env.ZISTACK_TOOLS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
  return { dirs, markers: envMarkers(), tools };
}

export function hasSignals(env = {}) {
  return (env.markers?.length ?? 0) + (env.tools?.length ?? 0) + (env.dirs?.length ?? 0) > 0;
}
