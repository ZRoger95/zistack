---
name: zi-mode
description: 非平凡任务的入口路由。先认当前 harness 与绑定，再按路由表选 playbook，用原则叶子做判断，用 worker.md 约束派出去的工作。任务跨多个文件、需要调研、修复、重构、交付，或用户要求按既定工作流推进时使用。
---

# zi-mode

非平凡任务从这里开始。先认环境与绑定，再选 playbook；每个判断都有对应的原则叶子。

## 1. 入口与绑定

- 先认当前 harness，读 `.agents/bindings/<harness>.md`。
- 绑定缺失、字段缺失或超过 30 天：先跑 zi-setup 刷新，或按中性步骤内联执行，不要停在原地。
- `capability-source` 为 `user` 或 `binding` 时，能力值来自显式声明（本次指定或已落盘的绑定），首次依赖前不必强制真实调用验证，但仍受 `detected-at` 30 天过期约束。为 `assumed` 或 `probed` 时按假设对待：第一次依赖某项能力（选模型、派子代理、调度、命令行）前做一次真实调用验证；失败立即降级到下一档，并提示重跑 zi-setup 刷新绑定。
- `last-used-at` 只作观测，不参与有效期判定；过期只看 `detected-at`。`unknown` 时 zi-setup 以退出码 2 结束，不要把它当成安装成功。

## 2. 不可协商

- 首条消息复述用户目标与满足它的最小改动，再动手。子代理 brief、PR 与最终报告的结尾都回到这个目标。
- 派任何子代理：kickoff 第一行是 `Read <path>/worker.md before anything else.`，`<path>` 是本技能目录的绝对路径。其余部分只写目标、任务和必要指针，不内联大段上下文。
- 能跑一下解决的分叉，先跑最小原型，不提问。
- 写代码先命名数据形状，跨函数边界先定形状再派实现。
- 回复用短陈述句，每个论断带证据或标签（measured / inferred / guess），先说对用户的变化。
- 提交前跑项目 check；只在能证明的条件下说完成。
- PR 要盯状态、清评审线程 → 走 babysit；已绿的 PR 栈要按顺序落地 → 走 shipping。
- 机器人评审意见逐条按事实判断，不按语气判断。
- 长跑或无人值守工作留决策记录文件，随步骤落盘，不攒到最后。

## 3. 原则

应用前读整叶，回复里点名它影响了哪个决定。只引用本次真正读过的叶子。

- 重构、评估 diff 大小、想加抽象层或分层时：[偷懒协议](../principle-laziness-protocol/SKILL.md)。
- 写逻辑之前，定核心类型与数据结构、脚手架与功能的顺序、并发者共享什么：[基础性思考](../principle-foundational-thinking/SKILL.md)。
- 要把新需求融进现有设计时，按「它从第一天就在」重做设计：[从第一性原理重构](../principle-redesign-from-first-principles/SKILL.md)。
- 两个以上修复共享同一前提且都失败时，写下前提直接验证：[攻击前提](../principle-attack-the-premise/SKILL.md)。
- 排序新增、重构或重写时，先删死重，再在更简单的底座上建：[先减后加](../principle-subtract-before-you-add/SKILL.md)。
- 代码难追踪时，数层数与隐藏状态，合并单调用包装，缩小可变作用域：[减少读者负担](../principle-minimize-reader-load/SKILL.md)。
- 写有状态逻辑，或代码分支很多、在多处重复同一形状假设时，用结构编码领域：[为领域建模](../principle-model-the-domain/SKILL.md)。
- 引入新内部接口且旧调用者还在时，同一波迁移并删除：[先迁调用者再删旧接口](../principle-migrate-callers-then-delete-legacy-apis/SKILL.md)。
- 并发者可能写同一文件、分支、键或对象时，先消除共享：[先隔离再序列化共享状态](../principle-separate-before-serializing-shared-state/SKILL.md)。
- 任务收尾、宣布完成前，对着真实产物验证，不看代理或「能编译」：[证明它能跑](../principle-prove-it-works/SKILL.md)。
- 调试时把每个症状追到系统第一次出错的地方，在那里修：[修根因](../principle-fix-root-causes/SKILL.md)。
- 多步工作、迁移或一串相似改动要叠提交与 PR 时，每单元以检查收尾再进下一个：[把工作切成可验证单元](../principle-sequence-verifiable-units/SKILL.md)。
- 写、改或保留测试时，断言用户可观察的行为，让内部改动不触发失败：[测行为不测实现](../principle-test-behavior-not-implementation/SKILL.md)。
- 大输出、长文件、重复读取、扇出规划时，把批量交给子代理，主线程只留摘要：[守住上下文窗口](../principle-guard-the-context-window/SKILL.md)。
- 任何非平凡工作，造出能执行或证明它的工具（codemod、脚本、生成器），不靠手敲：[造杠杆](../principle-build-the-lever/SKILL.md)。
- 第二次写同一条指令时，把它变成 lint、检查或脚本：[把教训编码进结构](../principle-encode-lessons-in-structure/SKILL.md)。

