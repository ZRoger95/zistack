import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const REQUIRED_FIELDS = [
  'harness',
  'detected-at',
  'scheduler',
  'subagent-tool',
  'can-select-model',
  'headless-clis',
  'capability-source',
];

export function bindingPath(root, name) {
  return join(root, '.agents', 'bindings', `${name}.md`);
}

function renderBinding(info, detectedAt) {
  return [
    `# ${info.name}`,
    '',
    `- harness: ${info.name}`,
    `- detected-at: ${detectedAt}`,
    `- last-used-at: ${detectedAt}`,
    `- origin-source: ${info.capabilitySource ?? 'assumed'}`,
    `- subagent-tool: ${info.subagentTool ?? 'none'}`,
    `- can-select-model: ${info.canSelectModel ? 'yes' : 'no'}`,
    `- headless-clis: ${info.headlessClis.length === 0 ? 'none' : info.headlessClis.join(', ')}`,
    `- scheduler: ${info.scheduler}`,
    `- capability-source: ${info.capabilitySource ?? 'assumed'}`,
    '- skills-path: .agents/skills',
    '',
  ].join('\n');
}

function parseFields(path) {
  const fields = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/u)) {
    const match = /^- ([\w-]+):\s*(.*)$/u.exec(line);
    if (match !== null) {
      fields[match[1]] = match[2];
    }
  }
  return fields;
}

function parseBinding(path, now) {
  const fields = parseFields(path);
  for (const key of REQUIRED_FIELDS) {
    if (fields[key] === undefined) {
      return null;
    }
  }

  const detectedAt = Date.parse(fields['detected-at']);
  if (Number.isNaN(detectedAt) || now.getTime() - detectedAt > MAX_AGE_MS) {
    return null;
  }

  return {
    canSelectModel: fields['can-select-model'] === 'yes',
    capabilitySource: fields['capability-source'],
    detectedAt: fields['detected-at'],
    harness: fields.harness,
    headlessClis: fields['headless-clis'] === 'none' ? [] : fields['headless-clis'].split(', ').filter(Boolean),
    lastUsedAt: fields['last-used-at'] ?? null,
    name: fields.harness,
    originSource: fields['origin-source'] ?? 'user',
    path,
    scheduler: fields.scheduler,
    subagentTool: fields['subagent-tool'] === 'none' ? null : fields['subagent-tool'],
  };
}

export function writeBinding(root, info, now = new Date()) {
  const path = bindingPath(root, info.name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, renderBinding(info, now.toISOString()));
  return path;
}

export function readBinding(root, name, now = new Date()) {
  const path = bindingPath(root, name);
  return existsSync(path) ? parseBinding(path, now) : null;
}

export function readBindings(root, now = new Date()) {
  const dir = join(root, '.agents', 'bindings');
  if (!existsSync(dir)) {
    return [];
  }

  const bindings = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.md') || file === 'unknown.md') {
      continue;
    }
    const binding = parseBinding(join(dir, file), now);
    if (binding !== null) {
      bindings.push(binding);
    }
  }
  return bindings;
}

export function touchBinding(path, now = new Date()) {
  const source = readFileSync(path, 'utf8');
  const line = `- last-used-at: ${now.toISOString()}`;
  let next;

  if (/^- last-used-at:.*$/mu.test(source)) {
    next = source.replace(/^- last-used-at:.*$/mu, line);
  } else if (/^- skills-path:.*$/mu.test(source)) {
    next = source.replace(/^- skills-path:.*$/mu, `${line}\n$&`);
  } else {
    next = `${source.replace(/\n*$/u, '')}\n${line}\n`;
  }

  writeFileSync(path, next);
  return path;
}
