# zistack 首次真实接入的缺陷修复 设计

日期：2026-12-04
状态：已实现（2026-12-04；执行中新增 F16，见 §2）
范围：只修在 ZiDrinkWhat 首次真实接入中暴露的缺陷——探测事实源、规则适配、生成物自洽、审计深度、产物与环境错配。不新增能力包，不改仓库布局，不动已定的三层分工与两入口划分。

## 1. 意图：为什么做

ZiDrinkWhat（Vue 3 + Vite + TS）是 zistack 第一个非自建项目。走完 `setup.mjs` → `init.mjs --apply --patch-json` → 装依赖 → `format` → `check` 全流程，得到三个事实：

- 同一句 `setup.mjs --target X`，在我的 shell 里判出 `doubao`，在用户的独立终端里判出 `unknown`，且退出码 0、技能照装。用户的第一反应是"这工具坏了"。
- `check` 首次运行 40 条错误，其中 9 条来自模板自身（5 条类型位置误报 + 4 条 `pr-merge.ts` 同源），另有 10 条源码注释属预期冲突。
- `check` 在 `.vue` 完全未检查的前提下报绿，属于最贵的一类错误：红灯会去修，绿灯不再看。

三层归因：

- 判断层：`zi-setup/SKILL.md` 写"识别不出时用 `--harness` 指定"，但没说识别不出时退出码是什么、算不算失败。判据缺失。
- 机械层：模板只审计"文件在不在"，不审计"风格是否与现有代码冲突""有几处注释会撞规则""生成物是否落在格式检查范围内"。
- 移植层：harness 身份被当成"进程环境属性"，而它实际是"项目 + 工具"的持久状态。一次成功就应该固化，不该每次依赖环境变量。

## 2. 现状：证据

仓内条目的行号取自 2026-12-04 的 ZiStack 副本，可复核。ZiDrinkWhat 侧的数字分两类，均取自该仓库 `f1a00d6`（本地未推送）：

- **规模参照**：`check` 首跑 40 条、格式重排 59 文件、vitest 12 文件——只说明缺陷的量级，不作为验收依据。
- **验收锚点**：`source-comments` 9 条、CSS 注释 0 条——必须能逐条复核（见 7.6），因为 §5.4 的计数语义就是照着它们定的。复核方式：用资产版 `no-source-comments-rule.ts`（不含 JSDoc 豁免）在该项目 `src` 上跑 eslint，9 条全部落在 `db/idb.ts`、`db/records.ts`、`lib/dict.ts`、`lib/stats.ts`、`test/helpers.ts`；`src` 下两个 css 文件无注释。v3 曾写 10 条 / 1 条，系沿用旧规则（带 JSDoc 豁免）的计数，Task 4 实测后按本行更正。

