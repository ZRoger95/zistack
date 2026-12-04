# zistack 首次接入缺陷修复 实施计划

状态：已实现（2026-12-04，Task 1–13 已执行；提交由用户决定）

勾选口径：执行时的 `- [ ]` 原样保留、不回填勾选；完成状态以本行状态为准。

**Goal:** 按 spec v3 修掉 15 条已证实缺陷——harness 探测以绑定文件为事实源且失败可判定、生成资产自身 0 报错、对未覆盖语言不再报绿、apply 报告能预告首跑冲突量、技能资产不再污染目标项目测试收集。

**Architecture:** 判断层（三份 SKILL.md）只改字段语义与退出码语义；机械层在 `skills/zi-guardrails/scripts/lib/` 新增两个纯函数模块（注释扫描、风格探测），把两者的结论同时接进**报告**与**写入路径**（风格探测决定 `.prettierrc.json` 的 `semi`），并把 `report.mjs` 扩成"四节固定 + 三节可选"；移植层只动 `setup.mjs` 的解析顺序与绑定字段，不新增信号源。资产侧三类改动：eslint 规则集、`lint-staged` 落点、`smoke.spec.ts` 改名。

**Tech Stack:** Node ≥ 22.18（ESM，`node:test` + `node:assert/strict`，零依赖只用 `node:` 内置）；`npm test` 跑 `.nodetest.mjs`（显式文件列表），`npm run test:checks` 跑 `assets/checks/tests/*.nodetest.ts`（`--experimental-strip-types`）。

**Spec:** `docs/superpowers/specs/2026-12-04-zistack-first-run-fixes.md`（v3，7 节验收为完成判据）

## Global Constraints

- 除 Task 2 的 `@typescript-eslint` 外不引入新依赖；脚本一律只用 `node:` 内置。
- 写入只做加法：不存在才写；内容相同记「已就绪」；不同记冲突，不覆盖。
- 两个入口的退出码各自判定，不互相代判；多因叠加取 2 > 1 > 0。
- `--audit` 零写入：不得刷新 `last-used-at`、`origin-source`，不得写 `.prettierrc.json`。
- 计数域必须与规则作用域同源（`src/**/*.{js,jsx,ts,tsx}` / `src/**/*.css`），改一处必须同一提交改另一处。
- **每新增一个 `.nodetest` 文件，同一任务内追加到根 `package.json` 的对应 script**；漏加等于 CI 跑不到，Task 1 与 Task 4 各有一处。
- 不代用户提交：每个任务末尾只跑验证并汇报，不执行 `git commit` / `git push`。
- 标注 **[外部]** 的步骤需要 ZiDrinkWhat 在工作区且 `node_modules` 已装；它们统一汇总在文末"手动收尾"，仓内 CI 不覆盖。

## Review Focus

1. **Task 2 的方案一可能不成立。** `@typescript-eslint/no-unused-vars` 依赖自家 parser 的作用域分析，在 oxc parser 下可能直接抛错。允许失败并落方案二，但不允许"关规则让 check 变绿"——违反 spec 反目标第二条。
2. **Task 4 的计数域写宽就全盘皆输。** 写成 `src/**` 通配会高估，报告立刻不可信；夹具里那条 `.vue` + `.mjs` 计 0 的反例就是防线，别删。
3. **Task 4 的修复本体是写入路径，不是报告。** 只把 `semi` 结论写进报告而不改 `.prettierrc.json` 的生成内容，F11 等于没修。
4. **Task 9 拆字段会误伤审计门槛。** 现 `readGitHub` 认 `.github/` 或 `.git/config` 含 `github.com`；门槛若只看 `.github/`，"有 remote 还没 `.github/`"的仓库会静默跳过 ruleset 审计。
5. **Task 10 改的是首次成功路径。** "恰好一份有效绑定"不能放松成"找到就用"，否则多 harness 并存会被锁死在一个身份上。
6. **Task 13 是唯一能证明"生成物零自伤"的证据。** 仓内单测只证明函数对，证明不了装完能跑。

---

### Task 1: 根自检骨架（红基线）

**Files:**
- Create: `eslint.config.ts`（仓库根）
- Create: `skills/zi-guardrails/scripts/eslint-config.nodetest.mjs`
- Modify: `package.json`（新增 `check:templates`；**并把新 nodetest 追加进 `test` 列表**）

