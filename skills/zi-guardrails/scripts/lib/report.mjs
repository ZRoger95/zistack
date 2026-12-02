import { describeDetection } from './detect.mjs';
import { webRulesetChecklist } from './ruleset-audit.mjs';

const HEADINGS = ['## 已就绪', '## 本次写入', '## 冲突待决定', '## 需要人补的项'];

function bullets(items, emptyText = '- 无') {
  if (items.length === 0) {
    return [emptyText];
  }
  return items.map((item) => `- ${item}`);
}

function toolsManual(tools) {
  if (tools === 'web') {
    return webRulesetChecklist();
  }
  if (tools === 'gh') {
    return ['确认 Allow auto-merge 已开启（脚本无法代为打开，需在 Settings → General 勾选）'];
  }
  return [];
}

export function renderReport({ detection, plan, options = {}, manual = [], notes = [] }) {
  const mode = options.mode ?? 'audit';
  const tools = options.tools ?? detection.tools;
  const lines = [
    '# 工程护栏报告',
    '',
    `- 模式：${mode === 'apply' ? 'apply（写入缺失文件）' : 'audit（只读体检）'}`,
    describeDetection({ ...detection, tools }),
    '',
  ];

  lines.push(HEADINGS[0], '', ...bullets(plan.ready.map((asset) => asset.path)), '');
  lines.push(
    HEADINGS[1],
    '',
    ...bullets(plan.write.map((asset) => asset.path), mode === 'apply' ? '- 无' : '- 无（audit 不写入）'),
    '',
  );

  const conflicts = plan.conflicts.map(
    ({ asset }) => `${asset.path}：已有文件内容不同，默认不覆盖；人工合并或显式加 --force`,
  );
  lines.push(HEADINGS[2], '', ...bullets(conflicts), '');

  const items = [...manual, ...notes, ...toolsManual(tools)];
  lines.push(HEADINGS[3], '', ...bullets([...new Set(items)]), '');

  return lines.join('\n');
}