| 编号 | 症状 | 证据 |
|---|---|---|
| F1 | 探测落到 `unknown` 仍退出 0，只链接技能 | `zi-setup/scripts/setup.mjs:182` 返回 `result.failed.length > 0 \|\| missing.length > 0 ? 1 : 0`；提示文字在 `:125`，报告中部，不入 stderr |
| F2 | 探测只认进程环境、配置目录、`ZISTACK_TOOLS` 三个信号 | `zi-setup/scripts/lib/detect-harness.mjs:53-65`，`envMarkers()` 读 `process.env` 前缀；手动在终端执行即丢失 |
| F3 | 核心 `no-unused-vars` 在 TS 类型位置误报 | `zi-guardrails/assets/config/eslint.config.ts:33` 用核心规则；ZiDrinkWhat `src/lib/dict.ts:41`（`writeCache?: (dict: Dict) => ...`）与 `scripts/checks/pr-merge.ts:14,18,20,100` 共 5 处被判未使用 |
| F4 | 生成资产过不了生成配置 | 同上，`pr-merge.ts` 由 `assets/checks/pr-merge.ts` 原样写入，装完即 5 条错误（与 F3 同源） |
| F5 | `.vue` 不在 lint 覆盖内，`check` 仍绿 | `eslint.config.ts:8` 的 `CODE_FILES` 只有 `js/mjs/cjs/jsx/ts/mts/cts/tsx`；`:57` 的 src 规则同样不含 `.vue` |
| F6 | Vue 项目无 typecheck 时补的是 `tsc --noEmit` | `scripts/lib/assets.mjs:31`，`vue-tsc` 未被考虑；且 `:56-83` 的 `installDependencies` 不会补 `vue-tsc` |
| F7 | `pre-commit` 调 `npx lint-staged`，模板不带配置 | `assets/config/husky/pre-commit:1`；全仓 grep 无 lint-staged 配置资产 |
| F8 | 脚本 glob 漏 `.mjs`，构建脚本的 `console.log` 被报 `no-console` | `eslint.config.ts:61-65` 只列 `scripts/**/*.ts`、`*.config.ts`、`*.config.js` |
| F9 | 生成物落在格式检查范围内，每次构建后 `format:check` 变红 | `src/data/dict.json`、`public/dict.json` 由 `scripts/build-dict.mjs` 写出；`assets/config/prettierignore` 无对应条目 |
| F10 | 技能索引是死链 | `assets/docs/AGENTS.md:9-14` 写 `skills/zi-guardrails/SKILL.md`，实际安装在 `.agents/skills/` |
| F11 | 风格默认值不看现状 | `assets/config/prettierrc.json` 固定 `semi: true`；ZiDrinkWhat 全篇无分号，产生 59 文件纯风格 diff |
| F12 | 报告不预判冲突量 | 40 条要等 `npm run check` 才可见，其中注释 10 条、类型误报 5 条本可在 apply 时算出 |
| F13 | 技能资产里的测试文件被目标项目测试框架收走 | ZiDrinkWhat 的 vitest 收走 `.agents/skills/zi-guardrails/assets/smoke/smoke.spec.ts`，报 `Failed to load url`，11/12 文件 |
| F14 | `--tools gh` 但仓库无 remote，仍生成 `.github/`，报告未提示不生效 | `assets.mjs:119` 仅判 `tools !== 'none'`；审计报告写"GitHub：否"，无后续说明 |
| F15 | 根目录已有 lint/prettier/commitlint/husky 依赖，却无任何对应配置与自检脚本；12-02 spec 6.7 的边界文字没区分"依赖"与"门禁" | `package.json:14-26` 含 `eslint ^10.16.0`、`@eslint/js`、`eslint-parser-oxc`、`globals`、`jiti`、`prettier`、`husky`、`@commitlint/cli`、`lint-staged`、`vitest ^5.1.2`；根目录 `eslint.config.*` / `.prettierrc.json` / `commitlint.config.js` / `.husky` 均不存在；`assets/checks/tests/noSourceComments.nodetest.ts:3` 已 `import { Linter } from 'eslint'` |
| F16 | 模板资产用 `eslint.config.ts` 真名，放到目标项目根后 eslint 会把它当配置加载，模板里的相对 import 在目标项目不存在，直接炸在配置加载 | 执行 Task 1 时实测：`check:templates` 首次运行即因 `assets/config/eslint.config.ts` 的 `./scripts/checks/no-source-comments-rule.ts` 无法解析而失败；处理为改名 `eslint.config.ts.tmpl` / `eslint.react.config.ts.tmpl` 并同步 `assets.mjs:98-99` 的 source 映射 |

## 3. 目标、非目标、反目标

目标：

- harness 身份以项目内绑定文件为事实源，一次成功后可复现；探测失败是**可判定的失败**，不是静默降级。
- 模板生成物在目标项目首次 `npm run check` 时，自身贡献 0 条错误。
- 生成物对"未被检查的语言"不再报绿：`.vue` 未覆盖时，报告必须说出来。
- 审计深度到"风格与冲突量"，让 apply 报告能预告首次 check 会红多少条、红在哪。
- 技能资产不再污染目标项目的测试收集。
- 全部改动可判定、可回归，且不破坏"只做加法、不覆盖、不代提交"。

非目标：

- 不做 `--with vue` / `--with svelte` 规则包。这是能力扩展，不是缺陷修复，另行立项。
- 不合并 `setup.mjs` 与 `init.mjs`。
- 不把机械层扩到非 Node 栈。
- 不自动改用户的 `vitest.config.*` / `jest.config.*`。
- 不引入 lint-staged 之外的新门禁工具。

反目标（技术上成立但算失败）：

