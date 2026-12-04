# zistack A 期实施计划：工程护栏 + 环境绑定安装

状态：已实现（A 期）

勾选口径：执行时的 `- [ ]` 原样保留、不回填勾选；完成状态以本行状态为准。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 zistack 仓库落地 A 期两个自包含技能——zi-guardrails（幂等装项目机械层 + 只读体检 + 仓库规则审计）与 zi-setup（探测 harness、写 per-harness 绑定、junction 安装技能），并用 zistack 自身狗食验收。

**Architecture:** 纯函数层（detect / classify / renderReport / detectHarness / binding）与 CLI 分离，CLI 只做参数解析和 IO；模板资产归各技能 `assets/`，不设根 `templates/`，保持自包含（对设计 6.1 树的一处细化）。zi-setup 管 harness 侧（绑定 + junction），zi-guardrails/init.mjs 管项目侧（机械层文件 + AGENTS.md 索引），先 setup 后 init，两入口不合并（对设计 6.2 步骤 4 的细化：AGENTS.md 索引由 guardrails `--with docs` 安装，setup 末尾只提示下一步）。所有自测用 `node:test`，零构建步骤。

**Tech Stack:** Node ≥ 22.18（ESM、`.mjs` 脚本、`.ts` 检查脚本走 `--experimental-strip-types`）、`node:test` + `node:assert/strict`；目标项目侧 ESLint / Prettier / Commitlint / Husky / lint-staged / Vitest / Playwright / GitHub Actions。

**Spec:** `docs/superpowers/specs/2026-12-02-zistack-design.md`（本仓库）。init.mjs 行为契约与判断层九条沿用 `$WORKSPACE_IDEA/ZiLucidRedis/docs/superpowers/specs/2026-11-30-project-guardrails-design.md`（5.3 / 5.6 / 5.7 / 5.8）；模板与检查脚本的真实来源是 ZiLucidRedis 仓库现有文件。执行者两份 spec 都读。

## Global Constraints

- Node ≥ 22.18；`init.mjs` 与 `setup.mjs` 零依赖，只用 `node:` 内置模块。
- 写入只做加法：不存在才写；内容相同记"已就绪"；不同记冲突，绝不覆盖（`--force` 显式才覆盖）；`--audit` 零写入，报告打 stdout，`git status` 干净。
- 不代用户提交：每个任务末尾只跑验证并汇报，不执行 `git commit` / `git push`；提交由用户决定。
- 包管理器只支持 npm / pnpm；profile 只有 `ts` / `js`；React 差异走 `--with react` 规则包，不是独立 profile；其余生态走 `none` 或报告写明不支持。
- 生成物内路径一律相对目标项目根，不写绝对路径、不写本机用户名、不出现 `ZiLucidRedis`。
- 文档中外部仓库路径用环境变量 `$WORKSPACE_IDEA`（本机工作区根）/ `$USERPROFILE`（用户目录）表示，agent 运行时从环境解析，缺失则询问用户；文档与生成物均不写死本机绝对路径。
- 检查脚本必须能单独运行；缺环境变量时以 2 退出，不抛未捕获异常。
- 目标项目 `npm test` 无测试文件时也成功（`--passWithNoTests`）。
- 技能正文只用中性动词，不出现工具专名 / 模型 slug / 字段名；harness 差异进绑定文件与安装脚本。
- 模板占位符只允许 `{{PM}}`、`{{BRANCH}}`、`{{NODE_VERSION}}`（默认 24），替换后无残留 `{{`。
- 新文件放 `skills/zi-guardrails/` 与 `skills/zi-setup/`；zistack 自身根允许 `package.json` 与 `.gitignore`（狗食与 `node --test` 用），不改 ZiLucidRedis 产品代码。
- 检查脚本测试后缀用 `.nodetest.ts`，避免被目标项目 vitest 收集（台账 ruling）。

## Review Focus

