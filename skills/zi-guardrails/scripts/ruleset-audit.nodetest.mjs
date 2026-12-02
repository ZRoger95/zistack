import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { auditRuleset, renderAuditFindings, webRulesetChecklist } from './lib/ruleset-audit.mjs';

function fakeGh(responses) {
  return (args) => {
    const key = args.slice(0, 2).join(' ');
    const value = responses[key];
    if (value === undefined) {
      return { status: 1, stderr: `unexpected: ${args.join(' ')}`, stdout: '' };
    }
    if (typeof value === 'string') {
      return { status: 0, stderr: '', stdout: value };
    }
    return { status: value.status ?? 0, stderr: value.stderr ?? '', stdout: value.stdout ?? '' };
  };
}

function detail(rules) {
  return JSON.stringify({ id: 1, name: 'protect', rules, target: 'branch' });
}

const PULL_REQUEST = {
  type: 'pull_request',
  parameters: { allowed_merge_methods: ['squash'] },
};

const STATUS_CHECKS = {
  type: 'required_status_checks',
  parameters: { required_status_checks: [{ context: 'check' }] },
};

describe('auditRuleset', () => {
  test('指出缺失的 deletion 与 non_fast_forward', () => {
    const runGh = fakeGh({
      'api repos/owner/repo': JSON.stringify({ allow_auto_merge: true, delete_branch_on_merge: true }),
      'api repos/owner/repo/rulesets': JSON.stringify([{ id: 1, name: 'protect', target: 'branch' }]),
      'api repos/owner/repo/rulesets/1': detail([PULL_REQUEST, STATUS_CHECKS]),
    });
    const result = auditRuleset('owner/repo', runGh);
    assert.equal(result.status, 'checked');
    const text = result.findings.map((finding) => finding.text).join('\n');
    assert.match(text, /deletion/u);
    assert.match(text, /non_fast_forward/u);
    assert.match(text, /squash/u);
    assert.match(text, /check/u);
  });

  test('规则齐全时不报缺失', () => {
    const runGh = fakeGh({
      'api repos/owner/repo': JSON.stringify({ allow_auto_merge: true, delete_branch_on_merge: true }),
      'api repos/owner/repo/rulesets': JSON.stringify([{ id: 1, name: 'protect', target: 'branch' }]),
      'api repos/owner/repo/rulesets/1': detail([
        PULL_REQUEST,
        STATUS_CHECKS,
        { type: 'deletion' },
        { type: 'non_fast_forward' },
      ]),
    });
    const result = auditRuleset('owner/repo', runGh);
    assert.equal(result.findings.filter((finding) => finding.level === 'missing').length, 0);
  });

  test('auto-merge 关闭时提示去 Settings', () => {
    const runGh = fakeGh({
      'api repos/owner/repo': JSON.stringify({ allow_auto_merge: false, delete_branch_on_merge: false }),
      'api repos/owner/repo/rulesets': JSON.stringify([{ id: 1, name: 'protect', target: 'branch' }]),
      'api repos/owner/repo/rulesets/1': detail([PULL_REQUEST, STATUS_CHECKS]),
    });
    const text = auditRuleset('owner/repo', runGh)
      .findings.map((finding) => finding.text)
      .join('\n');
    assert.match(text, /Allow auto-merge/u);
    assert.match(text, /Settings/u);
    assert.match(text, /delete head branches/u);
  });

  test('命令行不可用时标记未检测且不算失败', () => {
    const result = auditRuleset('owner/repo', () => ({ status: 1, stderr: 'not logged in', stdout: '' }));
    assert.equal(result.status, 'unavailable');
    const rendered = renderAuditFindings(result).join('\n');
    assert.match(rendered, /未检测/u);
    assert.doesNotMatch(rendered, /已通过/u);
  });

  test('只把缺失项写进报告，ok 项不刷屏', () => {
    const runGh = fakeGh({
      'api repos/owner/repo': JSON.stringify({ allow_auto_merge: true, delete_branch_on_merge: true }),
      'api repos/owner/repo/rulesets': JSON.stringify([{ id: 1, name: 'protect', target: 'branch' }]),
      'api repos/owner/repo/rulesets/1': detail([PULL_REQUEST]),
    });
    const rendered = renderAuditFindings(auditRuleset('owner/repo', runGh)).join('\n');
    assert.match(rendered, /deletion/u);
    assert.doesNotMatch(rendered, /allowed merge methods 只有 squash/u);
  });
});

describe('web 档清单', () => {
  test('给出人工核对项且不声称已通过', () => {
    const checklist = webRulesetChecklist();
    assert.ok(checklist.length >= 3);
    const text = checklist.join('\n');
    assert.match(text, /Rulesets/u);
    assert.match(text, /auto-merge/u);
    assert.doesNotMatch(text, /已通过/u);
  });
});
