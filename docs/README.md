# 文档索引

本仓库自己的设计、计划与评审记录。全部是过程文档，不是对外使用手册；使用看 [README](../README.md)，维护看 [CONTRIBUTING](../CONTRIBUTING.md)。

## 文件

| 文档 | 类型 | 状态 | 一句话 |
|---|---|---|---|
| [specs/2026-12-02-zistack-design.md](superpowers/specs/2026-12-02-zistack-design.md) | 设计 spec | 已实现（A + B 期，C 期见 6.7） | 跨 harness 技能栈的目标、约束、方案取舍与验收 |
| [plans/2026-12-02-zistack-phase-a.md](superpowers/plans/2026-12-02-zistack-phase-a.md) | 实施计划 | 已实现（A 期） | zi-guardrails + zi-setup 的落地步骤与自测 |
| [plans/2026-12-02-zistack-phase-b.md](superpowers/plans/2026-12-02-zistack-phase-b.md) | 实施计划 | 已实现（B 期） | zi-mode、playbook、原则叶子、zi-panel 的落地步骤 |
| [reviews/2026-12-02-phase-a-rework.md](superpowers/reviews/2026-12-02-phase-a-rework.md) | 审核返修单 | 已关闭（R1–R3 已修） | A 期验收后 zi-setup 能力表与绑定来源的返修清单 |
| [reviews/2026-12-02-phase-b-smoke.md](superpowers/reviews/2026-12-02-phase-b-smoke.md) | 冒烟报告 | 已执行，含遗留观察 | B 期机械层、路由、降级与评审团三档的实测记录 |

## 约定

- 计划里的 `- [ ]` 是执行时的原样记录，不回填勾选；完成状态只看文件头的状态行。
- 评审与冒烟报告是时间点快照。后续事实变化用「复核/订正」标注追加在原文旁，不重写当时的判断。
- 状态一旦与本行不符，先改这里，再改各文档的文件头。