1. 目标目录已有同名不同内容文件（如自维护 `eslint.config.js`）→ 报告"冲突待决定"，不覆盖，退出 1。
2. 目标目录非 Node 项目（无 `package.json`）→ 退出 2，零写入。
3. 连跑两次 `--apply` → 第二次除 `guardrails-report.md` 外无任何改动，已有文件 mtime 不变。
4. 无 `gh` / 未登录 / 仓库不在 GitHub → 自动降 `web` 或 `none`，不报错、不阻塞其余文件生成。
5. Vue 项目（`vue-element-admin`）`--audit` → 报告不出现 React 规则或 `.tsx` 条目，目录零新增。
6. 同一项目在不同 harness 重跑 setup → 只写当前 harness 那份绑定，其余绑定文件不动。
7. junction 失败（无权限/非开发者模式）→ 回退复制，报告注明漂移风险，不静默失败。

---

### Task 1: zi-guardrails 探测 / 分类 / 报告纯函数

**Files:**
- Create: `skills/zi-guardrails/scripts/lib/detect.mjs`
- Create: `skills/zi-guardrails/scripts/lib/plan.mjs`
- Create: `skills/zi-guardrails/scripts/lib/report.mjs`
- Test: `skills/zi-guardrails/scripts/init.nodetest.mjs`

**Interfaces:**
- Consumes: 无（首任务）。
- Produces:
  - `detect(root, deps = {}) → Detection`，`deps.runGh?: () => boolean`（默认 `spawnSync('gh', ['auth','status'])` 判成功）。`Detection = { isNode, profile: 'ts'|'js', hasReact: boolean, pm: 'npm'|'pnpm', branch: 'master'|'main'|null, hasGit, hasGitHub, tools: 'gh'|'web' }`。规则：`isNode` = 存在 `package.json`；`profile` = 有 `tsconfig.json` → `ts`，否则 `js`；`hasReact` = `dependencies` + `devDependencies` 合并含 `react`；`pm` = 有 `pnpm-lock.yaml` → `pnpm` 否则 `npm`；`branch` 读 `.git/HEAD` 的 `ref: refs/heads/<name>`，只认 master/main，其余 null；`hasGitHub` = 存在 `.github/` 或 `.git/config` 含 `github.com`；`tools` = `runGh()` 真才 `gh` 否则 `web`。
  - `classify(root, assets) → Plan`，`Asset = { path, source }`（path 相对目标根，source 为 skill 内绝对模板路径）。`Plan = { write: Asset[], ready: Asset[], conflicts: { asset, reason: 'differs' }[] }`。比较前统一换行符并去末尾空行。
  - `renderReport({ detection, plan, options }) → string`，四节固定标题顺序：`## 已就绪`、`## 本次写入`、`## 冲突待决定`、`## 需要人补的项`。`options.tools === 'web'` 时人工项含"在网页确认 ruleset 与 auto-merge"，全文不出现"已通过"。

- [ ] **Step 1: 写失败的探测测试**

`init.nodetest.mjs` 用 `node:test` + `mkdtempSync` 建临时目录，覆盖：空目录 → `isNode:false`；只有 `package.json` → `js`+`npm`+`hasReact:false`；加 `tsconfig.json` → `ts`；依赖含 `react` → `hasReact:true` 且 profile 仍按 tsconfig 判；写 `pnpm-lock.yaml` → `pnpm`；`.git/HEAD` 写 `ref: refs/heads/main` → `main`；`runGh:()=>false` → `tools:'web'`。

- [ ] **Step 2: 运行确认失败**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: FAIL，`Cannot find module './lib/detect.mjs'`。

- [ ] **Step 3: 实现 detect**

按 Interfaces 规则，读取用 `readFileSync` + `existsSync`，不抛异常。

- [ ] **Step 4: 写失败的分类测试**

覆盖：目标不存在文件 → `write`；内容相同（含 CRLF 与尾部空行差异）→ `ready`；内容不同 → `conflicts` 且 `reason:'differs'`。

- [ ] **Step 5: 实现 classify**

- [ ] **Step 6: 写失败的报告测试**