- 修完之后，报告仍是绿的但 `.vue` 依然零覆盖。
- 为了消除类型误报而把 `no-unused-vars` 整条关掉。
- 风格探测在样本不足时给结论，制造新的无证据默认值。
- 把"无 remote"当成失败中止流程。
- 把注释预判写成"约 N 条"这类不可判定的数字。

## 4. 约束

- `init.mjs` / `setup.mjs` 继续零依赖，只用 `node:` 内置；检查脚本可单跑并自带 `node:test`。
- 退出码语义沿用 0 / 1 / 2，新增场景一律复用，不引入新码；多因叠加时按 §6.1 的优先级判定。
- 绑定文件字段只增不改语义：`detected-at` 是探测时间，任何复用都不刷新；新增 `last-used-at` 记最近一次命中。
- 目标项目已有文件不覆盖；`--audit` 零写入（含不刷新任何字段），`git status` 干净。
- 根目录新增 lint 配置与自检脚本，除 §5.2 的规则迁移外不引入新依赖（F15：依赖已在）；若走 `@typescript-eslint`，该依赖须同时进 ZiStack 的 devDependencies 与 `installDependencies` 的报告清单，不接受只在本仓装、目标项目缺。
- 注释计数的语义由 §5.4 定义，验收只对该语义负责。

## 5. 方案与取舍

### 5.1 R1：harness 身份的事实源（F1、F2）

- **方案一：unknown 时退出 2，只加提示。** 最小改动，但每次都得手敲 `--harness`，跨会话不可复现。放弃。
- **方案二：把身份交给调用方强制声明**（`--harness` 必填）。可复现，破坏"一条命令"的体验，与 README 三步流程冲突。放弃。
- **方案三：解析顺序"显式 → 已有绑定 → 环境信号 → unknown"，unknown 退出 2。采纳。**
  - 绑定层只在**恰好一份**且 `detected-at` 未过期时生效；多份并存时跳过绑定层（不猜），stderr 列出候选供 `--harness` 选择。
  - 命中绑定层时只写 `last-used-at`，且只在非 `--audit` 时写。`detected-at` 不动。
  - `capability-source` 增第四值 `binding`（含义：本次能力值来自项目内既有绑定，非本轮探测）。
  - 代价：下游两份 SKILL.md 要认这个值，属跨技能接口变更（见 §6.2）。

### 5.2 R2：规则集适配（F3、F4、F5、F6、F8）

- **方案一：迁 `@typescript-eslint/no-unused-vars`，保留 oxc parser。** 首选，但需实测该规则在 eslint 10 + `eslint-parser-oxc` 下可用性——ts-eslint 规则通常依赖自家 parser 的 `sourceCode` 扩展。不可用则本方案作废。
- **方案二：换回 `typescript-eslint` 的 parser。** 稳，代价是配置面变大与速度下降。
- **方案三：写自定义规则跳过 TS 类型节点。** 等于自己维护一条规则，与"一条检查一个问题"相悖，仅作兜底记录。
- **采纳：先验方案一，失败退方案二；方案三只作记录。** 判定命令见 7.1。
- **`.vue` 覆盖：本期不做。** 只做诚实提示，并按框架选 typecheck（Vue → `vue-tsc`，Svelte → `svelte-check`，其余 `tsc`）。理由：规则包要连带 parser、插件、依赖版本，属能力扩展；"绿了但没检查"是缺陷，必须当场说清。
- **脚本 glob：** `scripts/**/*.{js,mjs,cjs,ts}`、`*.config.{ts,js,mjs,cjs}`、`*.mjs`。`no-console: off` 只对这几个集合生效，不进 `src`。

### 5.3 R3：生成物自洽（F7、F9、F10、F15）

- **lint-staged 配置落点：写进 `package.json` 的 `lint-staged` 键，不写独立文件。** 实测 `node_modules/lint-staged/lib/configFiles.js` 的搜索顺序：`package.json` → `package.yaml|yml` → `.lintstagedrc*`（10 种：裸文件 + 9 个扩展名变体）→ `lint-staged.config.mjs|mts|js|ts|cjs|cts`，共 19 项。`lint-staged.config.js` 排**第 16 位**，是最弱的位置，会被十几种既有形态静默遮蔽。落 `package.json` 既在最高优先级，又与 `--patch-package-json` 的既有合并逻辑同源。
  - 目标已存在任一形态（含 `package.json` 键、`.lintstagedrc*`、`lint-staged.config.*`）→ 记冲突、不写，报告列出形态与路径。
  - 未给 `--patch-package-json` 且目标没有任何既有配置 → 视为**冲突**（退出码 1）：钩子装了但提交必失败，不能只当待办。
  - **`--scaffold` 出生态豁免：** 骨架的 `package.json` 由 `assets/bootstrap/package.json` 生成，该资产**同步加上 `lint-staged` 键**；因此 scaffold 直出的项目不适用上面两条冲突判定（键由模板自带），报告只需标"已就绪"。否则新项目出生即冲突，直接违反"生成物零自伤"。
