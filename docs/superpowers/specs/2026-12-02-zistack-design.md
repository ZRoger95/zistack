# zistack 设计：跨 harness 个人技能栈

日期：2026-12-02
状态：已实现（A + B 期；C 期自身门禁已装，见 6.7）
范围：学习 pstack 骨架、沉淀 ZiLucidRedis 工程实践、借用 dsh 治理模式，建成单一事实源、跨 harness 的个人技能栈。分两期：A 期工程护栏（guardrails），B 期工作流路由（workflow）；C 期为自己装门禁，见 6.7。不改任何现有产品代码。

## 1. 意图：为什么做

下一个项目不想再从零搭一遍 lint、CI、提交门禁、PR 流程、测试阶梯；过程质量也不想绑死在某个 harness 上。

痛点拆三层：

- 判断层：忘了要做什么。靠清单与技能承载。
- 机械层：又要手敲十几个配置文件。靠模板与幂等脚本承载。
- 移植层：换个工具又要重写一遍适配。靠能力中立正文 + 环境绑定承载。

任何只覆盖其中一两层的方案都会留一半工作量。

## 2. 现状：来源材料

| 来源 | 本地位置 | GitHub | 取什么 |
|---|---|---|---|
| pstack | `$WORKSPACE_IDEA/cursor_repo/plugins/pstack` | https://github.com/cursor/plugins/tree/main/pstack | 路由技能 + playbook + 单原则叶子的骨架；worker.md 提示词包装器；harness 适配的反面教材（绑定清单见下） |
| ZiLucidRedis | `$WORKSPACE_IDEA/ZiLucidRedis` | https://github.com/ZRoger95/ZiLucidRedis | 全部机械层真实文件：三层测试、ci.yml、fuzz.yml、husky/commitlint/lint-staged、PR 四段模板与正文门禁、pr-merge、AGENTS.md 体量预算、spec→plan→实现 |
| project-guardrails spec | `$WORKSPACE_IDEA/ZiLucidRedis/docs/superpowers/specs/2026-11-30-project-guardrails-design.md` | 同上仓库（该 spec/plan 尚未提交，仅本地） | A 期契约底座。状态标"已实现"但实现文件已丢失，仅存 spec/plan/执行台账；按 spec 重建，台账 rulings 作约束 |
| dsh | `$WORKSPACE_IDEA/deepseek-harness` | https://github.com/deepseek-ai/deepseek-harness | AGENTS.md 密集索引 + 叶子链接；能机检的规则必须落成 gate；notes 沉淀决策；lefthook 语言无关提交门禁 |

路径约定：`$WORKSPACE_IDEA` 是环境变量，指向本机工作区根（含 ZiLucidRedis、cursor_repo、deepseek-harness、vue-element-admin 等仓库）；`$USERPROFILE` 指向用户目录。agent 运行时从环境解析这些变量，缺失时向用户询问工作区根，不在文档或生成物中写死本机绝对路径或用户名。

pstack 的 harness 绑定点（本 stack 全部排除或中立化）：模型 slug 与 effort、`subagent_type` 注册、自定义模式与 `/loop`、Automations/Bugbot/云代理、转录路径、`.cursor/rules/*.mdc` 与技能发现路径、cursor-team-kit 依赖。

ZiLucidRedis ruleset 已知缺口：曾缺 `deletion` 与 `non_fast_forward` 两条规则（台账标"需人工"）。2026-12-04 复核已补齐，merge commit / rebase 也已关闭（仅允许 squash），该项关闭。

## 3. 目标、非目标、反目标

目标：

- 单一事实源，五个 harness（Doubao / Qoder / Trae / Claude Code / Cursor）零分叉可用。
- 新项目一条命令装好机械层，其余按清单逐项确认；已有项目默认只体检（`--audit`），不改文件。
- 能力中立：并行、无人值守、评审团、按角色选模型都保留为能力，按环境绑定、档位降级，不因跨 harness 而阉割。
- 实践沉淀为模板与脚本，全部来自真实跑通的项目。
- 判断层规则写成可判定条目（触发条件 + 完成标志），不是口号。

非目标：