断言四个二级标题齐全且顺序固定；`tools:'web'` 时人工项含 auto-merge 与 ruleset 两条；输出不匹配 `/已通过/`。

- [ ] **Step 7: 实现 renderReport**

- [ ] **Step 8: 跑通并汇报**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS。汇报子测试数量，不提交。

---

### Task 2: zi-guardrails CLI 与写入（audit / apply / force / patch）

**Files:**
- Create: `skills/zi-guardrails/scripts/init.mjs`
- Create: `skills/zi-guardrails/scripts/lib/args.mjs`
- Create: `skills/zi-guardrails/scripts/lib/assets.mjs`
- Test: `skills/zi-guardrails/scripts/init.nodetest.mjs`（追加）

**Interfaces:**
- Consumes: Task 1 的 `detect` / `classify` / `renderReport`。
- Produces:
  - `parseArgs(argv) → Options | { ok:false, error }`，`Options = { target, profile:'auto'|'ts'|'js', pm:'auto'|'npm'|'pnpm', branch:'auto'|'master'|'main', with:string[], tools:'auto'|'gh'|'web'|'none', mode:'audit'|'apply', force:boolean, patchPackageJson:boolean, out:string|null }`。未知参数返回 `{ ok:false, error }`。
  - `runCli(argv, io) → Promise<number>`，`io = { cwd, stdout, stderr, detect }`（测试注入 detect 避免依赖真实 gh）；返回退出码 0/1/2。
  - `listAssets(options, detection) → Asset[]`（本任务先支持 `with:['docs']`，config/checks/github/smoke/fuzz 在 Task 3/4/5 补齐；`--with react` 在 Task 3 加 react 段）。

- [ ] **Step 1: 写失败的参数测试**

覆盖：`--target` 缺值报错；`--tools bad` 报错；`--with docs,pr-gate` 解析两元素；默认 `mode:'audit'`。

- [ ] **Step 2: 实现 parseArgs 并跑通该组**

- [ ] **Step 3: 写失败的行为测试**

四用例：非 Node 目录 → 返回 2 且文件数不变；`--audit` → 返回 0 且不落盘；`--apply` → 目标出现 `AGENTS.md` 与 `guardrails-report.md`；再次 `--apply` → 报告内容为"已就绪"且已有文件 mtime 不变。

- [ ] **Step 4: 实现 runCli 的 audit 路径**

`--audit` 只 `stdout.write(renderReport(...))`；`out` 给定才写文件。

- [ ] **Step 5: 实现 runCli 的 apply 路径**

写 `write` 清单（`mkdirSync recursive` + `writeFileSync`）再写报告；`conflicts` 非空把明细写进报告并返回 1。

- [ ] **Step 6: 写失败的冲突与幂等测试**

冲突：目标预置内容不同的 `AGENTS.md` → 返回 1 且文件保持原样；`--force` → 被覆盖。

- [ ] **Step 7: 实现冲突处理与 --force**

- [ ] **Step 8: 写失败的 --patch-package-json 测试**

目标 `package.json` 含自定义 `scripts.dev` → 合并后 `dev` 保留、新增 `check`/`check:docs`/`pr:merge`（`tools!=='gh'` 不加 `pr:merge`），生成 `package.json.bak`。

- [ ] **Step 9: 实现 --patch-package-json**

- [ ] **Step 10: 跑通并汇报**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS；手工跑 `node skills/zi-guardrails/scripts/init.mjs --target <临时空目录> --audit` 确认 stdout 报告可读。不提交。

---

### Task 3: zi-guardrails 配置与流水线模板

**Files:**
- Create: `skills/zi-guardrails/assets/config/{eslint.config.ts,prettierrc.json,prettierignore,commitlint.config.js,husky/pre-commit,husky/commit-msg}`
- Create: `skills/zi-guardrails/assets/github/{ci.npm.yml,ci.pnpm.yml,pull_request_template.md}`
- Create: `skills/zi-guardrails/assets/docs/{AGENTS.md,spec-template.md,plan-template.md}`
- Create: `skills/zi-guardrails/assets/bootstrap/{package.json,tsconfig.json}`
- Modify: `skills/zi-guardrails/scripts/lib/assets.mjs`（listAssets 增上述条目 + `.husky/` 目标映射 + react 段）
- Test: `skills/zi-guardrails/scripts/init.nodetest.mjs`（追加占位符断言）