- **生成物与格式检查：不猜路径，只报原文。** 报告列出 `package.json` 里 `build*` / `generate*` 脚本的命令文本，提示"若其写出仓库内文件，请加进 `.prettierignore`"。从脚本静态推输出路径不可靠，猜错会把真实源文件排出检查。
- **AGENTS.md 链接：改 `.agents/skills/...`，并加写入后自检。** 自检先判 `.agents/skills/` 是否存在：不存在 → 报"未运行 zi-setup"；存在但链接目标缺失 → 报"技能缺失"。两者文案分开。
- **根目录自检（F15）：** 新增 `eslint.config.ts` 与 `npm run check:templates`，把 `assets/**/*.{ts,js,mjs,cjs}` 按生成配置 lint 一遍，作为"生成资产过不了生成配置"的复发防护。依赖已在，成本为 0。

### 5.4 R4：审计深度（F11、F12）

- **风格探测：** 统计 `src/**/*.{ts,tsx,js,jsx,vue}`（排除空行与注释）的行尾分号比例。≥ 0.7 → `semi: true`；≤ 0.3 → `semi: false`；中间或样本 < 50 行 → 保持 `true` 并标注"无法判定"。报告必须带证据（ZiDrinkWhat 实测 `231/1914 行带分号`）。
- **注释计数语义：计数域 = 规则作用域，一分不多。** 预判的唯一用途是"报告说几条、`check` 就红几条"，所以只数当前规则真会报的地方；规则扩域时计数域同步扩（写进 §9 实现约束），不提前替未来数。
  - **`source-comments`**：只数 `src/**/*.{js,jsx,ts,tsx}`，与 `eslint.config.ts:57` 的 `files` 完全一致。`src/**` 下的 `.mjs` / `.cjs` / `.mts` / `.cts` 规则不覆盖，**不计入**。
  - **CSS 注释**：只数 `src/**/*.css` 的 `/* */`（跳过引号内内容），与 `check-css-comments.ts:46-55` 的遍历范围和 `:9-44` 的扫描逻辑一致。
  - **`.vue`**：规则不查（F5），单列一行"本期不检查、不计入预判"，只报文件数。
  - 三类都不计入：eslint 指令（`eslint-disable*` / `eslint-env` 等）、`/// <reference>`、字符串/模板字面量/正则字面量内部的 `//` 与 `/*`。
  - 与 eslint AST 在边界归属上的差异（如指令后一条注释算谁的）不追责；只对上述域划分与三类假阳性负责。
- **冲突预判：** 按上一条的域扫两行——`source-comments：N 条`、`CSS 注释：M 条`；`.vue` 另起一行只报文件数。写进报告「预计首次 check」，不用"约"。

### 5.5 R5：产物与环境错配（F13、F14）

- **技能资产污染测试收集：治本而非提示。** 把 `assets/smoke/smoke.spec.ts` 改名为 `smoke.spec.ts.tmpl`，`listAssets` 的源/目标映射改为 `smoke/smoke.spec.ts.tmpl → e2e/smoke.spec.ts`，`--with smoke` 行为不变。理由：zi-setup 链接的是整个技能目录，任何匹配默认 include 的文件都会被目标项目收走；改名比让每个项目配 exclude 便宜得多，且只改资产不改机制。`assets/fuzz/*` 与 `assets/checks/tests/*.nodetest.ts` 已不匹配默认 include，无需改。
- **`--with smoke` 与 vitest 的固有冲突：** `e2e/smoke.spec.ts` 会命中 vitest 默认 include，且依赖 `@playwright/test`。检测到 `vitest`/`jest` 配置时，报告必须给出可直接粘的 exclude 片段。这是生态重叠问题，无法靠改名根治。
- **无 remote 判定：用 `git remote get-url origin`，不用 `gh repo view`。** `git` 是硬依赖、零成本；`gh` 未登录、网络失败都会让 `gh repo view` 非零，会误报"未关联远端"。三种情形分开措辞：无 remote / 有 remote 但 gh 未登录 / 有 remote 但 gh 调用失败。`gh` 只留给 ruleset 审计。

