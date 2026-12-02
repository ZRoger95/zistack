## Opening a PR

每个其他 playbook 的结尾都走这里。

从 trunk 切 git worktree，无关工作不要混进来。整理成小的可落地提交。提交前跑项目 lint 与格式检查（`npm run check` 或等价命令）。

标题：`type(scope): subject`，有承载改动的真实符号时写出符号名。正文：一分钟简报，最多 40 行，四个二级标题按此顺序全部保留，没有内容的小节写「无」：`## 背景`、`## 改动`、`## 验证`、`## 备注`。验证写实际运行的命令和结果。

后续改动按 base 分支叠栈。PR 开成可评审状态，不开 draft：`gh pr create`（不加 `--draft`），或用网页。项目装了工程护栏时，PR 门禁与合并全流程以其项目内的 references/workflow.md 为准；没装时本文件的最小规则自足。

开 PR 不自动启动 babysit。
