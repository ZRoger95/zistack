# zistack

一个玩具，参考 pstack 和 dsh 实现。一份技能正文，Doubao / Qoder / Trae / Claude Code / Cursor 共用，靠绑定适配各家；不走插件市场，clone 即用。
新项目的 lint、格式、提交钩子、PR 门禁、CI 按清单装好。

脚本零依赖、只做加法：先审计后写入，已有文件不覆盖，不代你提交或推送，不代改仓库设置。

## 安装

前置：Node ≥ 22.18、Git。

```bash
git clone https://github.com/ZRoger95/zistack.git
cd zistack
```

不需要 `npm install`，clone 即用。两件事先知道：

- 技能是**链接**进你的项目的，这个 clone 目录是长期依赖，不能删、不能挪。Windows 上建链接需要开发者模式或管理员权限，失败自动回退为复制，报告会标注漂移风险。
- 更新技能：在本目录 `git pull` 即生效；回退为复制的项目重跑下面第 1 步刷新。

## 快速开始

三步，前两步都是先审计（零写入）再写入。已有项目走同一流程，报告里「冲突待决定」的项默认保留——那通常是项目既定写法，别急着 `--force`。

空目录默认不执行：脚本不替你选技术栈。先建项目（`npm create vite`、`uv init`、`cargo new`），或显式 `--scaffold node-ts|node-js` 要一份最小骨架。其他栈（python / rust / go / java 等）当前零写入退出，报告会说清按哪个标记文件判出来的。

**1. 装技能（harness 侧）**

```bash
node skills/zi-setup/scripts/setup.mjs --target <项目目录> --audit
node skills/zi-setup/scripts/setup.mjs --target <项目目录>
```

写一份 `.agents/bindings/<harness>.md` 绑定，把技能链接到项目的 `.agents/skills/`。

**2. 装工程护栏（项目侧）**

```bash
node skills/zi-guardrails/scripts/init.mjs --target <项目目录> --with docs,pr-gate --tools gh
node skills/zi-guardrails/scripts/init.mjs --target <项目目录> --with docs,pr-gate --tools gh --apply
```

第一条默认就是审计模式；`--apply` 只补缺失文件，同名不同内容的记为冲突、不覆盖。

**3. 按报告收尾**

apply 后报告落在目标项目的 `guardrails-report.md`，最后一节逐条执行：

1. 安装依赖（报告直接给出 `npm add -D ...`）。
2. `npm run prepare` 初始化提交钩子。
3. 补 `check` 聚合脚本，或加 `--patch-package-json` 重跑合并（自动备份 `package.json.bak`）。
4. `npm run check` 全绿，或按报告剩余项处理。

## 仓库设置（人工）

ruleset、必过检查、squash 合并这些存在 GitHub 服务端，脚本只审计并列清单。按 [workflow.md](skills/zi-guardrails/references/workflow.md) 逐条确认。

<details>
<summary>进阶选项</summary>

setup.mjs：

| 选项 | 作用 |
|---|---|
| `--harness <名称>` | 认不出当前工具时显式指定，也可用环境变量 `ZISTACK_HARNESS` |
| `--skills a,b` | 只装指定技能，默认全装 |

init.mjs（报告分四段：已就绪 / 本次写入 / 冲突待决定 / 需要人补的项）：

| 选项 | 作用 |
|---|---|
| `--with` | 可选 `docs` `pr-gate` `smoke` `fuzz` `react`，默认全不装 |
| `--tools` | `gh` / `web` / `none`，默认 `auto`；请求 `gh` 但无登录态时自动降级 `web` |
| `--scaffold` | `node-ts` / `node-js`，只在空目录上生效，显式写最小骨架 |
| `--force` | 覆盖同名冲突文件，默认保留 |
| `--patch-package-json` | 合并缺失的 scripts，备份 `package.json.bak`；不加则完全不碰 `package.json` |
| `--profile` / `--pm` / `--branch` | 覆盖自动探测：ts / js、npm / pnpm、master / main |
| `--out <路径>` | 报告写到指定文件，默认审计打印到终端、apply 落在目标项目 |

init 只处理 Node / TypeScript 项目：空目录默认拒绝，其他栈（python / rust / go / java / .NET / php / ruby）零写入退出并报出命中的标记文件。

</details>

<details>
<summary>装完会多出什么</summary>

- 配置：`eslint.config.ts`、`.prettierrc.json`、`.prettierignore`、`commitlint.config.js`、`.husky/*`
- 检查脚本：`scripts/checks/` 下的源码注释、CSS 注释、文档体量、PR 正文、合并脚本
- GitHub：`.github/workflows/ci.yml`、`.github/pull_request_template.md`（fuzz / smoke 需显式 `--with`）
- 文档：`AGENTS.md` 与 `docs/superpowers/specs|plans` 模板（`--with docs`）

每条检查互相独立，删掉任意一条时同步删对应 script，`npm run check` 仍能跑。

</details>

<details>
<summary>设计：三层分工</summary>

- **判断层**：什么时候做哪一步。写在 `skills/*/SKILL.md`，每条有触发条件和完成标志。
- **机械层**：配置文件和检查脚本从哪来。`zi-guardrails` 的 init.mjs 探测、计划、写入、报告，只做加法。
- **移植层**：换工具差在哪。差异只落在 `.agents/bindings/<harness>.md`，技能正文不含工具专名。

取舍与现状见 [设计 spec](docs/superpowers/specs/2026-12-02-zistack-design.md)。

</details>

---

维护本仓库（目录结构、自身门禁、跑测试）见 [CONTRIBUTING.md](CONTRIBUTING.md)。