## 6. 设计

### 6.1 解析顺序与退出码

`setup.mjs` 的 harness 解析顺序：

1. `--harness` 或 `ZISTACK_HARNESS`（`capability-source: user`）。
2. `.agents/bindings/*.md`：恰好一份且 `detected-at` 未过期 → `capability-source: binding`，非 audit 时写 `last-used-at`；多份 → 跳过本层，stderr 列候选文件名。
3. 环境信号探测（`capability-source: probed`）。
4. 全部落空 → `unknown`，`capability-source: assumed`。

退出码（多因叠加取优先级 2 > 1 > 0；`setup` 与 `init` 两个入口各自判定，互不代判）：

| 入口 | 场景 | 现在 | 改为 |
|---|---|---|---|
| init | apply 成功、无冲突 | 0 | 0 |
| init | 有冲突未覆盖 / 技能索引缺失 / lint-staged 配置缺失（非 scaffold） | 1 | 1 |
| init | 目标不存在、非 Node 栈、参数错 | 2 | 2 |
| setup | 技能链接失败 / 技能清单缺失 | 1 | 1 |
| setup | 目标不存在、非技能仓库、参数错 | 2 | 2 |
| setup | harness 落 `unknown` 且无显式指定、无唯一可用绑定 | 0 | **2** |
| setup | `--audit` 且 harness 落 `unknown` | 0 | **2**（零写入不变） |
| both | 多因叠加（如 setup 探测失败 + 链接失败） | — | **2** |
| init | `--tools gh` 但无 remote | 0 | 0（仅报告提示） |

`unknown` 时 stderr 输出一行可直接执行的修正命令：`未识别 harness。重跑：node <脚本> --target <目录> --harness <名称>`，`<名称>` 取 `HARNESS_NAMES` 首个。技能链接照旧执行，但退出码非 0，调用方不会被骗。

### 6.2 绑定文件 schema 增量

- 新增 `last-used-at`：最近一次命中绑定层的时间，只在非 audit 的 apply 中更新。
- 新增可选 `origin-source`（`user` / `probed` / `assumed`）：建绑定那一刻的能力值来源，写入后不再变。目的：源自 `probed` 的绑定会把一次启发式判断固化成 30 天可信值，报告回显 `binding（源自 probed）` 让误判可追溯。缺字段时按 `user` 处理，不影响读取。
- `detected-at` 语义不变（探测时间），任何场景都不刷新。
- `capability-source` 增第四值 `binding`。下游 `zi-mode`、`zi-panel` 的"assumed 或 probed 按假设对待"条款要改为：`user` 与 `binding` 同档（来自显式声明或已落盘的显式声明），首次依赖某项能力前**不必**强制真实调用验证，但仍受 `detected-at` 30 天过期约束；`assumed`、`probed` 维持现行为。
- `zi-setup/SKILL.md` 的字段说明、"过期/assumed 提示重探"、"unknown 退出码"三段同步更新。

### 6.3 eslint 配置改动（资产）

- 新增 `SCRIPT_FILES = ['scripts/**/*.{js,mjs,cjs,ts}', '*.config.{ts,js,mjs,cjs}', '*.mjs']`，挂 node globals 与 `no-console: off`。
- `no-unused-vars` 按 7.1 的实测结论落地；无论走哪条路，`argsIgnorePattern: '^_'` 语义保持不变。
- 生成配置内不写解释性注释（自身规则：源码不留解释），解释归本 spec。

### 6.4 typecheck 选择（脚本与依赖同源）

ts profile 且该脚本缺失时：`dependencies` 含 `vue` → 脚本 `vue-tsc --noEmit`、依赖清单追加 `vue-tsc`；含 `svelte` → 脚本 `svelte-check`、依赖清单追加 `svelte-check`；否则 `tsc --noEmit`（`typescript` 已在清单）。已有脚本与已有依赖都不动。

### 6.5 报告新增三节