**Interfaces:**
- Consumes: `skills/zi-guardrails/assets/config/eslint.config.ts` 的规则集（先抄一份，Task 2 再收敛）。
- Produces: `npm run check:templates` → 对 `assets/**/*.{ts,js,mjs,cjs}` 跑 lint；退出 0 干净 / 1 有错 / 2 配置加载失败。

- [ ] **Step 1: 写根配置**

只覆盖 `assets/**`：`@eslint/js` 推荐集 + `eslint-parser-oxc` + `globals.node`；**不开** `source-comments/no-comments`（资产含解释性注释，spec §10 第一条已确认）；`no-console: off`（资产是 CLI）。

- [ ] **Step 2: 接 script 与测试入口**

`package.json` 加 `"check:templates": "eslint assets --max-warnings=0"`，并把 `skills/zi-guardrails/scripts/eslint-config.nodetest.mjs` 追加进 `test` 的文件列表（照现有 5 条 `node --test` 的写法）。

- [ ] **Step 3: 跑出红基线**

Run: `npm run check:templates`
Expected: 退出 1；输出**必须包含** `skills/zi-guardrails/assets/checks/pr-merge.ts` 的 4 条 `no-unused-vars`（`:14`、`:18`、`:20`、`:100` 附近）。把实际条数记进汇报，作 Task 2 的对照。

- [ ] **Step 4: 确认作用域没写错**

Run: `npx eslint --print-config skills/zi-guardrails/assets/checks/pr-merge.ts | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{console.log(JSON.parse(s).rules['source-comments/no-comments']??'absent')})"`
Expected: 输出 `absent`。

---

### Task 2: 规则迁移，让自检转绿（F3、F4、F8）

**Files:**
- Modify: `skills/zi-guardrails/assets/config/eslint.config.ts`
- Modify: `skills/zi-guardrails/scripts/lib/assets.mjs`（`installDependencies`）
- Modify: `eslint.config.ts`（根）
- Modify: `package.json`（依赖）

**Interfaces:**
- Produces: 资产配置新增 `SCRIPT_FILES = ['scripts/**/*.{js,mjs,cjs,ts}', '*.config.{ts,js,mjs,cjs}', '*.mjs']`，挂 `globals.node` 与 `no-console: off`；`no-unused-vars` 换成能跳过 TS 类型位置的实现。

- [ ] **Step 1: 方案一探针（不改资产，先验）**

Run: `npm add -D @typescript-eslint/eslint-plugin`（**方案一只需 plugin，别装 parser**），根配置改挂 `'@typescript-eslint/no-unused-vars': ['error', {argsIgnorePattern:'^_', caughtErrorsIgnorePattern:'^_', varsIgnorePattern:'^_'}]` 并关掉核心 `'no-unused-vars': 'off'`。
Run: `npm run check:templates`
Expected: 退出 0。若报 `TypeError` / `parserServices` / `Cannot read properties of undefined` → 方案一不成立，进 Step 2；不得用"关规则"绕过。

- [ ] **Step 2: 方案二兜底（仅当 Step 1 失败）**

Run: `npm add -D @typescript-eslint/parser`，parser 换为它，复跑 Step 1 同一条命令。
Expected: 退出 0。仍失败则停止本任务、汇报、回 spec §5.2 重选型——不自行发明第三种方案。

- [ ] **Step 3: 落进资产并同源**

定稿规则写进 `assets/config/eslint.config.ts`（含 `SCRIPT_FILES`）；根配置引用同一份（不便 import 则逐条注明"与资产同步，改动成对"）。`installDependencies` 只追加实际用到的包：方案一加 `@typescript-eslint/eslint-plugin`，方案二再加 `@typescript-eslint/parser`。

- [ ] **Step 4: 生成物验证（spec 7.1，夹具布局写死）**

夹具目录结构必须与资产里的相对 import 一致，否则 config 加载即失败：

```
<tmp>/package.json                      # { "type": "module" }
<tmp>/eslint.config.ts                  # 从 assets/config/ 复制
<tmp>/scripts/checks/no-source-comments-rule.ts
<tmp>/scripts/checks/pr-merge.ts
<tmp>/scripts/checks/lib/pr-merge.ts
<tmp>/node_modules -> G:\jiemi\WorkSpace_idea\ZiStack\node_modules   # junction
```

Run: `cd <tmp>; npx eslint scripts/checks/pr-merge.ts`
Expected: `0 problems`。