**Interfaces:**
- Consumes: Task 2 `listAssets` / `runCli` 写文件前替换占位符。
- Produces: 模板资产；`assets/docs/AGENTS.md` 含"何时读哪个技能"路由索引段 + 每次必读底线，映射到目标 `AGENTS.md`；`spec-template.md`/`plan-template.md` 映射到 `docs/superpowers/{specs,plans}/_template.md`，仅 `--with docs` 写入。`assets/bootstrap/*` 仅 `isNode:false` 时写，`tsconfig.json` 只对 `ts` 写、`js` 不写；bootstrap `package.json` 不写死依赖版本，只给 scripts 与空 devDependencies，安装清单由报告列出。
- 来源：eslint/prettier/commitlint/husky/ci/PR 模板取自 ZiLucidRedis 真实文件占位符化；eslint 骨架 = `js.configs.recommended` + `prefer-const`/`eqeqeq`/`no-var`/`curly` + 禁 `any`/禁 `as unknown as`/挂载 `source-comments/no-comments`；react-hooks 段单独成段，仅 `--with react` 且 `hasReact` 时写入。`.husky/pre-commit` = `npx lint-staged`；`.husky/commit-msg` = `npx --no -- commitlint --edit "$1"`。PR 模板四段 `## 背景`/`## 改动`/`## 验证`/`## 备注`，与 Task 4 `lib/pr-body.ts` 校验一致。

- [ ] **Step 1: 写全部模板文件**

按 Interfaces 落地。`prettierignore` 至少含 `node_modules`、`dist`。CI 模板相对 ZiLucidRedis `.github/workflows/ci.yml` 只允许差异：`{{BRANCH}}`/`{{NODE_VERSION}}` 替换、npm/pnpm 安装命令区别、smoke 段改注释"需要时加"。

- [ ] **Step 2: 临时项目验证 eslint 真会拦**

`mkdtempSync` 建目录写模板 + `src/bad.ts`（`const a: any = 1;`）+ `src/good.ts`（`export const a: number = 1;`），junction 指向本仓库 `node_modules`，跑 `npx eslint src`。
Expected: 只报 `bad.ts`，`good.ts` 无告警。

- [ ] **Step 3: 验证 prettier 与 commitlint**

`npx prettier --check .` 临时项目 exit 0；`npx --no -- commitlint` 对 `feat: x` → 0、`update stuff` → 非 0。

- [ ] **Step 4: 验证 react 规则包门控**

`--with react` 且 `hasReact:true` → eslint 含 react-hooks 段；Vue 探测（`hasReact:false`）即使 `--with react` 也不写 react 段，报告注明跳过。

- [ ] **Step 5: 跑通并汇报**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS，含"替换占位符后无残留 `{{`"断言。汇报 CI 模板与源文件逐条差异。不提交。

---

### Task 4: zi-guardrails 检查脚本移植

**Files:**
- Create: `skills/zi-guardrails/assets/checks/{no-source-comments-rule.ts,check-doc-budget.ts,check-pr-body.ts,check-css-comments.ts,pr-merge.ts}`
- Create: `skills/zi-guardrails/assets/checks/lib/{pr-body.ts,pr-merge.ts}`
- Test: `skills/zi-guardrails/assets/checks/tests/{noSourceComments,docBudget,prBody,prMerge,cssComments}.nodetest.ts`