- 不做 per-harness 适配版或适配表；路径差异在安装期解决，不进正文。
- 不预造 Vue / Java / Python 模板（无真实实践）；其他生态只给清单 + 判断层。
- 不绑定任何 proprietary 产品面（Bugbot 托管服务、Cursor 云代理、benny 的 Slack 接线）。
- 不内置模型 slug；按角色选模型由 setup 探测绑定，未绑定用会话模型。
- 不自动改仓库设置，不代用户提交。
- 不搬运 dsh 的 verify-* 脚本家族（绑死其 monorepo）。

反目标（技术上成立但算失败）：

- 生成物在目标项目跑不通，报告却是绿的。
- 给 Vue 项目硬塞 React 规则，或给 JS 项目塞 TS 配置。
- 已有项目被脚本改坏文件，且无回滚路径。
- 技能正文出现工具专名 / 模型名 / 字段名，换 harness 要改正文。
- profile / 规则包膨胀，退化成又一个脚手架。

## 4. 约束

- Node ≥ 22.18；init 脚本零依赖，只用 `node:` 内置模块；检查脚本可单独运行，自带 `node:test` 测试。
- 写入只做加法：不存在才写；内容相同记"已就绪"；不同记冲突，不覆盖（`--force` 显式才覆盖）；`--audit` 零写入，`git status` 干净。
- 模板全部来自真实跑通的项目，ZiLucidRedis 先行。
- 正文只用中性动词（"派子代理""搜文件内容""跑命令"）；harness 差异进绑定文件与安装脚本。
- 安装用 junction（Windows）/ symlink（POSIX），同一份技能多路径挂载，内容零分叉。
- 不代用户提交（沿用既有习惯）；每个任务末尾只跑验证并汇报。

## 5. 方案与取舍（已选）

### 5.1 仓库形状：三个候选

- **方案一：平铺技能集 + 按需 junction（pstack 同构）。采纳。** 每个技能文件夹自包含，安装脚本按需 junction；guardrails 可单独装，不依赖 router；分期 = 先交 setup + guardrails，B 期再加 router 与原则。独立性靠"自包含 + 选装"，不靠正式分包。代价：所有技能在一棵树里，靠约定保持边界。
- 方案二：双正式套件（guardrails / workflow 各自 manifest + 安装）。独立性最强，但两套安装路径、跨套件引用要约定，对单人维护者偏重。放弃。
- 方案三：标准仓（dsh 同构，AGENTS.md + notes + assets 一等公民）。治理文档面更大，且与 guardrails 已含的 AGENTS.md 模板重复。放弃。

### 5.2 其余已定取舍

- **混合入口**：薄 AGENTS.md 索引常驻（所有 harness 都读）+ zi-mode 路由技能管重活。跨 harness 约束下入口机制不是可选项。
- **总原则：能力中立 + 环境绑定 + 基础设施优先（项目检查）+ 档位降级。** 排除的只有 proprietary 产品面，不是能力本身。
- **调度决策规则**：项目自身周期检查（fuzz / nightly smoke / 依赖审计）→ 归项目、进仓库、harness 无关，优先 GH Actions 或仓库内脚本 + 系统调度；个人/会话向提醒盯守 → 当前 harness native 调度最省事，无 native 退本地脚本。任务的 brief（做什么）写成仓库文件，触发接线（怎么调度）按 harness 绑定；换工具只是复制 brief + 重新接线。
- **绑定按 harness 分文件**：`.agents/bindings/<harness>.md`，带 `detected-at` 与能力清单。setup 只写/刷新当前 harness 那份；用户可主动重跑刷新；技能发现绑定过期或工具名对不上时提示重探，不静默改写；无绑定先跑 setup 或降级中性内联。
- **评审团三档**：① 环境支持子代理选模型 → 直接用；② 不支持但有 headless CLI → panel 脚本 shell out 到多个 CLI 各跑同一份 brief 收报告（脚本不关心 IDE）；③ 都没有 → 同模型 N 个不同视角的 fresh 子代理（盲点相关是已知弱点）；人肉版 = 同一份 brief 贴多家 harness 收报告。
- **模型按角色不内置**：正文只写角色（代码 / 评审 / 判断），setup 探测可用模型写绑定，未绑定用会话模型。
- **worker.md 提示词包装器**替代 `subagent_type` 注册：每个子代理 brief 第一行"先读 worker.md"，纪律不变，注册丢掉。
- **语言分层**：通用层全语言；机械层 Node/TS（ts / js 两个 profile）；框架差异做可选规则包（`--with react` 现有实践直接搬，vue 等第一个真实 Vue 项目接入再沉淀）；其他生态给清单。探测到 Vue 绝不装 React 规则。
- **提交门禁语言无关突破口**：lefthook（dsh 实践）不绑 package.json，未来覆盖 Java 从这里切入成本最低。本期不做。