- [ ] **Step 5: 负向验证（spec 验收 12）**

在 `assets/checks/pr-merge.ts` 顶部临时插一行 `const probe: any = 1;`
Run: `npm run check:templates`
Expected: 退出 1，报 `禁止 any` 且指出该文件与行号。**然后删掉这行并复跑，确认回到 0**——不还原会污染后续任务。

---

### Task 3: 报告结构扩展为"四节固定 + 三节可选"

**Files:**
- Modify: `skills/zi-guardrails/scripts/lib/report.mjs`
- Modify: `skills/zi-guardrails/scripts/init.nodetest.mjs`

**Interfaces:**
- Produces: `renderReport({ detection, plan, options, manual, predict })`；`predict = { sourceComments?, cssComments?, uncoveredFiles?, style?, buildScripts?, envNotes? }`，`style = { semi, withSemi, total, decided }`。任一字段缺省或空数组时**整节不输出**。

- [ ] **Step 1: 写失败测试**

四条：无 `predict` → 只有四节；`predict` 全空 → 仍四节；`sourceComments: 3` → 出现 `## 预计首次 check` 且含 `source-comments：3 条`，四节顺序不变（照 `:198` 的断言方式）；`style: {semi:false, withSemi:12, total:210, decided:true}` → 同节出现 `风格：semi:false（12/210 行带分号）`。

- [ ] **Step 2: 跑确认失败**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: FAIL（找不到 `## 预计首次 check`）。

- [ ] **Step 3: 实现三节**

`HEADINGS` 四节不动，新增可选节数组，插在四节之后；节序：`## 预计首次 check` → `## 生成物与格式检查` → `## 运行环境提示`。

- [ ] **Step 4: 跑通**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS，原有 459 行测试全绿。

---

### Task 4: 注释计数、风格探测，以及 `.prettierrc.json` 的写入（F11、F12）

**Files:**
- Create: `skills/zi-guardrails/scripts/lib/comment-scan.mjs`
- Create: `skills/zi-guardrails/scripts/lib/comment-scan.nodetest.mjs`
- Create: `skills/zi-guardrails/scripts/lib/style-probe.mjs`
- Create: `skills/zi-guardrails/scripts/lib/style-probe.nodetest.mjs`
- Modify: `skills/zi-guardrails/scripts/init.mjs`（`predict` + prettierrc 内容）
- Modify: `package.json`（两个新 nodetest 进 `test` 列表）

**Interfaces:**
- Produces:
  - `scanComments(root) → { sourceComments, cssComments, uncovered: {ext,count}[] }`；域：`sourceComments` 只扫 `src/**/*.{js,jsx,ts,tsx}`，`cssComments` 只扫 `src/**/*.css` 的 `/* */`，`uncovered` 数 `src/**` 下 `.vue`/`.svelte`。排除：eslint 指令、`/// <reference>`、字符串/模板/正则字面量内部。
  - `probeSemi(root) → { semi, withSemi, total, decided }`；`total < 50` 或比例在 0.3~0.7 → `decided:false`。
  - **写入路径**：`init` 在 `isNode && !scaffold && probe.decided && !probe.semi` 时，用 `assetWithContent('config/prettierrc.json', '.prettierrc.json', 改写内容)` 替换该资产，把 `"semi": true` 改为 `false`；其余字段不动。
- `comment-scan` 必须是五态 lexer（代码/字符串/模板/正则/注释），**不接受纯正则**；`style-probe` 可按行统计（去空行与注释行）。

- [ ] **Step 1: 写失败测试（注释）**

夹具覆盖 spec 7.6 四锚点：`.ts` 两条普通注释 → 2；`const u='http://a'` / 反引号内 `/* not a comment */` / `/https?:\/\//` → 0；1 条 `eslint-disable-next-line` + 1 条 `/// <reference>` + 2 条普通 → 2；`.vue` 的 `<script>` 两条 + `src/x.mjs` 两条 → `sourceComments` 为 0 且 `uncovered` 含 `{ext:'.vue',count:1}`。

- [ ] **Step 2: 跑确认失败**

Run: `node --test skills/zi-guardrails/scripts/lib/comment-scan.nodetest.mjs`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现 lexer**

`.vue` 只提取首个 `<script>` 块但不计数（spec：单列文件数）。

- [ ] **Step 4: 风格测试并跑通**

