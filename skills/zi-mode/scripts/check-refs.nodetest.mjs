import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { checkRefs, runCli, SUBSET_PLAYBOOKS } from './check-refs.mjs';

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'zi-refs-'));
}

function writeFile(root, rel, content) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return path;
}

function skillFile(name, body = '') {
  return `---\nname: ${name}\ndescription: demo\n---\n\n# ${name}\n\n${body}\n`;
}

function capture() {
  const chunks = [];
  return { chunks, write: (chunk) => chunks.push(String(chunk)), text: () => chunks.join('') };
}

const FOUR_HEADINGS = [
  '# worker',
  '',
  '## 背景',
  '',
  '## 改动',
  '',
  '## 验证',
  '',
  '## 备注',
  '',
].join('\n');

function rulesOf(result, rule) {
  return result.violations.filter((item) => item.rule === rule);
}

describe('checkRefs 干净栈', () => {
  test('合法链接与四段标题零违规', () => {
    const root = tempRoot();
    writeFile(root, 'skills/principle-demo/SKILL.md', skillFile('principle-demo', '- 自检见 [本文件](./SKILL.md)。'));
    writeFile(root, 'skills/zi-mode/worker.md', FOUR_HEADINGS);

    const result = checkRefs(root);
    assert.deepEqual(result.violations, []);
  });

  test('目录不存在时跳过，不抛异常', () => {
    const root = tempRoot();
    assert.deepEqual(checkRefs(root).violations, []);
  });
});

describe('checkRefs link', () => {
  test('悬空 Markdown 链接与反引号路径各报一条', () => {
    const root = tempRoot();
    writeFile(
      root,
      'skills/zi-mode/playbooks/demo.md',
      '# demo\n\n- [缺失](./missing.md)\n- `references/none.md`\n',
    );

    const links = rulesOf(checkRefs(root), 'link');
    assert.equal(links.length, 2);
    assert.ok(links.every((item) => item.file === 'skills/zi-mode/playbooks/demo.md'));
  });

  test('外链与锚点不检查', () => {
    const root = tempRoot();
    writeFile(
      root,
      'skills/zi-reflect/SKILL.md',
      skillFile('zi-reflect', '- [站点](https://example.com/a.md)\n- [锚点](#小节)\n'),
    );
    assert.deepEqual(checkRefs(root).violations, []);
  });
});

describe('checkRefs playbook-table', () => {
  test('路由表缺一个 playbook 报违规', () => {
    const root = tempRoot();
    const listed = SUBSET_PLAYBOOKS.filter((name) => name !== 'opening-a-pr');
    const rows = listed.map((name) => `| 触发 | \`playbooks/${name}.md\` |`).join('\n');
    writeFile(root, 'skills/zi-mode/SKILL.md', skillFile('zi-mode', rows));
    for (const name of SUBSET_PLAYBOOKS) {
      writeFile(root, `skills/zi-mode/playbooks/${name}.md`, `# ${name}\n`);
    }

    const table = rulesOf(checkRefs(root), 'playbook-table');
    assert.equal(table.length, 1);
    assert.match(table[0].detail, /opening-a-pr/u);
  });

  test('playbooks 目录下孤儿文件报违规', () => {
    const root = tempRoot();
    const rows = SUBSET_PLAYBOOKS.map((name) => `| 触发 | \`playbooks/${name}.md\` |`).join('\n');
    writeFile(root, 'skills/zi-mode/SKILL.md', skillFile('zi-mode', rows));
    for (const name of SUBSET_PLAYBOOKS) {
      writeFile(root, `skills/zi-mode/playbooks/${name}.md`, `# ${name}\n`);
    }
    writeFile(root, 'skills/zi-mode/playbooks/legacy.md', '# legacy\n');

    const table = rulesOf(checkRefs(root), 'playbook-table');
    assert.equal(table.length, 1);
    assert.match(table[0].detail, /legacy/u);
  });
});

