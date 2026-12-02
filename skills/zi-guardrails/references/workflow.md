# 工作流：仓库规则与 PR

## 仓库必须打开的设置

这些设置存在服务端，文件里改不了；初始化时逐条确认。

1. Ruleset 作用于默认分支，启用 `pull_request` 规则：禁止直接 push，只允许经 PR 合并；单人仓库批准数设 0，拦截靠必过检查。
2. 必过检查填 CI 的 job 名 `check`，来源 GitHub Actions。`strict_required_status_checks_policy` 可选：开启要求分支基于最新默认分支，代价是每次前进都要 rebase 重跑。
3. `allowed_merge_methods` 设为 `squash`，并在仓库级关掉 merge commit 与 rebase。
4. 补 `deletion` 与 `non_fast_forward` 规则：禁止删除默认分支、禁止强推。
5. Settings → General：`Allow auto-merge` 打开，`Automatically delete head branches` 打开。

## PR 全流程

1. 从默认分支切分支（`feat/xxx`、`fix/xxx`），本地先跑 `npm run check`。
2. push 后创建 PR，正文用模板四段（`--body-file`，不用自动填充）。
3. CI 触发：PR 正文检查 → 安装依赖 → `npm run check` → 构建 → 可选 smoke。`edited` 事件让改正文后重跑。
4. 合并入口：校验版本与登录态 → 确认目标是默认分支 → 开启自动合并 → 轮询到已合并（超时 15 分钟则保持自动合并并提示）。
5. 检查通过后自动合并，头分支按仓库设置自动删除。
6. 本地切回默认分支并快进拉取。
7. 检查失败：修 → push → 重跑；自动合并保持开启，转绿后自动继续。

## 网页档五步

没有命令行登录态时，脚本退化为网页操作，门禁仍然有效。

1. push 分支后打开仓库，点「Compare & pull request」，base 选默认分支，正文按模板四段填。
2. 等 Checks 变绿；红的话点进去看是正文检查还是测试失败，本地改完 push 会自动重跑。
3. 绿了二选一：点「Enable auto-merge」（选 Squash）让它自己合，或直接点「Squash and merge」。
4. 确认合并；头分支未自动删除时点分支页的 Delete branch。
5. 本地切回默认分支，`git pull --ff-only`。

## 规则审计怎么读

- `gh` 档：逐条读 ruleset 的规则类型、允许的合并方式、必过检查名，以及仓库的 auto-merge 与删分支开关；只输出差异，不写设置。
- `web` 档：只输出人工核对清单，每条写「在哪里看、看到什么算对」，不声称已通过。
- 命令行未登录、无网络或仓库不在 GitHub：标记「未检测」，不算失败，也不阻塞其余文件生成。

## spec → plan → 实现

1. 在 `docs/superpowers/specs/` 写设计：现状、目标、非目标、已选方案与被放弃的方案。
2. 在 `docs/superpowers/plans/` 写任务计划：每个任务的文件、接口、步骤与验证命令。
3. 实现时按任务推进，每步跑验证；完成后把 spec 状态改为「已实现」，计划文件头标「已实现」。
4. 修 bug 不新建设计文档，直接修并补能复现的测试。