无分号 60 行 → `semi:false, decided:true`；全分号 60 行 → `true`；40 行 → `decided:false`。
Run: `node --test skills/zi-guardrails/scripts/lib/comment-scan.nodetest.mjs skills/zi-guardrails/scripts/lib/style-probe.nodetest.mjs`
Expected: PASS。

- [ ] **Step 5: 接进写入路径与报告**

`runCli` 在 `isNode && !scaffold` 时算两份结果：一份替换 prettierrc 资产（仅 `--apply` 且 `decided && !semi`），一份进 `predict`。`--audit` 只算不写。
Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS；新增两条断言：无分号夹具 `--apply` 后读到的 `.prettierrc.json` 是 `"semi": false`；`--audit` 后该文件不存在。

- [ ] **Step 6: 真实锚点复核 [外部]**

Run: `node skills/zi-guardrails/scripts/init.mjs --target G:\jiemi\WorkSpace_idea\ZiDrinkWhat --with docs,pr-gate --tools gh --audit`
Expected: 报告含 `source-comments：10 条`、`CSS 注释：1 条`、`.vue 未覆盖 N 个文件`、`风格：semi:false（…/… 行带分号）`；且 `git status` 干净（audit 零写入）。

---

### Task 5: `.vue` 诚实提示与 typecheck/依赖同源（F5、F6）

**Files:**
- Modify: `skills/zi-guardrails/scripts/lib/detect.mjs`（`hasVue` / `hasSvelte`）
- Modify: `skills/zi-guardrails/scripts/lib/assets.mjs`（`buildScripts` 的 typecheck、`installDependencies`）
- Modify: `skills/zi-guardrails/scripts/init.nodetest.mjs`

**Interfaces:**
- Produces: ts profile 缺 `typecheck` 时按框架写 `vue-tsc --noEmit` / `svelte-check` / `tsc --noEmit`；依赖清单同步追加 `vue-tsc` / `svelte-check`。已有脚本或依赖不动。

- [ ] **Step 1: 写失败测试**

四条：含 `vue` 且无 `typecheck` → `vue-tsc --noEmit` 且依赖清单含 `vue-tsc`；含 `svelte` → `svelte-check`；纯 node-ts → `tsc --noEmit` 且不含 `vue-tsc`；已有 `typecheck: 'custom'` → 保持原样。

- [ ] **Step 2: 跑确认失败 → 实现 → 跑通**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: 先 FAIL 后 PASS。

- [ ] **Step 3: 接报告**

`predict.uncoveredFiles` 计数 > 0 时，在 `## 预计首次 check` 追加"`.vue`/`.svelte` 本期不检查、不计入预判"。

---

### Task 6: `lint-staged` 落 `package.json` + bootstrap 同步（F7）

**Files:**
- Modify: `skills/zi-guardrails/scripts/init.mjs`（`patchPackageJson`、冲突判定）
- Modify: `skills/zi-guardrails/scripts/lib/assets.mjs`
- Modify: `skills/zi-guardrails/assets/bootstrap/package.json`
- Modify: `skills/zi-guardrails/scripts/init.nodetest.mjs`

**Interfaces:**
- Produces:
  - `patchPackageJson` 在 `--patch-package-json` 且目标无任何既有 lint-staged 形态时写入 `lint-staged` 键：`*.{ts,tsx,js,mjs,cjs}` → `eslint --fix --no-warn-ignored` + `prettier --write`；`*.{vue,css,html,json,md,yml,yaml}` → `prettier --write`。
  - `detectLintStaged(target) → {form, path} | null`，覆盖 19 项搜索顺序里的全部形态。
  - 冲突规则：既有形态存在 → 冲突（1）；**写入 `pre-commit` 钩子时**既无 `--patch-package-json` 也无既有形态 → 冲突（1）；`--scaffold` → 不判冲突。

- [ ] **Step 1: 写失败测试**

五条，夹具一律是 **`node-ts` 夹具（含 `package.json` + `tsconfig.json`）**，不是真空目录（真空目录会被 `refusalFor` 拒绝、退出 2）：空配置项目 + `--patch-package-json --apply` → 有 `lint-staged` 键且 `package.json.bak` 存在；已有 `package.json#lint-staged` → 冲突 1、不覆盖；已有 `.lintstagedrc.json` → 冲突 1、不写键；无既有配置且无 `--patch-package-json` → 冲突 1；`--scaffold node-ts --apply` → 键由模板自带、报告无冲突、退出 0。