## 6. 设计

### 6.1 仓库布局

```
zistack/
  skills/
    zi-setup/          探测环境、写 per-harness 绑定、junction 安装
    zi-guardrails/     SKILL.md + assets/ + scripts/init.mjs（自包含，A 期）
    zi-mode/           路由 + playbooks/（B 期）
    principle-*/       单原则叶子（B 期，裁剪子集）
  templates/           项目 AGENTS.md 索引、PR 模板、spec/plan 骨架
  docs/                本 stack 自己的设计/决策记录（superpowers/specs、plans）
```

命名：stack 名 zistack，技能统一 `zi-` 前缀避免与通用技能名撞车；仓库文件夹目标名 zistack，改名排在全部任务完成后由用户处理（见第 10 节）。

### 6.2 分发与安装（zi-setup）

1. 只读探测：lockfile、package.json 依赖、tsconfig、`.git/HEAD`、`.github/`、`src/` 结构、已有 eslint/prettier/commitlint 配置；harness 身份与能力（子代理工具名、能否选模型、headless CLI、调度档位）。每项注明证据来源。
2. 写当前 harness 绑定文件（6.3）。
3. junction 选定技能到项目 `.agents/skills/`；只认自家路径的 harness 多挂一个 junction（`.claude/skills/`、`.cursor/skills/`），内容零分叉。
4. 项目 AGENTS.md 索引模板：只放"何时读哪个技能"的密集索引 + 每次必读底线，链到叶子，受体量预算约束（dsh 模式）。

### 6.3 绑定文件 schema（初版）

`.agents/bindings/<harness>.md`，字段：harness 名、detected-at、子代理工具名与调用要点、模型选择能力（能/不能 + 可用模型）、headless CLI 清单、调度档位（native / gh-actions / local-script）、已安装技能路径。技能运行时先认当前 harness 再读对应绑定；过期或工具名对不上 → 提示重探。

### 6.4 A 期：zi-guardrails

以 project-guardrails spec 为契约重建（实现已丢失）：

- 三层：SKILL.md 管判断与顺序，assets 放模板，init.mjs 幂等装机械层，末尾验收清单收口。
- init.mjs 行为契约沿用 spec 5.3：`--target / --profile ts|js / --pm npm|pnpm / --branch / --with smoke,fuzz,docs,pr-gate / --tools auto|gh|web|none / --audit（默认）/ --apply / --force / --patch-package-json`；退出码 0 无冲突 / 1 冲突 / 2 探测失败；幂等。
- 生成物与检查脚本来源全部取自 ZiLucidRedis 真实文件（占位符化）：eslint.config、no-source-comments-rule、prettier、commitlint、husky 钩子、check-doc-budget、check-pr-body、pr-merge、check-css-comments、ci.yml、PR 模板、AGENTS.md 与 spec/plan 骨架。
- 测试阶梯骨架 `--with smoke|fuzz`：smoke 取 e2e/smoke.spec.ts + playwright.config，fuzz 取 run-fuzz/fuzz-params/fuzz-report + fuzz.yml（cron + dispatch seed/multiplier + step summary）。可选，不默认装。
- 仓库规则只读审计：gh 档用 API 比对 ruleset / auto-merge / 删分支，指出缺 deletion / non_fast_forward；web 档输出人工核对清单，不声称"已通过"；任何档位不写设置。
- 判断层清单沿用 spec 5.6 九条，每条触发条件 + 完成标志。
- 框架规则包 `--with react`：no-useEffect 等 lint 规则 + shadcn 子路径导入指引；探测非 React 不装。

### 6.5 B 期：zi-mode

