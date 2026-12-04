---
name: zi-guardrails
description: Use when starting a new project, adding lint / CI / PR gates to an existing project, or reusing engineering rules across projects. Installs the mechanical layer idempotently, audits repository settings read-only, and reports every remaining manual step.
---

# zi-guardrails

工程护栏技能：把 lint、格式、提交门禁、PR 门禁、测试阶梯装进项目，并把无法写进文件的服务端设置列成人工清单。

## 前提：门禁在服务端

不允许直推默认分支、必须检查通过才能合并，这两件事由仓库 ruleset 与必过检查保证；脚本只是便利层。没有安装命令或客户端工具，门禁不会失效，只会让人多点两下。任何档位都不写仓库设置，只审计并提示。

## 三层模型

1. **判断层**：本文件回答「什么时候做哪一步」。判断层清单在下方，每条都能判定。
2. **机械层**：`scripts/init.mjs` 探测 → 计划 → 写入 → 报告。只做加法，不覆盖。
3. **移植层**：模板在 `assets/`，与具体 harness 无关；harness 差异由 zi-setup 的绑定文件承担。

## 三种场景入口

**已有 Node / TypeScript 项目**

1. 先运行 `--audit`，零写入，报告分已就绪 / 待写入 / 冲突 / 人工项。
2. 读冲突项：已有同名不同内容的文件默认不覆盖，人工合并或显式 `--force`。
3. 确认后 `--apply` 只补缺失文件；`--patch-package-json` 才合并 scripts 并备份。
4. 仓库规则用 `--tools gh` 审计；没有命令行登录态时改用 `--tools web` 的人工清单。

**空目录（默认拒绝）**

不替用户选栈：空目录直接零写入退出，并给出两条路——先去建项目（`npm create vite`、`uv init`、`cargo new`），或显式 `--scaffold node-ts|node-js` 要求最小骨架。`--scaffold` 只在空目录上生效，非空目录给了就报错。

**其他技术栈（暂不支持）**

按根目录标记文件判栈：`pyproject.toml`/`requirements.txt` → python，`Cargo.toml` → rust，`go.mod` → go，`pom.xml`/`build.gradle*` → java，`*.csproj` → dotnet，其余为未识别。非 Node 栈零写入退出，并报出命中的标记文件与栈名——别让用户猜脚本为什么不动。audit 同样拒绝：对 Java 项目出一份 Node 安装计划没有意义。

## 工具档位

| 档位 | 适用 | 生成什么 | 合并怎么做 |
|---|---|---|---|
| `gh` | 有可用的命令行登录态 | PR 正文检查、CI、PR 模板、合并脚本、规则审计 | `npm run pr:merge -- <PR号>` |
| `web` | 不想装额外工具 | PR 正文检查、CI、PR 模板、人工核对清单 | 网页点五步，见 workflow |
| `none` | 不用 GitHub | 只装本地 check 与提交门禁，不生成 workflow | 按所用平台自有流程 |

`auto` 探测不到登录态时自动落到 `web`，并在报告里说明降级原因。

## 生成物与检查对照

| 生成物 | 回答什么问题 | 依赖 | 何时装 |
|---|---|---|---|
| `eslint.config.ts` | 哪些写法不允许 | eslint | 总是 |
| 源码注释规则 | 源码里不该有解释性注释 | 无 | 总是 |
| `.prettierrc.json` + `.prettierignore` | 格式是否统一 | prettier | 总是 |
| `commitlint.config.js` + `.husky/*` | 提交信息与暂存检查 | husky、lint-staged | 总是 |
| 文档体量检查 | AGENTS.md 有没有膨胀 | 无 | `--with docs` |
| PR 正文检查 | 四个小节齐不齐 | 无 | `--with pr-gate` |
| 合并脚本 | 合并只走一条路 | 命令行登录态 | `--with pr-gate` 且 `gh` 档 |
| CSS 注释检查 | CSS 里不该有普通注释 | 无 | 总是 |
| CI 工作流 | 谁来跑这些检查 | GitHub | `--with pr-gate` |
| PR 模板 | PR 该写什么 | 无 | `--with pr-gate` |
| AGENTS.md 与 spec/plan 模板 | 项目规则与文档骨架 | 无 | `--with docs` |
| 最小项目骨架 | 空目录怎么起步 | 无 | 仅显式 `--scaffold node-ts|node-js` |
| smoke 骨架 | 应用能不能加载 | Playwright | `--with smoke` |
| fuzz 骨架 | 长跑不变量有没有退化 | vitest、fast-check | `--with fuzz` |

