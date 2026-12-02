## Refactoring

**你拥有契约。结构变，行为不变。** 与 Feature（加行为）和 Bug fix（纠行为）区分。

如果清理中冒出缺失功能或真 bug，拆出去，先按钉住的契约交付结构改动。允许重新设计，但要命名它并改走 Feature。大型或跨切面的结构工作走 zi-mode 的「通用流程」节；本 playbook 管聚焦到中等规模的改动。

1. 先钉行为契约。追踪受影响子系统弄清契约，然后在任何结构移动之前写特征测试、快照或等价性检查，捕获当前行为。该区域没有覆盖时，先写钉子再动结构。类型检查和 lint 不算钉子。
2. 命名代码缺的结构（见[为领域建模](../../principle-model-the-domain/SKILL.md)）。形状已经清楚且局部时，无聊的代码留着。重塑必须删分支或删非法状态，不是加间接层。
3. 命名目标形状：如果今天重写，模块布局、类型和调用图应该是什么样（见[基础性思考](../../principle-foundational-thinking/SKILL.md)、[从第一性原理重构](../../principle-redesign-from-first-principles/SKILL.md)）。目标跨函数边界时，先定数据形状再移动。
4. 先减后加。删死代码、合并单调用包装、去掉重复校验、清掉孤儿引用，再引入新形状（见[先减后加](../../principle-subtract-before-you-add/SKILL.md)）。到目标形状的最小改动才上线（见[偷懒协议](../../principle-laziness-protocol/SKILL.md)）。「可能有用」的投机清理回退。
5. 小步移动，每一步让钉子保持绿。改 API 形状时，同一波迁移所有调用者并删旧 API（见[先迁调用者再删旧接口](../../principle-migrate-callers-then-delete-legacy-apis/SKILL.md)）。不留兼容垫片，不留新旧并行路径。每个重命名对着实际文件抽查；字符串、文档和反向引用里的用法会被静默漏掉。机械改动按绑定角色选模型派子代理（未绑定用会话模型），给文件路径、被移动的名字和要保持的行为。
6. 在真实产物上证明行为没变，不是「能编译」（见[证明它能跑](../../principle-prove-it-works/SKILL.md)）。较大重塑跑等价检查：新旧输出 diff 脚本、旧基线回放到新代码，或在匹配表面跑 smoke 或等价检查。
7. 确认改动值得留。成功度量是读者负担下降（见[减少读者负担](../../principle-minimize-reader-load/SKILL.md)）。diff 没有在任何地方降低读者负担，就回退。
8. 整理成小的有序提交：先减法提交，再重塑，再收尾清理。按[把工作切成可验证单元](../../principle-sequence-verifiable-units/SKILL.md)让每个保持行为的切片先绿再进下一个。走 Opening a PR。

**回复：** 变了什么结构、对着哪个钉子、等价性证明、读者负担变化、什么上线了什么回退了。没有新行为。
