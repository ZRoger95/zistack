---
name: zi-setup
description: Use when a project needs its harness detected, a per-harness binding file written, or skills linked into .agents/skills; refreshes one harness binding at a time and falls back to copying when links are unavailable.
---

# zi-setup

环境绑定技能：认出当前 harness，写一份绑定文件，把选定的技能链接到项目的统一技能目录。

## 两件事

1. **绑定**：`.agents/bindings/<harness>.md` 记录 harness 名、探测时间、子代理工具、能否选模型、可用 headless CLI、调度档位、技能路径。只写当前 harness 那一份，其余不动。
2. **安装**：把技能目录链接到目标项目的 `.agents/skills/`；只认自家路径的 harness 再多挂一个链接。链接失败时回退复制，并在报告里标注漂移风险。

## 使用

```bash
node scripts/setup.mjs --target <项目目录> --audit
node scripts/setup.mjs --target <项目目录>
```

- 默认先 `--audit` 看探测结果与计划安装项，零写入。
- 去掉 `--audit` 才写绑定并安装。
- `--skills a,b` 只装指定技能。
- 自动识别不准时用 `--harness <名称>` 或环境变量 `ZISTACK_HARNESS` 显式指定；优先级高于自动探测，取值限已支持的工具名与 `unknown`。
- 换了 harness 或工具名对不上时重跑本脚本刷新绑定；不要手改绑定文件。

## 探测信号

- 可用工具名：`ZISTACK_TOOLS` 以逗号分隔给出工具名，包含 harness 名称的标记优先。
- 配置目录：`.cursor/`、`.claude/`、`.qoder/`、`.trae/`。
- 环境标记：按环境变量名前缀做的启发式识别，只提高命中率，不代表官方约定。

三者都无法判定时记为 `unknown`，不抛异常；报告会提示用 `--harness` 指定当前工具。此时按中性方式运行，调度使用本地脚本档，且不写绑定文件——没有真实 harness 时落一份 `unknown.md` 只是占位噪音，读它的下游技能也拿不到有效能力值。用 `--harness` 显式指定后重跑才写。

## 绑定文件

字段固定：`harness`、`detected-at`、`subagent-tool`、`can-select-model`、`headless-clis`、`scheduler`、`capability-source`、`skills-path`。

`capability-source` 区分能力值的来源：`assumed` 为假设默认表，`probed` 为环境探测，`user` 为显式指定。默认表只是保守假设，可被真实探测或用户刷新覆盖。

读取时若字段缺失或 `detected-at` 超过 30 天，视为过期，返回空并提示重探，不静默沿用旧值。依赖绑定的下游技能应先检查 `capability-source` 与 `detected-at`：过期或仍是 `assumed` 时提示重探，再按能力降级执行。

## 链接与回退

- Windows 用 junction，POSIX 用目录符号链接；同一份技能可多路径挂载，内容零分叉。
- 没有权限或平台不支持时回退复制：报告写 `copied` 与漂移风险，刷新时重跑本脚本。
- 目标已存在的技能路径不重复创建。

## 与工程护栏的分工

- 本技能管 harness 侧：绑定与技能安装。
- 工程护栏管项目侧：机械层文件与 AGENTS.md 索引。
- 顺序：先本技能，再工程护栏；两者入口不合并。

实现入口与能力细节见 [scripts/setup.mjs](scripts/setup.mjs)、[scripts/lib/detect-harness.mjs](scripts/lib/detect-harness.mjs)、[scripts/lib/binding.mjs](scripts/lib/binding.mjs)、[scripts/lib/install.mjs](scripts/lib/install.mjs)。