固定顺序插在现有四段之后，空节不输出：

1. **预计首次 check**：`source-comments：N 条`、`CSS 注释：M 条`（两行各标注扫描域）；`.vue` / `.svelte` 单列"未覆盖 K 个文件，不计入预判"。
2. **生成物与格式检查**：`build*` / `generate*` 脚本原文。
3. **运行环境提示**：无 remote（三种措辞）、测试框架会扫 `.agents/` 与 `e2e/`、lint-staged 配置冲突形态。

### 6.6 新增与改动资产

- 新增：根 `eslint.config.ts`、`check:templates` script（F15）。
- 改动：`assets/bootstrap/package.json` 增加 `lint-staged` 键（与 §5.3 的落点一致，避免 scaffold 出生即冲突）。
- 改名：`assets/smoke/smoke.spec.ts` → `smoke.spec.ts.tmpl`，映射表同步。
- 不改：`assets/config/prettierignore`（生成物路径交由报告提示，人判断）。

## 7. 验收

1. **类型规则可用性**：把 `assets/checks/pr-merge.ts` 复制进临时项目，用生成配置跑 `npx eslint <file>` → 0 error。方案一失败则记录输出后走方案二，同一条命令复验。
2. **探测失败可判定**：清空 `DOUBAO*` / `ZISTACK_TOOLS`，在无 `.cursor/.claude/.qoder/.trae` 且无绑定的目录跑 `setup.mjs --target <夹具>` → 退出码 2，stderr 含可复制命令，技能仍已链接。
3. **绑定可复现**：接着跑 `--harness doubao` → 写入绑定、退出 0；再不带参数跑 → 退出 0、`capability-source: binding`、`last-used-at` 更新而 `detected-at` 不变；`--audit` 跑同一目录 → `git status` 干净、`last-used-at` 不变。
4. **多份绑定与退出码组合**：放两份未过期绑定 + 无环境信号 → 不带参数跑 → 退出 2、stderr 列出两个候选；删掉技能目录制造链接失败 + 同上 → 退出 2（2 优先）；`--audit` 在 unknown 目录 → 退出 2 且零写入。
5. **生成物零自伤（三条，不许合并）**：
   - 新建 `node-ts` 夹具，先 `init.mjs --apply --patch-package-json --with docs,pr-gate --tools gh`、装依赖、`npm run check` → 0 error（此时未链接技能）。
   - 同一夹具再跑 `setup.mjs` 链接技能，重跑 `npm run check` → 仍 0 error（验证 F13 改名生效，不再被 vitest 收走）。
   - 空目录 `--scaffold node-ts --apply` 直出 → `package.json` 已含 `lint-staged` 键、报告该节为"已就绪"、装依赖后 `npm run check` → 0 error。
   - `--tools none` 同验一次（不生成 `.github/`）。
6. **冲突预判准确**：ZiDrinkWhat 上 `--audit` → 报告 `source-comments：9 条`、`CSS 注释：0 条`（`f1a00d6`，锚点口径见 §2）；含 `const u = 'http://a'`、`` const t = `/* not a comment */` ``、`/https?:\/\//` 的夹具 → 两条均为 0；含 1 条 `// eslint-disable-next-line`、1 条 `/// <reference>`、2 条普通注释的夹具 → `source-comments：2 条`；含 `.vue` 的 `<script>` 里两条普通注释 + `src/x.mjs` 里两条普通注释的夹具 → 两条预判均为 **0**，且 `.vue` 单独报"1 个文件本期不检查"。后者是域边界的反例锚点，缺了它这次修订就白改。
7. **风格探测有证据**：无分号夹具（≥ 50 行）→ `semi: false` 且报告出行数证据；有分号夹具 → `true`；40 行夹具 → `true` + "无法判定"。
8. **Vue 诚实提示与依赖同源**：含 `vue` 依赖、`.vue` 文件、无 `typecheck` 的夹具 → 报告出现「.vue 未覆盖 N 个文件」，补出 `vue-tsc --noEmit`，且报告的安装清单含 `vue-tsc`。
9. **提交钩子可用**：夹具 `git init` 后提交格式错的 `.ts` → 自动修正并提交；提交含 lint 错误的文件 → 中止并打印；已有 `package.json#lint-staged` 的夹具重跑 `--apply` → 报告记冲突、不覆盖、退出 1；未给 `--patch-package-json` 且无既有配置 → 退出 1 并列为冲突；`--scaffold` 直出的夹具 → 不判冲突、报告"已就绪"。
10. **链接自检区分文案**：未跑 setup 的目录跑 `--audit` → 报"未运行 zi-setup"；跑过 setup 但删掉一个技能目录 → 报"技能缺失：<名>"。
11. **无 remote 三态**：无远端夹具 → "未关联远端"；有远端但 `GH_TOKEN` 失效 → "gh 未登录/鉴权失败"；`git remote get-url` 本身失败 → 第三种措辞。三者退出码均为 0。
12. **根自检能抓回归**：故意给 `assets/checks/pr-merge.ts` 加一行 `any` → `npm run check:templates` 退出非 0 并指出文件行号。