- [ ] **Step 2: 跑确认失败 → 实现 → 跑通**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS。

- [ ] **Step 3: 钩子链路两条路径都验**

夹具 `git init` → `npm i` 最小依赖 → `npm run prepare`。
路径 A：制造格式错的 `.ts` 并 `git add`，`npx lint-staged` → 文件被 prettier 修正，退出 0。
路径 B：制造含 lint 错误（如 `const a: any = 1`）的 `.ts` 并 `git add`，`npx lint-staged` → **退出非 0** 且打印 `禁止 any`；`git commit -m "feat: x"` → 提交被中止。

---

### Task 7: AGENTS.md 链接修正与自检文案（F10）

**Files:**
- Modify: `skills/zi-guardrails/assets/docs/AGENTS.md`
- Modify: `skills/zi-guardrails/scripts/init.mjs`（apply 后自检）
- Modify: `skills/zi-guardrails/scripts/init.nodetest.mjs`

**Interfaces:**
- Produces: `verifySkillLinks(target) → {state: 'no-setup' | 'ok' | 'missing', missing: string[]}`；`no-setup` = `.agents/skills/` 不存在；`missing` = 存在但指向的目标不存在。

- [ ] **Step 1: 改模板**

4 条 `skills/zi-*/SKILL.md` → `.agents/skills/zi-*/SKILL.md`。

- [ ] **Step 2: 写失败测试**

三条：未跑 setup → 报告"未运行 zi-setup"；跑过 setup 但删掉一个链接 → 报告"技能缺失：<名>"；链接齐全 → 不出现。再加一条：`no-setup` 状态下报告不得因此非零退出（提示而非失败）。

- [ ] **Step 3: 实现并跑通**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS。

---

### Task 8: `smoke.spec.ts` 改名，停止污染测试收集（F13）

**Files:**
- Rename: `skills/zi-guardrails/assets/smoke/smoke.spec.ts` → `smoke.spec.ts.tmpl`
- Modify: `skills/zi-guardrails/scripts/lib/assets.mjs:136`（source 字段）
- Modify: `skills/zi-guardrails/scripts/init.nodetest.mjs`

**Interfaces:**
- Produces: `listAssets({with:['smoke']})` 的 `source` 指向 `.tmpl`，`path` 仍为 `e2e/smoke.spec.ts`；对外行为不变。

- [ ] **Step 1: 改名并改映射**

`git mv` 保留历史，只改 source 字段。

- [ ] **Step 2: 验证既有断言**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS（`:360` 与 `:364-373` 不改）。

- [ ] **Step 3: 验证链接态 [外部]**

Run: `Get-ChildItem G:\jiemi\WorkSpace_idea\ZiDrinkWhat\.agents\skills\zi-guardrails\assets\smoke`
Expected: 只有 `smoke.spec.ts.tmpl`。
Run: 在 ZiDrinkWhat 目录 `npm run test`
Expected: `Test Files 11 passed (11)`，不再出现 `Failed to load url ... smoke.spec.ts`。

---

### Task 9: 无 remote 的三态判定（F14）

**Files:**
- Modify: `skills/zi-guardrails/scripts/lib/detect.mjs`（`readGitHub` 拆分）
- Modify: `skills/zi-guardrails/scripts/init.mjs`（措辞、`repoSlug` 来源）
- Modify: `skills/zi-guardrails/scripts/init.nodetest.mjs`

**Interfaces:**
- Produces:
  - `hasGitHub` = `.github/` 是否存在；`hasRemote` = `git -C <root> remote get-url origin` 成功（git 不可用时回退读 `.git/config` 含 `github.com`，保持现行为）。
  - **ruleset 审计门槛改为 `hasGitHub || hasRemote`**，不得只看 `hasGitHub`。
  - `repoSlug` 优先从 remote URL 解析 `github.com[:/]owner/repo`，解析不到再退 `gh repo view`。
  - 报告三态：无 remote → `仓库未关联远端，CI 不会运行`；有 remote 但 gh 未登录 → `gh 未登录，跳过 ruleset 审计`；gh 调用失败 → `gh 调用失败：<首行>，跳过 ruleset 审计`。三者都不改退出码。

- [ ] **Step 1: 写失败测试**

