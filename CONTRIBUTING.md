# 维护本仓库

面向维护者：目录结构、自身门禁与本地验证。给自己的项目装技能看 [README.md](README.md)。

## 目录

```
skills/
  zi-setup/         探测环境、写绑定、安装技能
  zi-guardrails/    工程护栏：模板 + init.mjs + 规则审计
  zi-mode/          工作流路由与 playbooks
  zi-panel/         评审团与候选烘焙
  zi-reflect/       复盘：把会话教训路由成技能编辑
  zi-correct/       纠正：把反复犯的错误改成结构上犯不出来
  principle-*/      单原则叶子
docs/superpowers/   本仓库自己的设计、计划与评审记录（索引见 docs/README.md）
.github/            自身 CI 与 PR 模板
```

## 本地验证

```bash
npm install          # 仅本仓库开发需要；给用户装技能不需要
npm test             # 各入口脚本的 node:test
npm run test:checks  # 检查脚本资产的测试
npm run check:refs   # 引用与禁词检查
```

## 自身门禁

- CI：`.github/workflows/ci.yml`，单 job `check`，`pull_request` 与 `push: master` 触发，跑 PR 正文检查、`npm test`、`npm run test:checks`、`npm run check:refs`。
- ruleset `protect-master`：必须经 PR、只允许 squash、必过检查 `check`、禁止删除与强推，bypass 为空。
- 本地 lint / 格式 / 提交钩子尚未装进本仓库；机械层的完整验收在新项目里做，理由与取舍见 [spec 6.7](docs/superpowers/specs/2026-12-02-zistack-design.md)。