## 8. 风险

- **ts-eslint 与 oxc/eslint 10 不兼容**：7.1 先验，失败即退方案二，代价是配置面变大与速度下降。
- **`binding` 被误用为"永不过期"**：靠 `detected-at` 30 天硬过期 + 报告回显 `capability-source` 收敛；`last-used-at` 只作观测，不参与有效期判定，否则又变成"用一次续一次"。
- **风格探测抖动**：50 行门槛 + 0.3/0.7 双阈值 + 中间值标注"无法判定"，让 diff 而不是判断暴露问题。
- **注释计数与 AST 不一致**：语义在 §5.4 锁定，验收只针对三类假阳性；边界归属差异不追责。
- **`package.json` 的 `lint-staged` 键与既有工具链耦合**：目标项目若用另外的提交门禁（lefthook 等），本项不适用，报告应说明而非强行写入。
- **改名 `smoke.spec.ts.tmpl` 后 Playwright 不认**：`init` 写入时恢复 `.spec.ts` 文件名，验收 5 的第二条覆盖。

## 9. 留给实现者

- 注释计数的扫描实现（字符串/模板/正则三种字面量的跳过策略，`.vue` 的 `<script>` 块提取）。
- **注释扫描不接受纯正则实现。** 模板字面量 `${}` 嵌套、`/` 在正则与除法之间的歧义、含 `//` 的 URL 字符串，这三类用正则必然误判；实现须是一个只认"代码 / 字符串 / 模板 / 正则 / 注释"五态的轻量 lexer（可照 `check-css-comments.ts` 的状态机写法扩展，不引入依赖）。这不是优化项，是验收 6 能否成立的前提。
- **计数域必须与规则作用域同源。** 实现里不得把 `src/**/*.{js,jsx,ts,tsx}` 写成 `src/**` 之类的宽集合；改 eslint 作用域时，同一提交里改计数域，否则预判立刻开始说谎。
- 报告四节的具体文案与排版；`unknown` 时 stderr 那行的取值顺序。
- `check:templates` 的 glob 与 `globalIgnores` 的边界（`assets/**` 里有故意写坏的夹具吗——本期没有，故可全量 lint）。
- 方案二落地时的 parser 选型与 `projectService` 是否需要开启。

## 10. 待用户操作

- **是否允许在 ZiStack 根目录新增 `eslint.config.ts` 与 `check:templates`**。依赖已在（见 F15），成本为 0；但这是把 `assets/**` 纳入本仓检查，需与 12-02 spec 6.7 的边界文字一并修订（建议 6.7 改成"不跑产品级门禁；`assets/**` 的模板自检单独一条"，并在其第 11 节变更记录留痕）。
- **是否同意 `capability-source` 增第四值 `binding`**。前提是 §5.1、§6.2 落地，且 `zi-mode`、`zi-panel` 两份 SKILL.md 同步更新。
- 评审通过后再出 plan；本 spec 不含实现。

## 11. 评审处置（v1 → v2）