四条：无 `.git` 远端 → 第一种文案；`git init` + `git remote add origin` + 注入 gh 返回 401 → 第二种；`runGh` 抛错 → 第三种；**有 remote 但无 `.github/` → 审计照常进入**（断言 `auditRuleset` 被调用或报告出现 ruleset 相关行），这条防的是字段拆分后的行为回归。

- [ ] **Step 2: 实现并跑通**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS。

- [ ] **Step 3: 反向确认旧误判消失**

Run: 在无 remote 夹具注入"gh 未登录"的 `runGh`
Expected: 报告是"未关联远端"，不是"gh 未登录"。

---

### Task 10: 绑定层成为事实源（F1、F2）

**Files:**
- Modify: `skills/zi-setup/scripts/setup.mjs`
- Modify: `skills/zi-setup/scripts/lib/binding.mjs`
- Modify: `skills/zi-setup/scripts/setup.nodetest.mjs`

**Interfaces:**
- Produces:
  - `readBindings(target) → {harness, detectedAt, originSource, path}[]`（字段缺失或 30 天过期视为无效）。
  - 解析顺序：显式 → 唯一有效绑定（`binding`）→ 环境信号（`probed`）→ `unknown`（`assumed`）。
  - 写：命中绑定层时非 audit 只更新 `last-used-at`；新建时写 `origin-source`。
  - 退出码：`unknown` 且无显式、无唯一有效绑定 → 2（audit 同样 2，零写入）；与链接失败叠加仍为 2。

- [ ] **Step 1: 写失败测试（七条）**

① 无信号无绑定 → 2、stderr 含 `--harness`；② `--harness doubao` → 0、写绑定、`origin-source: user`；③ 再不带参 → 0、`capability-source: binding`、`last-used-at` 更新、`detected-at` 不变；④ `--audit` 同目录 → 零写入（比对 mtime 与内容）；⑤ 两份有效绑定 → 2、stderr 列出两个文件名；⑥ 绑定超 30 天 → 无效、2；⑦ 注入 `io.install` 返回 `failed: [{name:'x'}]` 且无信号 → **2**（验证 2 优先于 1）。

- [ ] **Step 2: 跑确认失败 → 实现 → 跑通**

Run: `node --test skills/zi-setup/scripts/setup.nodetest.mjs`
Expected: PASS，原有链接回退用例不受影响。

- [ ] **Step 3: 真实跨进程场景 [外部]**

Run: `Remove-Item Env:DOUBAO_*` 后跑 `node skills/zi-setup/scripts/setup.mjs --target G:\jiemi\WorkSpace_idea\ZiDrinkWhat`
Expected: 退出 0（命中已有 `doubao.md`）、`capability-source: binding`；绑定文件 diff **仅 `last-used-at` 一行**（若 `.agents/` 在 gitignore 内则 `git status` 干净，两种都算通过，但必须逐字确认 diff 内容）。

---

### Task 11: 三份 SKILL.md 同步（字段语义与退出码）

**Files:**
- Modify: `skills/zi-setup/SKILL.md`
- Modify: `skills/zi-mode/SKILL.md`（`:14`、`:41`）
- Modify: `skills/zi-panel/SKILL.md`（`:41` 附近）

**Interfaces:**
- Produces: `capability-source` 四值；`user` / `binding` 同档（首次依赖不必强制真实调用验证），`assumed` / `probed` 维持现行为；`last-used-at` 不参与有效期；`unknown` 退出码 2 与修复命令；zi-setup 的"探测信号"节补"绑定层优先于环境信号，多份跳过"。

- [ ] **Step 1: 改三份正文**

只改字段与语义段落，不加新章节。

- [ ] **Step 2: 引用闭合 + 渲染后体量实测**

Run: `npm run check:refs`
Expected: 退出 0。
Run: 用 `init.mjs --audit` 渲染出 AGENTS.md 后按 `check-doc-budget` 的算法数字符
Run: `node --experimental-strip-types -e "const s=require('fs').readFileSync('<渲染后的 AGENTS.md>','utf8');console.log([...s].filter(c=>!/\s/u.test(c)).length)"`
Expected: ≤ 4550。**不拿 `docBudget.nodetest.ts` 替代**——它验的是计数逻辑，不是模板实际长度（Task 7 把 4 条链接各加长约 8 字符，必须实测）。

---

### Task 12: 收尾：改 6.7、标状态

