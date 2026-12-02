import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function bindingPath(root, name) {
  return join(root, '.agents', 'bindings', `${name}.md`);
}

function renderBinding(info, detectedAt) {
  return [
    `# ${info.name}`,
    '',
    `- harness: ${info.name}`,
    `- detected-at: ${detectedAt}`,
    `- subagent-tool: ${info.subagentTool ?? 'none'}`,
    `- can-select-model: ${info.canSelectModel ? 'yes' : 'no'}`,
    `- headless-clis: ${info.headlessClis.length === 0 ? 'none' : info.headlessClis.join(', ')}`,
    `- scheduler: ${info.scheduler}`,
    `- capability-source: ${info.capabilitySource ?? 'assumed'}`,
    '- skills-path: .agents/skills',
    '',
  ].join('\n');
}

export function writeBinding(root, info, now = new Date()) {
  const path = bindingPath(root, info.name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, renderBinding(info, now.toISOString()));
  return path;
}

export function readBinding(root, name, now = new Date()) {
  const path = bindingPath(root, name);
  if (!existsSync(path)) {
    return null;
  }

  const fields = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/u)) {
    const match = /^- ([\w-]+):\s*(.*)$/u.exec(line);
    if (match !== null) {
      fields[match[1]] = match[2];
    }
  }

  for (const key of [
    'harness',
    'detected-at',
    'scheduler',
    'subagent-tool',
    'can-select-model',
    'headless-clis',
    'capability-source',
  ]) {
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
    headlessClis: fields['headless-clis'] === 'none' ? [] : fields['headless-clis'].split(', ').filter(Boolean),
    name: fields.harness,
    scheduler: fields.scheduler,
    subagentTool: fields['subagent-tool'] === 'none' ? null : fields['subagent-tool'],
  };
}