- 路由技能 + playbook 子集（不搬全 22 个）：investigation、bug-fix、feature、refactoring、shipping、babysit、opening-a-pr。子集对引用闭合：被引用的技能要么在子集内，要么内联，要么删。
- 原则叶子裁剪子集（24 选有收益的），正文中立化，去掉模型 slug 与工具专名。
- worker.md 提示词包装器；评审团三档（5.2）；panel 脚本探测可用 headless CLI。
- reflect / correct：把长跑教训沉淀为技能编辑或 gate（encode-lessons-in-structure）。

### 6.6 文档治理

- AGENTS.md 只放每次必读规则，受 check-doc-budget 体量上限；用法/工程细节/spec/plan 各归其层。
- spec 写当前状态与取舍（待评审/已实现/已废弃），plan 是执行记录，完成后文件头标状态。
- 能机检的规则必须落成 gate，不靠文字重复（dsh / encode-lessons-in-structure）。

### 6.7 C 期：自身门禁（狗食）

zistack 是 zi-guardrails 的第一个真实对象，先只吃 CI 与 ruleset 两层。

- CI：`.github/workflows/ci.yml`，单 job `check`；`pull_request`（opened / synchronize / reopened / edited）与 `push: master` 触发。步骤：PR 正文四段检查 → `npm ci` → `npm test` → `npm run test:checks` → `npm run check:refs`。
- 与 `assets/github/ci.npm.yml` 的两处有意偏离（不回灌模板）：模板调 `npm run check` 与 `npm run build --if-present`，本仓库既无聚合脚本也无构建，按实际三条命令写；正文检查直接指向 `skills/zi-guardrails/assets/checks/check-pr-body.ts`，不复制到 `scripts/checks/`，避免两份实现分叉。
- actions 用 `checkout@v7` 与 `setup-node@v7`（两者运行时均为 node24，避开 node20 弃用告警）；`node-version: 22` 是项目运行时，与 `engines` 对齐，不随 action 升。
- ruleset `protect-master`：目标默认分支，`pull_request`（批准数 0、`allowed_merge_methods: ["squash"]`）、`required_status_checks: check`（`strict` 关）、`deletion`、`non_fast_forward`；bypass 为空，含 owner 在内一律走 PR。仓库级只留 squash，`allow_auto_merge` 与 `delete_branch_on_merge` 打开。
- 已知代价：`init.mjs --apply` 会把手写的 `ci.yml` 判为冲突，这是预期状态；加 `--force` 会覆盖回模板并因缺 `npm run check` 变红。
- 边界（已定，不再重复评估）：本仓库门禁只到 CI 与 ruleset 两层，不装 lint / prettier / commitlint / husky / `check:docs`，也不把 `assets/checks/*` 复制到 `scripts/checks/`。理由：zistack 是技能库不是产品项目，`assets/` 是取自 ZiLucidRedis 的模板、不该按本仓风格改写，检查脚本以 `assets` 为唯一实现。
- 依赖与门禁是两件事：`devDependencies` 里可以有 eslint / prettier / lint-staged 等，因为它们要为跑 `assets/` 下的检查与测试而存在；这不等于本仓库装了这些门禁。门禁仍然只有 CI 与 ruleset 两层。
- 例外说明：根目录 `eslint.config.ts` + `npm run check:templates` 是单独的**模板自检**（校验 `assets/**` 的模板本身能过新规则），不是给本仓库代码装 lint 门禁，也不进 CI 的 `check` 链；`init.mjs --audit` 在本仓库上列出的"待写入"仍是模板视角的误报，按不适用处理。

## 7. 验收

- 五个 harness 分别打开同一项目，都能经 AGENTS.md 索引路由到同一份技能，正文零改动。
- 空目录 `--apply` 后装依赖跑 `npm run check`：全绿，或报告明确列出剩余人工步骤，无静默失败。
- 已有项目 `--audit`：零写入，`git status` 干净，报告列已就绪/冲突/建议顺序。
- Vue 项目 `--audit`：报告不出现 React 规则或 .tsx 条目。
- 绑定刷新：在不同 harness 重跑 setup，只写当前 harness 那份绑定，其余不动。
- ruleset 审计能识别缺 deletion / non_fast_forward 两条。
- 评审团三档各能跑或明确降级，不静默失败。
- B 期：zi-mode 路由 7 个 playbook；无子代理环境能顺序内联跑完同一份步骤。
- zistack 自身作为第一个 `--audit`/`--apply` 对象（js profile）狗食验收。