describe('checkRefs banned-term', () => {
  test('模型 slug、工具字段与已裁技能名都命中', () => {
    const root = tempRoot();
    writeFile(root, 'skills/zi-panel/SKILL.md', skillFile('zi-panel', '用 claude-opus-5-5 跑评审。'));
    writeFile(root, 'skills/zi-mode/note.md', '传入 subagent_type 字段。');
    writeFile(root, 'skills/zi-mode/playbooks/demo.md', '先开 arena 跑候选。');

    const banned = rulesOf(checkRefs(root), 'banned-term');
    const details = banned.map((item) => item.detail).join('\n');
    assert.match(details, /claude-/u);
    assert.match(details, /opus/u);
    assert.match(details, /subagent_type/u);
    assert.match(details, /arena/u);
  });
});

describe('checkRefs frontmatter', () => {
  test('多余键报违规', () => {
    const root = tempRoot();
    writeFile(
      root,
      'skills/zi-mode/SKILL.md',
      '---\nname: zi-mode\ndescription: demo\ndisable-model-invocation: true\n---\n\n# zi-mode\n',
    );

    const front = rulesOf(checkRefs(root), 'frontmatter');
    assert.equal(front.length, 1);
    assert.match(front[0].detail, /disable-model-invocation/u);
  });

  test('缺 name 或 description 报违规', () => {
    const root = tempRoot();
    writeFile(root, 'skills/zi-mode/SKILL.md', '---\nname: zi-mode\n---\n\n# zi-mode\n');
    assert.equal(rulesOf(checkRefs(root), 'frontmatter').length, 1);
  });
});

describe('checkRefs pr-alignment', () => {
  test('六段英文标题报违规', () => {
    const root = tempRoot();
    writeFile(
      root,
      'skills/zi-mode/worker.md',
      '## Why\n\n## What changed\n\n## Scope\n\n## Tradeoffs\n\n## Blast Radius\n\n## Verification\n',
    );
    assert.equal(rulesOf(checkRefs(root), 'pr-alignment').length, 1);
  });

  test('四段中文标题顺序正确通过，顺序错报违规', () => {
    const okRoot = tempRoot();
    writeFile(okRoot, 'skills/zi-mode/worker.md', FOUR_HEADINGS);
    assert.equal(rulesOf(checkRefs(okRoot), 'pr-alignment').length, 0);

    const badRoot = tempRoot();
    writeFile(
      badRoot,
      'skills/zi-mode/worker.md',
      '## 背景\n\n## 验证\n\n## 改动\n\n## 备注\n',
    );
    assert.equal(rulesOf(checkRefs(badRoot), 'pr-alignment').length, 1);
  });
});

describe('runCli', () => {
  test('干净栈退出 0', async () => {
    const root = tempRoot();
    writeFile(root, 'skills/principle-demo/SKILL.md', skillFile('principle-demo'));
    const stdout = capture();
    const code = await runCli(['--root', root], { cwd: root, stdout, stderr: capture() });
    assert.equal(code, 0);
    assert.match(stdout.text(), /0 违规/u);
  });

  test('有违规退出 1 并逐条打印', async () => {
    const root = tempRoot();
    writeFile(root, 'skills/zi-mode/note.md', '先开 arena。\n');
    const stderr = capture();
    const code = await runCli(['--root', root], { cwd: root, stdout: capture(), stderr });
    assert.equal(code, 1);
    assert.match(stderr.text(), /banned-term/u);
    assert.match(stderr.text(), /arena/u);
  });

  test('root 不存在退出 2，未知参数退出 2', async () => {
    const root = tempRoot();
    assert.equal(
      await runCli(['--root', join(root, 'nope')], { cwd: root, stdout: capture(), stderr: capture() }),
      2,
    );
    assert.equal(await runCli(['--bogus'], { cwd: root, stdout: capture(), stderr: capture() }), 2);
    assert.equal(await runCli(['--root'], { cwd: root, stdout: capture(), stderr: capture() }), 2);
  });
});