**Interfaces:**
- Consumes: 无（资产独立）；Task 2 `listAssets` 在 `--with pr-gate`/`docs` 时引用这些 checks。
- Produces: 五脚本入口以 `process.cwd()` 为目标根，无绝对路径、无 `ZiLucidRedis`。
  - `check-pr-body.ts`：`PR_BODY` 未设 → 退出 2；校验失败 → 1；通过 → 0；错误文案保留"补全后重新触发检查"。
  - `check-doc-budget.ts`：导出 `DOC_BUDGETS = { 'AGENTS.md': 4550 }`；文件不存在报失败并提示"改名时同步更新 DOC_BUDGETS"。
  - `pr-merge.ts`：流程前加 `gh api repos/{owner}/{repo} --jq .allow_auto_merge`，false → 打印"仓库未开启 Allow auto-merge，请到 Settings → General 打开"退出 1；该检查命令本身失败只警告并继续（离线可用）；只接受 PR 号，内部 `gh pr merge --squash --auto` + 轮询。
  - 测试用 `node:test` + `node:assert/strict`，断言与 ZiLucidRedis 现有单测等价。

- [ ] **Step 1: 移植 lib/pr-body.ts 与测试并跑通**

Run: `node --test skills/zi-guardrails/assets/checks/tests/prBody.nodetest.ts`
Expected: 7 用例全过（完整、缺段、乱序、重复标题、验证仅注释、代码块内标题、CRLF）。

- [ ] **Step 2: 移植 check-doc-budget.ts 与测试**

- [ ] **Step 3: 移植 no-source-comments-rule.ts 与测试**

用 `new Linter()` + `verify` 验证普通注释被拦、`eslint-disable` 与 `/// <reference` 放过。

- [ ] **Step 4: 移植 check-css-comments.ts 与测试**

- [ ] **Step 5: 移植 pr-merge.ts 与测试，补 auto-merge 前置检查**

注入假 gh runner 覆盖：`allow_auto_merge=false` → 退出 1 文案含 Settings；检查命令失败 → 继续；已 MERGED → 0；目标分支非 master → 1。

- [ ] **Step 6: 验证 CLI 退出码**

临时目录跑 `node --experimental-strip-types assets/checks/check-pr-body.ts`（无 PR_BODY）→ 2；`PR_BODY="## 背景"` → 1；完整正文 → 0。

- [ ] **Step 7: 全量跑通并汇报**

Run: `node --test skills/zi-guardrails/assets/checks/tests/`
Expected: 全过。汇报每文件用例数。不提交。

---

### Task 5: zi-guardrails 测试阶梯骨架（--with smoke / fuzz）

**Files:**
- Create: `skills/zi-guardrails/assets/smoke/{smoke.spec.ts,playwright.config.ts}`
- Create: `skills/zi-guardrails/assets/fuzz/{run-fuzz.ts,fuzz-params.ts,fuzz-report.ts,fuzz.yml}`
- Modify: `skills/zi-guardrails/scripts/lib/assets.mjs`（`--with smoke|fuzz` 映射 + package.json scripts 建议）
- Test: `skills/zi-guardrails/scripts/init.nodetest.mjs`（追加）

**Interfaces:**
- Consumes: Task 2 listAssets/runCli。
- Produces: 骨架取自 ZiLucidRedis `e2e/smoke.spec.ts`、`playwright.config.ts`、`scripts/run-fuzz.ts`/`fuzz-params.ts`/`fuzz-report.ts`、`.github/workflows/fuzz.yml`，占位符化、去产品特定断言。smoke 映射到目标 `e2e/` + 根 `playwright.config.ts`；fuzz 映射到 `scripts/` + `.github/workflows/fuzz.yml`。fuzz.yml 保留 cron + `workflow_dispatch`（seed/multiplier 输入）+ Step Summary + artifact 上传。可选，不默认装；`--with smoke` 才加 `smoke` script 与 CI smoke 段，`--with fuzz` 才加 `fuzz` script。

- [ ] **Step 1: 写失败的选项测试**

`--with smoke,fuzz` → listAssets 含 e2e/playwright/fuzz 条目；不带 → 不含；`--with smoke`  alone → 只 smoke 不含 fuzz。

- [ ] **Step 2: 落地骨架资产并实现映射**

- [ ] **Step 3: 验证 fuzz.yml 结构**

