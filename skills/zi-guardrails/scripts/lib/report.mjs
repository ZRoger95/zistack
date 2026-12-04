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

function predictLines(predict) {
  if (predict === null || predict === undefined) {
    return { head: [], build: [], env: [] };
  }

  const head = [];
  if (typeof predict.sourceComments === 'number') {
    head.push(`source-comments：${predict.sourceComments} 条（域 src/**/*.{js,jsx,ts,tsx}）`);
  }
  if (typeof predict.cssComments === 'number') {
    head.push(`CSS 注释：${predict.cssComments} 条（域 src/**/*.css）`);
  }
  const uncovered = predict.uncoveredFiles ?? [];
  for (const item of uncovered) {
    if (item.count > 0) {
      head.push(`${item.ext} 未覆盖 ${item.count} 个文件（本期不检查、不计入预判）`);
    }
  }
  const style = predict.style;
  if (style !== undefined) {
    head.push(
      style.decided
        ? `风格：semi:${style.semi}（${style.withSemi}/${style.total} 行带分号）`
        : `风格：无法判定（样本 ${style.total} 行，保持默认 semi:true）`,
    );
  }

  const build = [];
  const scripts = predict.buildScripts ?? [];
  if (scripts.length > 0) {
    build.push('以下脚本可能写出仓库内文件；若如此，请把产物路径加进 .prettierignore：');
    for (const script of scripts) {
      build.push(`  ${script}`);
    }
  }

  const env = [...(predict.envNotes ?? [])];

  return { head, build, env };
}

export function renderReport({ detection, plan, options = {}, manual = [], notes = [], predict = null }) {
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

  const conflicts = plan.conflicts.map(({ asset, reason }) =>
    typeof reason === 'string' && reason !== 'differs'
      ? `${asset.path}：${reason}`
      : `${asset.path}：已有文件内容不同，默认不覆盖；人工合并或显式加 --force`,
  );
  lines.push(HEADINGS[2], '', ...bullets(conflicts), '');

  const items = [...manual, ...notes, ...toolsManual(tools)];
  lines.push(HEADINGS[3], '', ...bullets([...new Set(items)]), '');

  const optional = predictLines(predict);
  if (optional.head.length > 0) {
    lines.push('## 预计首次 check', '', ...bullets(optional.head, '- 无'), '');
  }
  if (optional.build.length > 0) {
    lines.push('## 生成物与格式检查', '', ...optional.build.map((item) => `- ${item}`), '');
  }
  if (optional.env.length > 0) {
    lines.push('## 运行环境提示', '', ...bullets(optional.env, '- 无'), '');
  }

  return lines.join('\n');
}
