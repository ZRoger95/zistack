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
- 解析顺序：显式指定 → 唯一有效绑定 → 环境信号 → `unknown`；只有唯一且未过期的绑定会生效，多份并存时跳过绑定层并在 stderr 列出候选。
- 换了 harness 或工具名对不上时重跑本脚本刷新绑定；不要手改绑定文件。

## 探测信号

绑定层优先于环境信号：项目里已有唯一且未过期的绑定文件时，直接按绑定运行，不再看下面的信号；多份有效绑定并存时不猜，跳过绑定层并按信号判定。

- 可用工具名：`ZISTACK_TOOLS` 以逗号分隔给出工具名，包含 harness 名称的标记优先。
- 配置目录：`.cursor/`、`.claude/`、`.qoder/`、`.trae/`。
- 环境标记：按环境变量名前缀做的启发式识别，只提高命中率，不代表官方约定。

三者都无法判定时记为 `unknown`，不抛异常，**退出码 2**，stderr 输出一行可直接复制的修复命令：`node scripts/setup.mjs --target <目录> --harness <名称>`。技能照常链接，但调用方不会被退出码 0 骗过去。此时不写 `unknown.md` 占位文件——没有真实 harness 时它只是噪音，读它的下游技能也拿不到有效能力值。

## 绑定文件

字段：`harness`、`detected-at`、`last-used-at`、`origin-source`、`subagent-tool`、`can-select-model`、`headless-clis`、`scheduler`、`capability-source`、`skills-path`。

`capability-source` 区分能力值的来源：`assumed` 为假设默认表，`probed` 为环境探测，`user` 为显式指定，`binding` 为本次复用了项目内既有绑定。`origin-source` 记录建绑定那一刻的来源（`user` / `probed` / `assumed`），写入后不再变，用于追溯"某次启发式判断被固化"的情况；缺字段时按 `user` 读。

`detected-at` 是探测时间，任何复用都不刷新；命中绑定层时只更新 `last-used-at`，且只在非 `--audit` 时写。`last-used-at` 只作观测，**不参与有效期判定**——否则用一次就续一次，过期约束会被架空。

读取时若字段缺失或 `detected-at` 超过 30 天，视为过期，返回空并提示重探，不静默沿用旧值。依赖绑定的下游技能应先检查 `capability-source` 与 `detected-at`：`user` 与 `binding` 同档（都来自显式声明或已落盘的显式声明），首次依赖某项能力前不必强制真实调用验证，但仍受 30 天过期约束；`assumed`、`probed` 按假设对待，先验证再依赖。

## 链接与回退

- Windows 用 junction，POSIX 用目录符号链接；同一份技能可多路径挂载，内容零分叉。
- 没有权限或平台不支持时回退复制：报告写 `copied` 与漂移风险，刷新时重跑本脚本。
- 目标已存在的技能路径不重复创建。

## 与工程护栏的分工

- 本技能管 harness 侧：绑定与技能安装。
- 工程护栏管项目侧：机械层文件与 AGENTS.md 索引。
- 顺序：先本技能，再工程护栏；两者入口不合并。

实现入口与能力细节见 [scripts/setup.mjs](scripts/setup.mjs)、[scripts/lib/detect-harness.mjs](scripts/lib/detect-harness.mjs)、[scripts/lib/binding.mjs](scripts/lib/binding.mjs)、[scripts/lib/install.mjs](scripts/lib/install.mjs)。
