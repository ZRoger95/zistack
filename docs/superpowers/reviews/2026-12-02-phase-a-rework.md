# zistack A 期返修清单（审核返回）

日期：2026-12-02
审核方：本会话（Doubao）
执行方：外部实现会话
依据：`docs/superpowers/specs/2026-12-02-zistack-design.md`、`docs/superpowers/plans/2026-12-02-zistack-phase-a.md`

## 总体结论

A 期机械护栏（zi-guardrails）通过验收。zi-setup 的能力绑定默认值有事实性错误，需修正后才宜供 B 期（评审团/并行/调度）依赖。本清单只列需返修项，已通过项不必重做。

## 已通过项（勿重复改动）

- `npm test` 51 全绿、`npm run test:checks` 47 全绿。
- zistack 自身 `--audit` exit 0、报告判 js/npm/master/web 正确、audit 后 git 状态零变化。
- Vue 项目 `--audit` exit 0、输出无 React/.tsx 条目。
- 二次 `--apply` 幂等（AGENTS.md hash + mtime 不变）；冲突 `--apply` exit 1 且原内容保留。
- 占位符仅 `{{PM}}/{{BRANCH}}/{{NODE_VERSION}}`。
- SKILL.md 与 references 正文中立，无工具专名/模型 slug。
- skills/ 与文档无本机绝对路径泄露（外部仓库路径用 `$WORKSPACE_IDEA`/`$USERPROFILE`）。

## 返修项

### R1（必改）：detect-harness.mjs 的 PROFILES 能力表有错

文件：`skills/zi-setup/scripts/lib/detect-harness.mjs` 第 4–11 行。

现状是写死的假设表，且几处与事实不符：

| harness | 字段 | 现值 | 应改为 | 理由 |
|---|---|---|---|---|
| claude-code | subagentTool | `'Task'` | `'Agent'` | Task 是 Cursor 的工具名；CC 的子代理工具是 Agent（见 pstack harness 适配表） |
| claude-code | scheduler | `'native'` | `'local-script'` | CC 无原生定时调度；项目检查走 gh-actions，个人向退本地脚本 |
| cursor | scheduler | `'native'` | `'local-script'` | Cursor Automations 属设计明确排除的 proprietary 面，不算可移植 native |
| doubao | subagentTool | `null` | `'create_agent'` | Doubao 有多代理入口 create_agent，null 低估能力 |
| qoder / trae | 各字段 | 假设值 | 标注未验证 | 无真实探测依据，scheduler 不应直接断言 native |

要求：

1. 修正上表错误项。cursor 的 `subagentTool: 'Task'`、`canSelectModel: true` 正确，保留；claude-code `canSelectModel: true`、`headlessClis: ['claude']` 正确，保留。
2. 在 PROFILES 上方加注释：本表是**假设默认值**，非实时探测结果；真实能力以运行环境探测或用户刷新为准。
3. qoder/trae 等未验证项，scheduler 先给 `'local-script'`，canSelectModel/subagentTool 给保守值（false/null），注释标"待验证"。
4. 同步更新 `setup.nodetest.mjs` 中断言 claude-code subagentTool/scheduler 的用例，保持全绿。

### R2（必改）：harness 识别在真实环境常落 unknown，缺手动覆盖

文件：`skills/zi-setup/scripts/lib/detect-harness.mjs` `collectEnv`（49–68 行）、`skills/zi-setup/scripts/setup.mjs`。

问题：

- `collectEnv` 依赖的环境标记名（`DOUBAO_AGENT`、`QODER`、`TRAE` 等）未经验证，`tools` 恒为 `[]`。在当前 Doubao 会话里这些标记多半不存在、目标目录也无 `.cursor/.claude/.qoder/.trae`，结果判 `unknown`。
- 设计允许 unknown 降级，但用户应能手动指定 harness 来写对绑定。

要求：

1. 核实各 harness 真实环境标记；无法核实的不要臆造，注明假设。
2. 给 setup 增加显式覆盖入口：CLI `--harness <name>` 或环境变量 `ZISTACK_HARNESS`，优先级高于自动探测；取值限 KNOWN + unknown。
3. 自动探测落 unknown 时，报告提示"可用 --harness 指定当前工具以刷新绑定"，不静默。
4. 补测试：`--harness doubao` 覆盖自动探测、写对绑定；unknown + 覆盖路径可用。

### R3（建议）：绑定文件标注能力来源

文件：`skills/zi-setup/scripts/lib/binding.mjs`、`skills/zi-setup/SKILL.md`。

要求：

1. 绑定文件增加字段 `capability-source: assumed | probed | user`，区分能力值来自默认表、真实探测还是用户指定；`detected-at` 保留。
2. SKILL.md 注明：能力默认值可被真实探测或用户刷新覆盖；B 期技能读绑定前应检查 capability-source 与 detected-at，过期或 assumed 时提示重探。

## 返修后验收

- `npm test` 与 `npm run test:checks` 全绿（含 R1/R2 新增/修改用例）。
- 中立性复核：SKILL.md/references 正文仍无工具专名/模型 slug（探测脚本 naming harness 属设计内，允许）。
- 无本机绝对路径引入；新文档外部路径用 `$WORKSPACE_IDEA`/`$USERPROFILE`。
- 手动跑 `node skills/zi-setup/scripts/setup.mjs --target <临时项目> --harness doubao --audit`，报告识别 doubao 且提示绑定来源。

## 约束提醒

- 不代用户提交；写入只做加法；默认 `--audit`。
- 检查测试后缀 `.nodetest.ts`；脚本零依赖只用 `node:` 内置。
- 仍待人工（不在返修范围）：ZiLucidRedis ruleset 补 `deletion`/`non_fast_forward`、关 merge commit/rebase —— 2026-12-04 复核已完成（仅允许 squash）；真实项目首次接入装依赖 + `npm run prepare` 仍待做。
- B 期（zi-mode/playbook/原则/评审团）未实现，不在本清单范围。