断言含 `schedule.cron`、`workflow_dispatch.inputs.seed`/`multiplier`、`GITHUB_STEP_SUMMARY`、`upload-artifact`；占位符替换后无 `{{`。

- [ ] **Step 4: 跑通并汇报**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS。汇报骨架与源文件差异（去了哪些产品特定断言）。不提交。

---

### Task 6: zi-guardrails 仓库规则只读审计

**Files:**
- Create: `skills/zi-guardrails/scripts/lib/ruleset-audit.mjs`
- Modify: `skills/zi-guardrails/scripts/lib/report.mjs`（人工项/审计节接入）
- Test: `skills/zi-guardrails/scripts/ruleset-audit.nodetest.mjs`

**Interfaces:**
- Consumes: Task 1 detect（tools/hasGitHub），Task 2 runCli（`--with pr-gate` 触发）。
- Produces: `auditRuleset(repo, runGh) → AuditResult`，`runGh(args) → { status, stdout }` 注入。gh 档读 ruleset（必过检查名、`pull_request`、`allowed_merge_methods`、有无 `deletion`/`non_fast_forward`）、`allow_auto_merge`、`delete_branch_on_merge`；输出差异与缺失项，**不写设置**。web 档只输出人工核对清单（每条"在哪看、看到什么算对"），不声称"已通过"。gh 未登录/未装 → 标"未检测"，不算失败。

- [ ] **Step 1: 写失败的审计测试（注入假 runGh）**

覆盖：ruleset 含 check + squash + auto-merge + 删分支但缺 deletion/non_fast_forward → 报告指出这两条缺失；`allow_auto_merge=false` → 提示去 Settings；gh 不可用 → 标"未检测"不报错；web 档 → 输出核对清单且无"已通过"。

- [ ] **Step 2: 实现 auditRuleset**

- [ ] **Step 3: 接入 report 与 runCli（--with pr-gate）**

- [ ] **Step 4: 跑通并汇报**

Run: `node --test skills/zi-guardrails/scripts/ruleset-audit.nodetest.mjs`
Expected: PASS。汇报对 ZiLucidRedis 真实仓库 `--audit --tools gh` 的识别结果（应指出缺 deletion/non_fast_forward）。不提交、不改仓库设置。

---

### Task 7: zi-guardrails SKILL.md 与 references

**Files:**
- Create: `skills/zi-guardrails/SKILL.md`
- Create: `skills/zi-guardrails/references/{checks.md,workflow.md,library-rules.md}`
- Test: `skills/zi-guardrails/scripts/init.nodetest.mjs`（追加引用一致性用例）

**Interfaces:**
- Consumes: Task 1–6 全部资产与脚本。
- Produces: `SKILL.md` frontmatter `name: zi-guardrails`，`description` 以 `Use when` 开头，覆盖触发词：新项目初始化、给已有项目补 lint/CI/PR 门禁、复用工程规则。章节固定：前提（门禁在服务端）、三层模型、两种场景入口、工具档位表（gh/web/none）、生成物与检查对照表、判断层清单（9 条，每条带触发 + 完成标志）、验收、红牌清单。`references/workflow.md` 含 spec 5.7 PR 全流程 + 5.8 web 档五步。正文中性动词，无工具专名。

- [ ] **Step 1: 写失败的一致性测试**

断言：SKILL.md 存在且 description 以 `Use when` 开头；正文所有 `assets/`、`references/`、`scripts/` 开头路径在 skill 目录下 `existsSync` 命中。

- [ ] **Step 2: 写 SKILL.md**

- [ ] **Step 3: 写三份 references**

`checks.md` 每条检查一张小表（回答什么/依赖/失败处理/何时不该装）；`library-rules.md` 以 shadcn/ui 为例三条规则 + Vue 等价说法（不绑具体库）。

- [ ] **Step 4: 跑一致性测试**

Run: `node --test skills/zi-guardrails/scripts/init.nodetest.mjs`
Expected: PASS。

- [ ] **Step 5: 人工核对判断层 9 条**