## 8. 风险

- 运行时绑定漂移（长跑中工具行为变化）→ 绑定缓存 + detected-at + 对不上提示重探，不每步现查。
- Windows junction 需权限/开发者模式 → 失败回退复制，报告注明漂移风险与回灌方式。
- pstack playbook 裁剪丢交叉引用 → 子集对引用闭合，缺引用内联或删。
- guardrails 实现丢失 → 按 spec 重建，台账 rulings 作约束（如检查测试用 .nodetest.ts 避免被 vitest 收集）。
- 单人维护范围蔓延 → profile/规则包准入：只有真实项目跑通后才沉淀，不预造。
- 文件夹改名被会话占用 → 改名已于 2026-12-04 前完成（现为 `ZiStack`）；历史文档中 `ZiSkills` 是当时路径，不影响现状。

## 9. 留给实现者

- playbook / principle 具体子集清单与裁剪细节。
- 绑定文件字段细节与探测实现。
- init.mjs 重建（spec 5.3 为契约）。
- panel 脚本的 CLI 探测与调用细节。
- 模板具体内容（取自 ZiLucidRedis 真实文件，占位符化）。
- zistack 自身 CI 与 GitHub 远端：已完成，见 6.7（远端 `ZRoger95/zistack`，CI 与 ruleset 均已生效）。

自查补充的约定（构建者视角自查后我的决定，非用户已确认项）：

- harness 身份探测信号：可用工具名 + 配置目录（.cursor/ vs .claude/ 等）+ 环境标记；setup 据此认 harness 并写对应绑定。
- zi-setup 与 zi-guardrails/init.mjs 是两个入口、两件事：setup 管 harness 侧（绑定 + junction 技能），init 管项目侧（机械层文件）；先 setup 后 init，可共享探测工具函数但不合并入口。
- 无 slash 技能 UI 的 harness：AGENTS.md 索引直接写"非平凡任务先读 skills/zi-mode/SKILL.md 并照做"，路由不依赖调用 UI（同 pstack CC 适配的 Read-and-follow 思路）。

## 10. 用户侧动作（已完成 / 待办）

- 建 GitHub 远端：已完成（`ZRoger95/zistack`，2026-12-02），自身 CI 与 gh 档狗食均已跑通，见 6.7。
- 设仓库 ruleset 与合并方式：已完成（`protect-master`），见 6.7。
- 是否把 lint / prettier / commitlint / husky / `check:docs` 也装进自身仓库：已定不装，边界见 6.7 末条；机械层验收改到新项目做。
- 文件夹 ZiSkills → zistack 改名：已完成（目录现为 `ZiStack`，2026-12-04 复核）。

## 11. 变更记录

2026-12-04，新项目试跑后修正两处越界：

- init.mjs 不再替用户选栈。空目录默认零写入退出，给出「先建项目」与 `--scaffold node-ts|node-js` 两条路；`--scaffold` 只在空目录生效。此前空目录直接写 `package.json` + `tsconfig.json`，等于替用户做了技术选型。
- 准入从布尔 `isNode` 改为判栈。根目录标记文件映射 python / rust / go / java / dotnet / php / ruby；非 Node 栈零写入退出并报出命中的标记文件，audit 同样拒绝。当前实现范围仍只到 Node / TypeScript，跨栈护栏不在本期。
- zi-setup 探测落 `unknown` 时不再写 `.agents/bindings/unknown.md`，只链接技能；历史占位文件在下次 apply 时清理。全 assumed 的绑定没有下游价值。

2026-12-04，首次真实接入复盘后补边界文字（不改门禁口径）：

- 6.7 的边界拆成三句：依赖可为跑 `assets/checks/tests` 而存在（`devDependencies` 里有 eslint/prettier 不算装了门禁）；门禁仍只到 CI + ruleset 两层；根目录 `eslint.config.ts` 与 `npm run check:templates` 是单独一条模板自检，不进 CI 的 `check` 链。
