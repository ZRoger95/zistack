function ghJson(runGh, args) {
  try {
    const result = runGh(args);
    if (result === undefined || result.status !== 0) {
      return null;
    }
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

function ruleOfType(rules, type) {
  return rules.find((rule) => rule?.type === type) ?? null;
}

export function webRulesetChecklist() {
  return [
    '打开仓库 Settings → General，确认 Allow auto-merge 与 Automatically delete head branches 已开启',
    '打开 Rules → Rulesets，确认保护默认分支的规则已启用，目标为 default branch',
    '确认规则里的 required status checks 填的是 CI 的 job 名 check',
    '确认 allowed merge methods 只有 squash，并另加 deletion 与 non-fast-forward 两条规则',
  ];
}

export function auditRuleset(repo, runGh) {
  const findings = [];
  const rulesets = ghJson(runGh, ['api', `repos/${repo}/rulesets`]);

  if (!Array.isArray(rulesets)) {
    return {
      status: 'unavailable',
      findings: [{ level: 'warn', text: '未能读取仓库规则：命令行未登录、无网络或仓库不在 GitHub，标记为未检测（不算失败）' }],
      reason: 'rulesets-unavailable',
    };
  }

  const branchRules = [];
  for (const summary of rulesets) {
    if (summary?.target !== 'branch') {
      continue;
    }
    const detail = ghJson(runGh, ['api', `repos/${repo}/rulesets/${summary.id}`]);
    const rules = Array.isArray(detail?.rules) ? detail.rules : [];
    branchRules.push({ name: summary.name ?? String(summary.id), rules });
  }

  if (branchRules.length === 0) {
    findings.push({ level: 'missing', text: '未发现作用于分支的 ruleset：默认分支仍可能被直推' });
  }

  const merged = branchRules.flatMap((entry) => entry.rules);
  const pullRequest = ruleOfType(merged, 'pull_request');
  if (pullRequest === null) {
    findings.push({ level: 'missing', text: '规则缺少 pull_request：允许直接 push 到默认分支' });
  } else {
    const methods = pullRequest.parameters?.allowed_merge_methods ?? [];
    if (!Array.isArray(methods) || methods.length !== 1 || methods[0] !== 'squash') {
      findings.push({ level: 'missing', text: `allowed merge methods 不只 squash（当前：${methods.join(', ') || '未限制'}）` });
    } else {
      findings.push({ level: 'ok', text: 'allowed merge methods 只有 squash' });
    }
  }

  const statusChecks = ruleOfType(merged, 'required_status_checks');
  const contexts = (statusChecks?.parameters?.required_status_checks ?? []).map((entry) => entry?.context);
  if (!contexts.includes('check')) {
    findings.push({ level: 'missing', text: '必过检查未包含 check：CI 失败也可能被合并' });
  } else {
    findings.push({ level: 'ok', text: '必过检查包含 check' });
  }

  for (const [type, label] of [
    ['deletion', 'deletion（禁止删除默认分支）'],
    ['non_fast_forward', 'non_fast_forward（禁止强推）'],
  ]) {
    if (ruleOfType(merged, type) === null) {
      findings.push({ level: 'missing', text: `规则缺少 ${label}` });
    } else {
      findings.push({ level: 'ok', text: `已启用 ${label}` });
    }
  }

  const settings = ghJson(runGh, ['api', `repos/${repo}`]);
  if (settings === null) {
    findings.push({ level: 'warn', text: '未能读取仓库设置：allow_auto_merge 与 delete_branch_on_merge 标记为未检测' });
  } else {
    if (settings.allow_auto_merge !== true) {
      findings.push({ level: 'missing', text: '仓库未开启 Allow auto-merge，请到 Settings → General 打开' });
    } else {
      findings.push({ level: 'ok', text: 'Allow auto-merge 已开启' });
    }
    if (settings.delete_branch_on_merge !== true) {
      findings.push({ level: 'missing', text: '仓库未开启 Automatically delete head branches，请到 Settings → General 打开' });
    } else {
      findings.push({ level: 'ok', text: 'Automatically delete head branches 已开启' });
    }
  }

  return { status: 'checked', findings };
}

export function renderAuditFindings(audit) {
  if (audit === null || audit === undefined) {
    return [];
  }
  if (audit.status === 'unavailable') {
    return audit.findings.map((item) => `仓库规则：${item.text}`);
  }
  return audit.findings
    .filter((item) => item.level === 'missing')
    .map((item) => `仓库规则：${item.text}`);
}
