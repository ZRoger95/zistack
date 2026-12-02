# zistack

跨 harness 的个人技能栈：一份技能正文，Doubao / Qoder / Trae / Claude Code / Cursor 共用；新项目的 lint、格式、提交钩子、PR 门禁、CI 按清单装好。

设计取舍与现状见 [docs/superpowers/specs/2026-12-02-zistack-design.md](docs/superpowers/specs/2026-12-02-zistack-design.md)。

## 三层分工

- **判断层**：什么时候做哪一步。写在 `skills/*/SKILL.md` 里，每条都有触发条件和完成标志。
- **机械层**：配置文件和检查脚本从哪来。`skills/zi-guardrails/scripts/init.mjs` 探测、计划、写入、报告，只做加法。
- **移植层**：换工具差在哪。差异只落在 `.agents/bindings/<harness>.md`，技能正文不含工具专名。

## 新项目：四步

前置：Node ≥ 22.18、Git。Windows 上创建 junction 需要开发者模式或管理员权限；失败会自动回退为复制，报告里会标明漂移风险。

**第一步 装技能（harness 侧）**

在本仓库执行，`--target` 指向你的项目：

```bash
node skills/zi-setup/scripts/setup.mjs --target <项目目录> --audit
node skills/zi-setup/scripts/setup.mjs --target <项目目录>
```

`--audit` 只探测、零写入。第二条才写绑定并链接技能，产出 `.agents/bindings/<harness>.md` 与 `.agents/skills/` 下的链接。认不出当前工具时加 `--harness` 显式指定，或用 `--skills a,b` 只装部分技能。

**第二步 装机械层（项目侧）**

```bash
node skills/zi-guardrails/scripts/init.mjs --target <项目目录> --with docs,pr-gate --tools gh --audit
node skills/zi-guardrails/scripts/init.mjs --target <项目目录> --with docs,pr-gate --tools gh --apply
```

`--audit` 是默认模式，零写入，报告分四段：已就绪 / 本次写入 / 冲突待决定 / 需要人补的项。`--apply` 只补缺失文件；已有同名但内容不同的文件记为冲突、不覆盖，确实要覆盖再加 `--force`。`--tools` 可选 `gh`（有命令行登录态，多生成合并脚本与规则审计）、`web`（网页流程）、`none`（不用 GitHub）。

**第三步 按报告收尾**

报告最后一节逐条执行，通常就三件事：

1. 安装依赖（报告里直接给出 `npm add -D ...`）。
2. `npm run prepare` 初始化提交钩子。
3. 补 `check` 聚合脚本。已有项目不会自动改 `package.json`，加 `--patch-package-json` 才会合并 scripts（并备份 `package.json.bak`）。
4. 跑 `npm run check`，全绿或按报告列出的剩余项处理。

**第四步 仓库设置（脚本不代劳，也不该代劳）**

按 [skills/zi-guardrails/references/workflow.md](skills/zi-guardrails/references/workflow.md) 逐条确认：

1. ruleset 作用于默认分支，启用 `pull_request`，单人仓库批准数设 0。
2. 必过检查填 CI 的 job 名 `check`。
3. 合并方式只留 squash。
4. 补 `deletion` 与 `non_fast_forward`。
5. 打开 auto-merge 与自动删除头分支。

这些设置存在服务端，文件里改不了；任何档位都不写仓库设置，只审计并给出清单。

## 已有项目：默认只体检

流程同上，但第一步一定是 `--audit`：零写入、`git status` 干净。重点看「冲突待决定」——那是已有文件与模板不一致的地方，通常意味着本项目有既定写法，默认保留，别急着 `--force`。

## 装完会多出什么

- 配置：`eslint.config.ts`、`.prettierrc.json`、`.prettierignore`、`commitlint.config.js`、`.husky/*`
- 检查脚本：`scripts/checks/` 下的源码注释、CSS 注释、文档体量、PR 正文、合并脚本
- GitHub：`.github/workflows/ci.yml`、`.github/pull_request_template.md`（fuzz / smoke 需显式 `--with`）
- 文档：`AGENTS.md` 与 `docs/superpowers/specs|plans` 模板（`--with docs`）

每条检查互相独立，删掉任意一条时同步删对应 script，`npm run check` 仍能跑。

## 目录

```
skills/
  zi-setup/         探测环境、写绑定、安装技能
  zi-guardrails/    工程护栏：模板 + init.mjs + 规则审计
  zi-mode/          工作流路由与 playbooks
  zi-panel/         评审团与候选烘焙
  principle-*/      单原则叶子
docs/superpowers/   本仓库自己的设计、计划与评审记录
.github/            自身 CI 与 PR 模板
```

## 本仓库自己的门禁

- CI：`.github/workflows/ci.yml`，单 job `check`，`pull_request` 与 `push: master` 触发，跑 PR 正文检查、`npm test`、`npm run test:checks`、`npm run check:refs`。
- ruleset `protect-master`：必须经 PR、只允许 squash、必过检查 `check`、禁止删除与强推，bypass 为空。
- 本地 lint / 格式 / 提交钩子尚未装进本仓库；机械层的完整验收在新项目里做，理由与取舍见 spec 6.7。

## 边界

不代你提交或推送；不自动改仓库设置，只审计并列出人工步骤。