逐条检查同时有触发条件与完成标志，缺则补，补的内容写进汇报。不提交。

---

### Task 8: zi-setup 探测与 per-harness 绑定

**Files:**
- Create: `skills/zi-setup/scripts/lib/detect-harness.mjs`
- Create: `skills/zi-setup/scripts/lib/binding.mjs`
- Test: `skills/zi-setup/scripts/setup.nodetest.mjs`

**Interfaces:**
- Consumes: 无（独立技能）。
- Produces:
  - `detectHarness(env = {}) → HarnessInfo`，`env` 注入可用工具名列表 / 配置目录存在性 / 环境标记。`HarnessInfo = { name: 'doubao'|'qoder'|'trae'|'claude-code'|'cursor'|'unknown', subagentTool: string|null, canSelectModel: boolean, headlessClis: string[], scheduler: 'native'|'gh-actions'|'local-script' }`。识别信号：可用工具名 + 配置目录（`.cursor/` vs `.claude/` 等）+ 环境标记；无法判定 → `unknown`，不抛异常。
  - `writeBinding(root, info, now) → path`，写 `.agents/bindings/<name>.md`，字段：harness 名、detected-at（ISO）、subagentTool、canSelectModel、headlessClis、scheduler、已安装技能路径。**只写当前 harness 那份**，其余绑定文件不动；已存在则刷新该份。
  - `readBinding(root, name) → Binding|null`，过期或字段缺失返回 null 供调用方提示重探。

- [ ] **Step 1: 写失败的探测测试**

注入不同 env：含 doubao 工具标记 → `doubao`；只有 `.cursor/` → `cursor`；只有 `.claude/` → `claude-code`；空 env → `unknown` 不抛。

- [ ] **Step 2: 实现 detectHarness**

- [ ] **Step 3: 写失败的绑定测试**

临时项目先写 `bindings/cursor.md`，再 `writeBinding(root, doubaoInfo)` → 只新增 `doubao.md`，`cursor.md` 内容与 mtime 不变；`readBinding` 读回字段一致；detected-at 为 ISO。

- [ ] **Step 4: 实现 writeBinding / readBinding**

- [ ] **Step 5: 跑通并汇报**

Run: `node --test skills/zi-setup/scripts/setup.nodetest.mjs`
Expected: PASS。汇报用例数。不提交。

---

### Task 9: zi-setup 安装与 CLI + SKILL.md

**Files:**
- Create: `skills/zi-setup/scripts/lib/install.mjs`
- Create: `skills/zi-setup/scripts/setup.mjs`
- Create: `skills/zi-setup/SKILL.md`
- Test: `skills/zi-setup/scripts/setup.nodetest.mjs`（追加）

**Interfaces:**
- Consumes: Task 8 detectHarness / writeBinding。
- Produces:
  - `installSkills(repoRoot, targetRoot, skills, opts) → InstallResult`，对每个选定技能 junction 到目标 `.agents/skills/<name>`；只认自家路径的 harness 多挂一个 junction（`.claude/skills/`、`.cursor/skills/`）。Windows 用 junction，POSIX 用 symlink；失败回退复制并在结果标 `copied:true` + 漂移风险提示。`InstallResult = { linked: [], copied: [], failed: [] }`。
  - `runSetup(argv, io) → Promise<number>`：探测 harness → 写绑定 → junction 选定技能 → stdout 报告（含下一步"运行 zi-guardrails init 装项目机械层与 AGENTS.md 索引"）。`--audit` 只探测报告不安装；默认安装。退出 0 成功 / 1 有 failed / 2 探测失败。
  - `SKILL.md` frontmatter `name: zi-setup`，description 以 `Use when` 开头；正文中性动词；说明绑定按 harness 分文件、可重跑刷新、junction 失败回退复制。

- [ ] **Step 1: 写失败的安装测试**

临时目标 + 假技能目录：install → `.agents/skills/<name>` 存在且内容同源；模拟 junction 失败（注入 throw）→ 回退复制，`copied` 含该项且报告有漂移提示；`--audit` → 零写入。