**Files:**
- Modify: `docs/superpowers/specs/2026-12-02-zistack-design.md`（6.7 拆句 + 第 11 节变更记录）
- Modify: `docs/superpowers/specs/2026-12-04-zistack-first-run-fixes.md`（状态改「已实现」）
- Modify: `docs/superpowers/plans/2026-12-04-zistack-first-run-fixes.md`（本文件头）

- [ ] **Step 1: 改 6.7**

拆成两句：依赖可为跑 `assets/checks/tests` 而存在；门禁仍只到 CI + ruleset；`check:templates` 是单独一条模板自检。第 11 节加 2026-12-04 变更记录。

- [ ] **Step 2: 仓内全量回归**

Run: `npm test`
Expected: 全部 PASS，含新增的三个 nodetest。
Run: `npm run test:checks`
Expected: PASS。
Run: `npm run check:templates`
Expected: 退出 0。
Run: `npm run check:refs`
Expected: 退出 0。

---

### Task 13: 端到端夹具——"生成物零自伤"（spec 验收 5）

**Files:**
- 无仓内改动；夹具建在系统临时目录（不进版本库）。

**Interfaces:**
- Consumes: Task 1-9 全部产物。
- Produces: 三条独立证据 + 一条 `--tools none` 证据。

- [ ] **Step 1: 夹具 A（未链接技能）**

建 `<tmp>/a`，写 `package.json`（`{"name":"a","private":true,"type":"module"}`）与 `tsconfig.json`（`{"compilerOptions":{"strict":true,"noEmit":true,"target":"ES2022","module":"ESNext","moduleResolution":"Bundler"}}`），`git init`。
Run: `node skills/zi-guardrails/scripts/init.mjs --target <tmp>/a --with docs,pr-gate --tools gh --apply --patch-package-json`
Run: `cd <tmp>/a; npm i -D eslint @eslint/js <所选 parser/plugin> globals jiti prettier @commitlint/cli @commitlint/config-conventional husky lint-staged typescript @types/node vitest`（清单取自报告"安装依赖"一行，不要手抄）
Run: `npm run prepare; npm run check`
Expected: **退出 0**。此处若红，红在哪条规则就修哪条，不许改测试绕开。

- [ ] **Step 2: 夹具 A 再链接技能（F13 回归）**

Run: `node skills/zi-setup/scripts/setup.mjs --target <tmp>/a --harness doubao`
See: `.agents/skills/` 出现 22 个链接，且 `assets/smoke/` 下没有 `*.spec.ts`
Run: `cd <tmp>/a; npm run check`
Expected: **仍退出 0**。

- [ ] **Step 3: 夹具 B（`--tools none`）**

同上重复 Step 1，但 `--tools none`。
Expected: 退出 0；`.github/` 不存在；报告含"未支持 GitHub 门禁"。

- [ ] **Step 4: 夹具 C（`--scaffold` 直出）**

Run: 空目录 `<tmp>/c` 上 `node skills/zi-guardrails/scripts/init.mjs --target <tmp>/c --scaffold node-ts --apply --patch-package-json`
See: `package.json` 自带 `lint-staged` 键，报告"已就绪"、无冲突
Run: `cd <tmp>/c; npm i -D <按报告清单>; npm run check`
Expected: 退出 0。

## 手动收尾（不在任务内，需人执行）

以下步骤都需要 ZiDrinkWhat 在工作区且 `node_modules` 已装，仓内 CI 不覆盖。任务里的命中点：Task 4 Step 6、Task 8 Step 3、Task 10 Step 3。

- **ZiDrinkWhat 审计回归**：`init.mjs --audit` 产出应为 `source-comments：10 条`、`CSS 注释：1 条`、`.vue N 个文件`、无 remote 提示、lint-staged 冲突提示（该项目 `package.json` 已有键）；同时 `git status` 干净。
- **ZiDrinkWhat 测试回归**：`npm run test` 回到 `11 passed`。
- **ZiDrinkWhat 绑定回归**：无 `DOUBAO*` 环境下 `setup.mjs` 命中既有绑定、退出 0、diff 只有 `last-used-at`。
- **若 Task 2 走了方案二**（换 parser）：目标项目需重跑一次依赖安装与 `format`——parser 变更可能改变格式判定。
- 根 `eslint.config.ts` 与资产配置若无法共享实现，需在 PR 备注写清"改动成对"的维护约定。
- 本计划不含提交；任务全部结束后由用户决定分支与提交方式。
