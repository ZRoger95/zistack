const VALUE_FLAGS = new Map([
  ['--target', 'target'],
  ['--profile', 'profile'],
  ['--pm', 'pm'],
  ['--branch', 'branch'],
  ['--with', 'with'],
  ['--tools', 'tools'],
  ['--scaffold', 'scaffold'],
  ['--out', 'out'],
]);

const BOOLEAN_FLAGS = new Map([
  ['--audit', 'audit'],
  ['--apply', 'apply'],
  ['--force', 'force'],
  ['--patch-package-json', 'patch'],
]);

const PROFILES = new Set(['auto', 'ts', 'js']);
const PMS = new Set(['auto', 'npm', 'pnpm']);
const BRANCHES = new Set(['auto', 'master', 'main']);
const TOOLS = new Set(['auto', 'gh', 'web', 'none']);
const SCAFFOLDS = new Set(['node-ts', 'node-js']);
const CAPABILITIES = new Set(['smoke', 'fuzz', 'docs', 'pr-gate', 'react']);

const DEFAULTS = {
  target: '.',
  profile: 'auto',
  pm: 'auto',
  branch: 'auto',
  with: [],
  tools: 'auto',
  scaffold: null,
  mode: 'audit',
  force: false,
  patchPackageJson: false,
  out: null,
};

function fail(error) {
  return { ok: false, error };
}

export function parseArgs(argv) {
  const options = { ...DEFAULTS, with: [] };
  let modeExplicit = false;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const equals = token.startsWith('--') ? token.indexOf('=') : -1;
    const flag = equals === -1 ? token : token.slice(0, equals);
    const inline = equals === -1 ? null : token.slice(equals + 1);

    if (BOOLEAN_FLAGS.has(flag)) {
      if (inline !== null) {
        return fail(`${flag} 不接受取值`);
      }
      const name = BOOLEAN_FLAGS.get(flag);
      if (name === 'patch') {
        options.patchPackageJson = true;
        continue;
      }
      options[name] = true;
      if (name === 'audit' || name === 'apply') {
        if (modeExplicit && options.mode !== name) {
          return fail('--audit 与 --apply 只能选一个');
        }
        modeExplicit = true;
        options.mode = name;
      }
      continue;
    }

    if (!VALUE_FLAGS.has(flag)) {
      return fail(`未识别参数：${token}`);
    }

    const name = VALUE_FLAGS.get(flag);
    let value = inline;
    if (value === null) {
      value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        return fail(`${flag} 缺少取值`);
      }
      index += 1;
    }

    if (name === 'with') {
      const items = value
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== '');
      const unknown = items.find((item) => !CAPABILITIES.has(item));
      if (unknown !== undefined) {
        return fail(`未识别的能力：${unknown}（可选：${[...CAPABILITIES].join(', ')}）`);
      }
      options.with = [...new Set(items)];
      continue;
    }

    const allowed = { branch: BRANCHES, pm: PMS, profile: PROFILES, scaffold: SCAFFOLDS, tools: TOOLS }[name];
    if (allowed !== undefined && !allowed.has(value)) {
      return fail(`${flag} 只接受：${[...allowed].join(' | ')}，收到：${value}`);
    }
    options[name] = value;
  }

  return options;
}