| 意见 | 处置 | 说明 |
|---|---|---|
| 1. eslint 已装，§10 前提过时 | 采纳，并扩展到 F15 | 复核属实：依赖 10 项全在 devDependencies，配置 0 个。§4/§5.3/§10 改写；6.7 的"矛盾"精确为"文字没区分依赖与门禁"，改法见 §10 第一条。 |
| 2. 刷新 `detected-at` 违反约束 3 | 采纳 | 新增 `last-used-at`；`--audit` 明确不写；§8 风险里补"`last-used-at` 不参与有效期"。 |
| 3. 多份绑定未定义 | 采纳 | §5.1、§6.1 定义：多份跳过绑定层、列候选；验收 4 覆盖。 |
| 4. 退出码优先级未定义 | 采纳 | §6.1 给出优先级 2 > 1 与 `--audit` 行；验收 4 覆盖三种组合。 |
| 5. vue-tsc 只补脚本不补依赖 | 采纳 | §5.2、§6.4 改成脚本与依赖同源；验收 8 增加安装清单断言。 |
| 6. 验收 4 与 F13 矛盾 | 部分采纳，加了治本 | 验收拆成"未链接 / 已链接"两条；同时把 `smoke.spec.ts` 改名为 `.tmpl`，让链接态也不再被收走。`e2e/smoke.spec.ts` 与 vitest 的冲突是生态重叠，保留人工步骤。 |
| 7. `gh repo view` 判 remote 不可靠 | 采纳 | 改 `git remote get-url origin`，三态措辞分开；验收 11 覆盖。 |
| 8. "偏差 0"与零依赖冲突 | 部分不采纳 | 不同意降级为"约 N"或"改可选复核"：预判的价值就在可数，写"约"等于装饰。改为**锁定计数语义**（§5.4 列明三类假阳性），验收锚定 ZiDrinkWhat=10 与两个夹具；只对锁定语义负责，不追 AST 边界差异。 |
| 9. lint-staged 会被静默遮蔽 | 采纳，并改设计 | 实测 `configFiles.js`：`lint-staged.config.js` 排第 16 位，会被 13 种形态遮蔽。因此不只加检测，改写入 `package.json` 的 `lint-staged` 键（最高优先级），缺失且无既有配置时按冲突处理（退出 1）。 |
| 小项：zi-mode/zi-panel 的 assumed/probed 条款 | 采纳 | §6.2 定义 `binding` 与 `user` 同档，两份 SKILL.md 列入改动清单。 |
| 小项：AGENTS.md 自检文案 | 采纳 | §5.3、验收 10 区分"未运行 zi-setup"与"技能缺失"。 |
| 小项：`--no-warn-ignored` | 采纳 | 进 §9 实现细节（lint-staged 里的 `eslint --fix` 参数）。 |
| 小项：F12/F13 数字不可复核 | 采纳 | §2 开头注明取自 ZiDrinkWhat `f1a00d6`（本地未推送），仅作规模参照。 |

### 11.2 v2 → v3

| 意见 | 处置 | 说明 |
|---|---|---|
| 1. §5.4 计数域 ≠ 规则作用域 | 采纳 | v2 把 `.vue` 的 `<script>` 与 `src/**/*.{mjs,cjs}` 计入，但规则只挂 `src/**/*.{js,jsx,ts,tsx}`（`eslint.config.ts:57`），CSS 另由 `check-css-comments.ts` 扫 `src/**/*.css`。计数域改为与两条规则逐一对应，`.vue` 单列"本期不检查、不计入"；验收 6 增加"`.vue` + `.mjs` 均为 0"的反例锚点。域锁对，0 偏差才成立。 |
| 2. §2 与验收 6 自相矛盾 | 采纳 | §2 拆成"规模参照（40/59/12）"与"验收锚点（10 + 1）"两类。 |
| 3. bootstrap 缺 `lint-staged` 键 | 采纳 | `assets/bootstrap/package.json` 同步加键；scaffold 直出不适用冲突判定；§6.6 与验收 5、9 补 scaffold 路径 |
| 小项：`.lintstagedrc*` 是 10 种不是 9 种 | 采纳 | 裸文件 + 9 个扩展名变体；19 项总数与第 16 位不变 |
| 小项：退出码表混了两个入口 | 采纳 | 加"入口"列，`setup` / `init` 各自判定；补 scaffold 与多因叠加行 |
| 小项：注释扫描不能用纯正则 | 采纳并写死 | §9 明确要求五态轻量 lexer，列为验收 6 的前提而非优化项；另加"计数域与规则作用域同源"约束 |
| 建议：绑定保留原始来源 | 采纳（可选字段） | §6.2 增 `origin-source`，报告回显 `binding（源自 probed）`；缺字段按 `user` 读，不阻塞 |
