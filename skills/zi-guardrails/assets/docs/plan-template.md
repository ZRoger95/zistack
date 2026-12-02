# <能力名> 实施计划

状态：待执行（实现完成后标「已实现」）

**Goal:** <一句话说明交付什么>

**Architecture:** <纯函数层与 CLI 的边界、资产归属>

**Tech Stack:** <运行时与关键依赖>

**Spec:** `docs/superpowers/specs/<spec 文件名>.md`

## Global Constraints

- <运行时与依赖约束>
- 写入只做加法：不存在才写；内容相同记「已就绪」；不同记冲突，不覆盖。
- 不代用户提交：每个任务末尾只跑验证并汇报。

## Review Focus

1. <评审时最该看的风险点>

## Tasks

### Task 1: <名称>

**Files:**

- Create: `<路径>`
- Test: `<路径>`

**Interfaces:**

- Consumes: <上游接口>
- Produces: <本任务产出的函数/文件>

- [ ] **Step 1: <动作>**

Run: `<命令>`
Expected: <可判定的结果>

- [ ] **Step 2: <动作>**

### Task 2: <名称>

- [ ] **Step 1: <动作>**

## 手动收尾（不在任务内，需人执行）

- <需要人执行的命令或设置>
