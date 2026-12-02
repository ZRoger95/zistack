## Shipping

**你拥有落地。逐个独立验证，只从底部连续已验证段落地，落地期间不碰栈。**

1. **先定验证者，再逐个独立验证。** 每个 PR 一个验证者，且不是作者：fresh 子代理、zi-panel 的 review，或人，按绑定档位选。验证者在匹配的表面按用户的方式跑（启动应用、跑命令行、跑真实流程），父分支对 head，给出 PASS / PASS+NOTES / FAIL 三值结论，贴到该 PR。CI 绿和机器人批准不算 verdict，因为两者都没有按用户的方式跑改动。
2. **只落从底部起的连续已验证段。** 从最低的未合并 PR 往上走，遇到第一个没有 PASS 或 PASS+NOTES 的就停。它下面是这段 run，顶部是天花板。已验证但下方未验证的 PR 要等，因为离开下面的代码它落不了。分支既不需要也不持有下方代码的 PR 可以单独移到 trunk 落地，但必须先拿新 verdict，旧 verdict 是在那段代码之上跑的，而 trunk 上没有它。
3. **确认 verdict 还描述当前代码。** verdict 覆盖的是补丁；链式 rebase 会把上方每个 PR 移到新 SHA 而检查全绿。信任旧 verdict 前，用 `git patch-id` 比对 verdict SHA 与当前 head。补丁只差测试、文档或 lint 配置时，只要它跑的东西在两个 SHA 上构建结果相同（噪声除外），该路结果可沿用。噪声指 verdict SHA 两次构建之间也会出现的差异，或内嵌的提交 SHA。报告每类噪声及其文件，让读者能复核判断。改动本身仍要跑新检查和评审，因为旧 verdict 没见过它。没有构建输出的路（如 dev server）无法这样比对，重跑；其他有漂移的也重新验证。
4. **自底向上逐个合并。** 总是合并 run 中最低的未合并 PR，用仓库 CLI（`gh pr merge <pr> --squash`）或网页。合并后读回结果（`gh pr view <pr> --json state,mergedAt,baseRefName`），因为合并命令可能在合并队列只入队时就报成功，请求的 auto-merge 也不是合并。落地成功的 PR 读到 state 为 merged、base 为 trunk，而不是父分支。只对 verdict 覆盖当前 head 的 PR arm auto-merge，因为它会落当时就绪的任何 head。某个 PR 落地后，把 base 指向已合分支的那个 PR retarget 到 trunk（`gh pr edit <pr> --base <trunk>`），把补丁移到合并结果上，用 `--force-with-lease` 推送。verdict 覆盖补丁而不是提交，第 3 步的 patch-id 规则决定 verdict 是否存活。等检查和 verdict 都过再合并它。
5. **落地期间不动别的东西。** 第 4 步移动下一个 PR，是唯一允许的分支或 base 改动，因为合并落的是那一刻分支和 base 的内容，与 verdict 无关。base 随父分支合并而移到 trunk 是预期，不是要修的损坏。合并卡住时先查原因，再动任何东西。
6. **到天花板就停。** 延长这段 run 需要新 verdict，等于从第 1 步重新走一遍。

**回复：** 已验证段和天花板、每个 PR 的 verdict 及产出者、什么落地了以及怎么确认、下一个缺口需要什么。