- [ ] **Step 2: 实现 installSkills**

- [ ] **Step 3: 写失败的 CLI 测试**

`runSetup` 注入 io：成功 → 0 且绑定文件生成；有 failed → 1；非技能仓库 → 2。

- [ ] **Step 4: 实现 runSetup**

- [ ] **Step 5: 写 SKILL.md 并跑引用一致性**

- [ ] **Step 6: 跑通并汇报**

Run: `node --test skills/zi-setup/scripts/setup.nodetest.mjs`
Expected: PASS。手工跑 `node skills/zi-setup/scripts/setup.mjs --target <临时项目> --audit` 确认报告可读。不提交。

---

### Task 10: 狗食与跨 harness 验收

**Files:**
- Modify: `skills/zi-guardrails/scripts/init.mjs`（仅端到端暴露问题时改）
- Create: `docs/superpowers/plans/2026-12-02-zistack-phase-a.md` 状态更新（实现完成后标"已实现"）

- [ ] **Step 1: zistack 自身狗食（js profile）**

先确保 zistack 根有最小 `package.json`（`name: zistack`、`private: true`、`type: module`、`scripts.test: "node --test skills/zi-guardrails/scripts/ skills/zi-setup/scripts/"`）与 `.gitignore`（`node_modules`、`*.bak`），缺则建——否则 detect 判 `isNode:false` 退出 2，狗食不成立。
Run: `node skills/zi-guardrails/scripts/init.mjs --target . --with docs,pr-gate --tools web --audit`
Expected: 报告四节齐全、无 `{{` 残留；`git status --porcelain` 为空。随后 `--apply` 到临时副本验证全绿或报告列剩余人工项。

- [ ] **Step 2: 空项目场景**

临时目录 + junction `node_modules` → `init.mjs --target <tmp> --apply --with docs,pr-gate --tools web` → 按报告跑 `npm run check`。
Expected: 全绿，或报告明确列剩余人工项，无静默失败。

- [ ] **Step 3: Vue 项目只读体检**

Run: `node skills/zi-guardrails/scripts/init.mjs --target $WORKSPACE_IDEA/vue-element-admin --audit`
Expected: 报告无 React / `.tsx` 条目；目录零新增。

- [ ] **Step 4: 降级路径**

同临时目录 `--tools none` 重跑：不生成 `.github/`，报告写明"未支持，只给指引"。

- [ ] **Step 5: 跨 harness 绑定与路由**

在两个不同 harness 环境分别跑 setup（或注入不同 env 模拟）：只写各自绑定；AGENTS.md 索引能路由到同一份 zi-guardrails/zi-setup，正文零改动。

- [ ] **Step 6: 全量验证并汇报**

Run: `node --test skills/zi-guardrails/scripts/ skills/zi-setup/scripts/` 与 `node --test skills/zi-guardrails/assets/checks/tests/`
Expected: 全过。汇报：改了什么、跑过什么、各场景结果、仍未自动化的两项（ruleset 补 deletion/non_fast_forward、关 merge commit/rebase）及对应 `gh api` 命令由人执行。把本计划文件头状态改"已实现"。不提交。

---

## 手动收尾（不在任务内，需人执行）

- 在 ZiStack 新仓库上完成首次接入（本仓库自身即狗食对象）：
  1. 新建 GitHub 仓库，把 `master` 推上去。
  2. Settings → General：打开 Allow auto-merge 与 Automatically delete head branches。
  3. Rules → Rulesets 保护 `master`：启用 `pull_request`、必过检查填 CI 的 job 名 `check`、`allowed_merge_methods` 只留 squash，并补 `deletion` 与 `non_fast_forward` 两条规则。
  4. 关闭仓库级 merge commit 与 rebase。
- ZiLucidRedis 只是模板来源与审计验证对象，不再对其做任何设置变更。
- 文件夹改名等：全部任务完成后由用户处理。
- B 期（zi-mode 路由 + playbook 子集 + 原则叶子 + worker.md + panel 三档 + reflect/correct）另起一份计划。