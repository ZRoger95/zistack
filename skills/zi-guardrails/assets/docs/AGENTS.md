# AGENTS.md

本文件只放每次会话必读的工程规则与索引；用法、设计与细节各归其层，不在这里复述。

## 技能索引

非平凡任务先读技能正文再动手：

- 工程护栏（新项目初始化、给已有项目补 lint/CI/PR 门禁）：[.agents/skills/zi-guardrails/SKILL.md](.agents/skills/zi-guardrails/SKILL.md)
- 环境绑定（探测当前 harness、写绑定、安装技能）：[.agents/skills/zi-setup/SKILL.md](.agents/skills/zi-setup/SKILL.md)
- 工作流路由（非平凡任务先读）：[.agents/skills/zi-mode/SKILL.md](.agents/skills/zi-mode/SKILL.md)
- 评审团与候选烘焙：[.agents/skills/zi-panel/SKILL.md](.agents/skills/zi-panel/SKILL.md)

技能目录由安装脚本链接到 `.agents/skills/`；找不到时先运行 zi-setup。

## 底线约束

- 新能力先写设计（spec）再写计划（plan）再实现；修 bug 直接修，并补一个能复现的测试。
- 行为变更先写测试；纯函数层必须有单测。
- 能用 lint 或类型表达的规则不写进文档；写进文档的规则必须能判定。
- 提交信息遵循 Conventional Commits，提交前钩子对暂存文件跑 lint 与格式检查。
- 完成前跑 `{{PM}} run check`；只报告实际运行的命令和结果。
- 生成物不手改，改脚本或登记表。
- 文档分层：本文件只放每次必读规则，受 `check:docs` 体量上限约束。
- 不代用户提交或推送，除非任务明确要求。
- 非平凡任务先读 .agents/skills/zi-mode/SKILL.md 并按路由表选 playbook；无子代理环境顺序内联执行同一份步骤。

## 目录

```
src/             产品代码
scripts/         构建脚本与检查脚本（Node 原生 TypeScript）
tests/           单测
docs/            设计、计划与工程规范
.github/         CI 与 PR 模板
AGENTS.md        每次会话必读的规则与索引
```

## 命令

```bash
{{PM}} install
{{PM}} run lint
{{PM}} run format
{{PM}} run format:check
{{PM}} test
{{PM}} run check
node --experimental-strip-types scripts/checks/check-doc-budget.ts
```

## 改动流程

- **新增能力：** 在 `docs/superpowers/specs/` 写设计（现状、目标、非目标、已选方案与被放弃的方案），再在 `docs/superpowers/plans/` 写任务计划，然后实现；完成后把 spec 状态改为「已实现」，计划文件头标「已实现」。
- **修改现有行为：** 同步更新所属 spec 的现状描述与受影响的用户文档。
- **修 bug：** 能直接定位就直接修，补一个能复现的测试；不新建设计文档。
- **PR 正文：** 按 `.github/pull_request_template.md` 的四段填写；CI 校验四个标题齐全且「验证」非空。
- **合并：** 只经 PR 合并到 `{{BRANCH}}`，不直接推送默认分支。
- **完成前：** 至少运行 `{{PM}} run check`；涉及构建时再跑构建命令。

## 文档治理

- 事实一处：根 AGENTS.md 只放每次会话必读规则；用法、工程细节、spec/plan 各归其层。
- spec 写当前状态与取舍（`待评审` / `已实现` / `已废弃`），plan 是执行记录，完成后在文件头标状态。
- 设计必须带取舍，不写实现流水账。

## 维护本文件

- 体量上限由 `scripts/checks/check-doc-budget.ts` 限制；新增规则先改现有条目，超限先删减或迁移。
