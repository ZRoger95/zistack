# B 期冒烟报告（zi-mode 工作流层）

日期：2026-12-02
计划：docs/superpowers/plans/2026-12-02-zistack-phase-b.md
结论：机械层全绿；档②按预期降级；路由与顺序内联均有真实执行证据。档①待有选模型能力的 harness 验证。

## 1. 机械层

| 命令 | 结果 |
|---|---|
| `npm test` | 84 用例通过，0 失败（含 setup 24、check-refs 14、panel 10 与 A 期既有用例） |
| `npm run test:checks` | 47 用例通过，0 失败 |
| `npm run check:refs` | 0 违规 |
| `node skills/zi-setup/scripts/setup.mjs --target . --audit` | 退出 0，列出 22 项默认技能，零写入 |

`--audit` 输出项：zi-guardrails、zi-setup、zi-mode、zi-panel、zi-reflect、zi-correct，加 16 个 principle-* 叶子。探测到的 harness 为 doubao，子代理入口 create_agent，不能选模型，无 headless CLI，调度 native。

## 2. 档②降级（本机无 headless CLI）

先确认 `claude` / `codex` / `gemini` 三个命令均不在 PATH（`Get-Command` 全部 missing）。

命令：`node skills/zi-panel/scripts/panel.mjs --brief <临时 brief> --out <临时 out>`

- 退出码：2
- stderr：`无可用 headless CLI，降级档③（同模型多视角）或人肉版`，后接三条 ENOENT 明细
- `<out>` 目录未创建，零 report 写入

说明：档②不静默全绿。探测失败即把控制权交回正文的档③规则，不生成空报告。

## 3. 路由冒烟（agent 执行）

样例问题：zistack 的 PR 门禁怎么工作。

路由命中：zi-mode 路由表第 1 行「只读理解代码」→ `playbooks/investigation.md`。产出为只读解释，零代码改动。

实际答案要点（2026-12-04 订正：原记录描述的是目标项目模板门禁——`scripts/checks/`、`npm run check`、`npm run build`——与 zistack 自身不符；以下按本仓库实际重写）：

- 触发：`.github/workflows/ci.yml` 单 job `check`，`pull_request` 的 opened / synchronize / reopened / edited 事件与 `push: master` 均触发。
- 第一步：`pull_request` 事件下把 PR 正文放进 `PR_BODY`，执行 `node --experimental-strip-types skills/zi-guardrails/assets/checks/check-pr-body.ts`。缺变量退出 2；有违规退出 1 并逐条打印；通过打印「PR 正文符合模板。」
- 校验规则在 `skills/zi-guardrails/assets/checks/lib/pr-body.ts`：必须有「背景 / 改动 / 验证 / 备注」四个二级标题，各一次，顺序固定，「验证」小节不能为空；代码块内的伪标题不计入。
- 模板来源：`.github/pull_request_template.md` 提供四段标题与填写提示。
- 后续步骤：`npm ci` → `npm test` → `npm run test:checks` → `npm run check:refs`。本仓库没有聚合 `check`、也没有构建，是相对模板的有意偏离（见 spec 6.7）。
- 本地复现：用 `PR_BODY="$(gh pr view <PR号> --json body --jq .body)"` 加同一条 node 命令，与 CI 同命令。

以上每条都能在仓库文件里直接核对，未改任何代码。

## 4. 降级与顺序内联冒烟（agent 执行）

### 4.1 绑定缺失 / 过期

用 zi-setup 的 `readBinding` 读一份 `detected-at: 2026-01-01` 的绑定（当前时间 2026-12-02），返回 `null`。按 zi-mode 第 1 节，这等同无绑定：先提示重跑 zi-setup，同时按中性步骤内联执行，不停在原地。

### 4.2 无子代理时顺序内联跑 bug-fix 骨架

临时 toy fixture（不落在项目里）：`sum(a, b)` 误写成 `a - b`，测试断言 `sum(2, 3) === 5`。

1. 先跑测试：`not ok`，expected 5，actual -1，`# fail 1`。
2. 按骨架修根因：改成 `a + b`。
3. 再跑同一测试：`# pass 1`，`# fail 0`。

同一份「先失败测试、再修、再同一表面验证」的步骤，在没有子代理的环境里可顺序执行完，不依赖并行能力。

## 5. 评审团三档状态

| 档位 | 状态 | 证据 |
|---|---|---|
| 档① 能选模型 + 子代理 | 程序已定义，待支持环境验证 | 本机绑定 `can-select-model: no`，无法真实派不同模型的子代理 |
| 档② headless CLI | 降级验证通过 | 退出 2、提示档③、零写入 |
| 档③ 同模型多视角 / 顺序内联 | 顺序内联已跑通 | 第 4.2 节 toy fixture |

## 6. 遗留观察

- 适配表里 codex 与 gemini 的调用语法未验证，index.md 会标注「未验证适配」；只有 claude 的语法来自文档。
- qoder / trae 的能力值仍是假设，未在真实 harness 上验证。
- 档①需要一个能选模型的 harness 才能补上真实证据。
- 本次冒烟不涉及 GitHub 远端，当时 PR 门禁只做了本地命令级验证。2026-12-04 补证：自身 CI 装好后，PR #1–#5 的真实 `check` 均通过。