每条检查互相独立；删掉任意一条后同步删对应 script，`check` 仍能跑。

## 判断层清单

每条都带触发条件与完成标志，做不到就不算完成。

1. **先设计后实现。** 触发：新增能力或跨模块改动。完成：spec 写了现状、目标、非目标与被放弃的方案；plan 有任务与验证命令；实现后 spec 与 plan 头部标「已实现」。
2. **先测试后改行为。** 触发：任何行为变更。完成：存在一个在改动前会失败的测试，改动后通过；纯函数层有单测。
3. **规则可判定。** 触发：想往文档里加一条规则。完成：规则能用 lint、类型或检查脚本表达；只能写成口号的规则删掉。
4. **一条检查一个问题。** 触发：新增检查脚本。完成：脚本只回答一个问题，自带一条能单独运行的测试，缺环境变量时以非零码退出而不是抛未捕获异常。
5. **PR 正文四段。** 触发：发起 PR。完成：背景 / 改动 / 验证 / 备注齐全，「验证」写实际跑过的命令与结果；合并只经既有入口。
6. **完成前跑验证。** 触发：声称任务完成。完成：`check` 与构建命令实际跑过；汇报里只写跑过的命令和真实结果。
7. **生成物不手改。** 触发：需要调整生成的数据或配置。完成：改脚本或登记表后重新生成，工作区没有手工补丁。
8. **文档分层。** 触发：新增说明。完成：每次必读规则留在 AGENTS.md 且未超体量上限；用法、工程细节、设计与计划各归其层。
9. **组件库先看现有。** 触发：新增 UI 或控件。完成：先读现有组件与配置，只从子路径导入，不自造同类控件；具体库由项目自选。

## 验收

- 已有 Node 项目 `--audit` 零写入，`git status` 干净。
- 空目录默认退出非零且零写入，报告里给出建项目与 `--scaffold` 两条路。
- Java / Python / Rust / Go 目录退出非零、零写入，且报出命中的标记文件。
- 空目录 `--scaffold node-ts --apply` 后有 `package.json` 与 `tsconfig.json`，`npm run check` 全绿或报告明确列剩余人工项。
- 连跑两次 `--apply`，第二次除报告外不改文件，已有文件修改时间不变。
- 非 React 项目不出现 React 规则或 `.tsx` 条目。
- `--tools none` 不生成 `.github/`，报告写明未支持。
- 仓库规则审计能指出缺少 deletion 与 non-fast-forward 两条规则。

## 红牌清单

- 生成物在目标项目跑不通，报告却是绿的。
- 没有 `--scaffold` 就在空目录替用户选栈、写 `package.json`。
- 对非 Node 栈硬套 Node 检查，或对已有项目静默跳过而不报原因。
- 已有项目被脚本覆盖，且没有备份或回滚路径。
- 给非 React 项目塞 React 规则，或给 JS 项目塞 TS 配置。
- 报告声称「已通过」，但仓库设置从未被读取。
- 把模型名、工具专名或 harness 字段写进本文件正文。

更多细节：检查脚本逐条说明见 [references/checks.md](references/checks.md)，PR 与仓库设置流程见 [references/workflow.md](references/workflow.md)，组件库规则见 [references/library-rules.md](references/library-rules.md)。