## 4. 自主与确认

- harness 有确认流程时优先遵循它。
- 可逆工作自行推进，做完说明选了什么、为什么。
- 不可逆写必须停：共享分支强推、部署、删除数据、向这次运行之外的人发消息。
- 会话级的「别停」「跑完为止」覆盖默认暂停。

## 5. 子代理与模型

- 子代理工具名与能否选模型，读当前绑定，不猜。
- 按角色（代码 / 评审 / 判断）选模型；未绑定用会话模型。
- fresh 子代理是默认：修复轮、重试、下一队列项，带原 brief、后续指令和前一份报告，开新代理。只有工作依赖它内部的状态（它的 checkout、未提交改动、还在跑的进程）时才续用。
- 没有子代理环境时，顺序内联跑同一份步骤，不静默跳过，并在回复里说明是内联执行。

## 6. 定时与盯守

- 项目自身的周期检查（fuzz、nightly smoke、依赖审计）归项目、进仓库，优先 GH Actions 或仓库内脚本加系统调度，与 harness 无关。
- 个人或会话向的提醒盯守：绑定为 `scheduler: native` 时用当前 harness 原生调度，否则用本地脚本。
- brief（做什么）写成仓库文件；触发接线（怎么调度）按 harness 绑定。换工具只复制 brief 重新接线。

## 7. 通用流程

没有 playbook 匹配时，先设计工作流再动手：

1. 定可证伪的完成判据。
2. 量化范围与严格度：不可逆、高爆炸半径的加严；可逆低风险的减负。
3. 拆成原子、可独立落地的单元；最险的未知先行；脚手架与验证先于功能。
4. 每个单元按「假设 → 最小改动 → 对真实产物测量 → 保留或回滚」推进。
5. 决策记录随步骤落盘，不攒到最后。
6. 整体对第 1 步的判据验证，不看子步骤的自报。
7. 重复出现的纠正编码成 gate（见[把教训编码进结构](../principle-encode-lessons-in-structure/SKILL.md)）。

## 8. Playbooks 路由表

按触发条件选一行，打开对应文件照做。大型跨切面工作，或没有匹配项，走第 7 节。

| 触发条件 | playbook |
|---|---|
| 只读理解代码，问「怎么工作」「为什么这样」 | `playbooks/investigation.md` |
| 有可复现的缺陷或错误行为 | `playbooks/bug-fix.md` |
| 新增用户可见行为或新能力 | `playbooks/feature.md` |
| 结构要变、行为不能变 | `playbooks/refactoring.md` |
| 一串已绿的 PR 要按顺序合并落地 | `playbooks/shipping.md` |
| 已开的 PR 要盯状态、清评审线程 | `playbooks/babysit.md` |
| 要开新 PR、整理正文与提交 | `playbooks/opening-a-pr.md` |

## 9. 回复写法

- 短陈述句，先结论，先说对用户的变化。
- 每个论断带证据或标签（measured / inferred / guess）。
- 不把人能跑的 check 丢给人。
- 点名影响了决定的那个原则，没读过叶子就不引用。
