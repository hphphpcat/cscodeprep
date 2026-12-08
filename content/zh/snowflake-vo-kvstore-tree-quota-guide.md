---
slug: snowflake-vo-kvstore-tree-quota-guide
title: Snowflake Backend SDE 电面实战精讲：支持事务的 KV Store、限高树删除策略与配额管理服务
date: 2026-12-05
topic: VO 现场面经
focus: Snowflake / Backend SDE
readTime: 14 分钟
figure: /static/figures/snowflake-vo-kvstore-tree-quota.svg
figureAlt: Snowflake 后端 SDE 电面事务 KV Store、限高树删除策略与配额管理服务架构图
summary: 深度复盘 Snowflake Backend SDE 电面三轮：从基础 HashMap 起步升级为支持 begin/commit/rollback 且 O(1) 均摊的事务型 Key-Value Store，限高树的最少删除节点策略（节点删除后子节点上挂父节点），以及需做容量估算与回收策略权衡的配额管理服务（Quota Management Service）。
tldr1: Snowflake 后端电面「代码不刁钻但非常考工程思维」——面试官不断追问事务语义、rollback 成本、配额回收方案等，纯刷题型选手会被连续 follow-up 拉崩。
tldr2: 事务 KV Store 的 O(1) 关键是用**每层事务的 undo log（或 shadow copy）+ 栈式嵌套**：begin 压栈、commit 把顶层变更并入父层、rollback 只弹栈回放 undo，从而避免 rollback 时全量扫描。
tldr3: 限高树最少删除节点题中，**删除节点后其子节点会直接挂到父节点下面继续参与高度计算**（不是砍整棵子树），自底向上决策「哪些节点删除对整体高度影响最大」才是最优，直接删最深节点往往不是最优解。
---

## 一、Snowflake Backend SDE 电面画像

Snowflake 的后端 SDE 电面整体偏「工程向」：题目表面简单（HashMap、树高），但 follow-up 持续追问真实后端系统的设计语义（事务隔离、回滚成本、资源回收）。面试官更关心你是否理解状态与成本，而非语法技巧。

| 轮次 | 题目 | 核心考点 | 深度追问 |
| --- | --- | --- | --- |
| **Coding 1** | 事务型 Key-Value Store | get/set/remove + begin/commit/rollback（O(1) 均摊） | 嵌套 begin、commit 合并语义、rollback 不扫全量 |
| **Coding 2** | 限高树最少删除节点 | DFS 求高 → 结构修改下的最优决策 | 删除后子节点上挂父节点；自底向上决策 |
| **System Design** | Quota Management Service | quota 申请/归还 + 未使用回收 | 并发规模、粒度、push vs lazy 回收、锁竞争与延迟一致性 |

## 二、Coding 1：支持事务的 Key-Value Store

### 1. 从 HashMap 到事务栈

基础 `get/set/remove` 用 HashMap 秒写。真正的考点是 follow-up：支持 `begin / commit / rollback` 事务，且 `O(1)`（均摊）。核心思路：

- **事务栈**：每次 `begin` 压入一个事务帧（undo log），记录本事务内的原始值；
- **set/remove**：若当前有活跃事务，先在顶层帧记录「键的旧值/是否原本存在」，再修改主存储；
- **commit**：把顶层帧的变更并入父层（或直接丢弃帧但保留主存储状态，取决于语义），弹出帧；
- **rollback**：只回放顶层帧的 undo log 恢复主存储，`O(变更数)`，弹栈。

### 2. 完整实现（undo log + 嵌套栈）

```python
from typing import Any, Dict, List, Optional


class TransactionalKVStore:
    _TOMBSTONE = object()  # 表示「键原本不存在」的哨兵

    def __init__(self) -> None:
        self.data: Dict[str, Any] = {}
        # 事务栈：每个元素是 {key: (old_value_or_TOMBSTONE)}
        self.tx_stack: List[Dict[str, Any]] = []

    def get(self, key: str) -> Optional[Any]:
        return self.data.get(key)

    def set(self, key: str, value: Any) -> None:
        self._log(key)
        self.data[key] = value

    def remove(self, key: str) -> None:
        self._log(key)
        if key in self.data:
            del self.data[key]

    def _log(self, key: str) -> None:
        if not self.tx_stack:
            return
        frame = self.tx_stack[-1]
        # 只在首次修改该键时记录旧值
        if key not in frame:
            frame[key] = self.data.get(key, self._TOMBSTONE)

    def begin(self) -> None:
        self.tx_stack.append({})

    def commit(self) -> None:
        if not self.tx_stack:
            raise RuntimeError("No active transaction")
        frame = self.tx_stack.pop()
        # 合并语义：把顶层变更并入父层（若父层存在且尚未记录该键）
        if self.tx_stack:
            parent = self.tx_stack[-1]
            for key, old in frame.items():
                if key not in parent:
                    parent[key] = old
        # 无父层时，直接丢弃帧（主存储已包含最新值）

    def rollback(self) -> None:
        if not self.tx_stack:
            raise RuntimeError("No active transaction")
        frame = self.tx_stack.pop()
        for key, old in frame.items():
            if old is self._TOMBSTONE:
                self.data.pop(key, None)
            else:
                self.data[key] = old
```

**语义澄清**：
- **嵌套 begin**：栈式嵌套，内层事务的 `commit` 把变更并入外层（外层 `rollback` 仍能整体撤销）；若题面要求「内层 commit 立即固化、外层 rollback 不撤销内层」，则 commit 不并入父层，直接丢帧即可——先问清。
- **rollback 成本**：只回放顶层帧记录过的键，`O(本事务修改数)`，而非全量扫描主存储。

## 三、Coding 2：限高树最少删除节点

### 1. 删除语义与最优决策

给一棵树求高度（DFS/BFS 热身）。Follow-up：给定目标高度 `H`，最少删除多少个节点，使树高 `<= H`。**关键陷阱**：删除某节点后，其子节点不会消失，而是**直接挂到该节点的父节点下面**继续参与高度计算——删除不等于「砍掉整棵子树」。

因此「删最深的节点」往往不是最优：删掉一个中间节点，其所有子节点整体上移一层，可能比删多个叶子更省删除数。正确做法是**自底向上决策**，思考哪些节点的删除对整体高度的降幅最大。

### 2. 自底向上贪心 / 子树预算 DP

一种通用建模：对每个节点 `u`，计算其子树当前深度；自底向上，若某节点到最深叶子的相对深度超过预算，则删除该节点（其子树整体上挂一层）。更严谨地可用「子树高度预算」的树形 DP：`dp[u]` 表示在 `u` 的子树内为使高度不超过预算所需的最小删除数。

```python
from typing import Dict, List


def tree_height(adj: Dict[int, List[int]], root: int) -> int:
    def dfs(u: int, parent: int) -> int:
        max_d = 0
        for v in adj.get(u, []):
            if v != parent:
                max_d = max(max_d, dfs(v, u) + 1)
        return max_d
    return dfs(root, -1)


def min_deletions_to_bound_height(
    adj: Dict[int, List[int]],
    root: int,
    budget: int,
) -> int:
    """
    自底向上：返回 (以 u 为根的子树的当前相对高度, 该子树内已删除节点数)
    当某节点相对高度将超过 budget 时，删除该节点（子树上挂一层）。
    """
    def postorder(u: int, parent: int):
        # 先递归子节点，得到各子树的 (高度, 删除数)
        child_results = []
        for v in adj.get(u, []):
            if v != parent:
                child_results.append(postorder(v, u))

        total_del = sum(d for _, d in child_results)
        # 子节点上挂后，本节点的子树高度 = max(子高度) + 1（无子则 0）
        subtree_h = (max((h for h, _ in child_results), default=-1) + 1)

        if subtree_h > budget:
            # 删除本节点：子树整体上挂到父节点，相当于本节点被删除
            return 0, total_del + 1
        return subtree_h, total_del

    _, deletions = postorder(root, -1)
    return deletions
```

> 说明：上述贪心/DP 需结合题面精确的「预算含义」（是整棵树高度还是到最近删除点的距离）。现场先和面试官确认「高度」定义（边数 vs 节点数）与「删除后子节点上挂」语义，再落 DP；核心是**自底向上、按子树高度超预算即删**，避免暴力模拟所有删法。

## 四、System Design：Quota Management Service（配额管理服务）

### 需求与容量估算

支持 quota 申请/归还，每个用户有配额上限，并处理「申请了 quota 却长期未使用」的情况。面试官全程抓 back-of-the-envelope：并发用户规模、quota 粒度、未使用 quota 的回收方式及各自权衡。

### 核心设计要点

1. **数据模型**：`user_quota`（上限）、`user_used`（已用）、`quota_lease`（申请记录 + 租约 TTL）。
2. **申请/归还**：`acquire(user, amount)` 原子校验 `used + amount <= limit` 并 `used += amount`；`release` 反向归还。用 Redis/DB 原子操作或行级锁保证并发正确。
3. **未使用回收**：两种策略——
   - **Push 回收**：定时任务扫描过期租约主动回收（简单但需全量扫描，资源浪费与延迟一致性好）；
   - **Lazy 回收**：在下次 `acquire` 或访问时惰性检查租约 TTL 并回收（无后台扫描，但可能瞬时超卖，需配合乐观锁）。
   - 权衡点：**资源浪费、锁竞争、延迟一致性**三者之间取舍。
4. **粒度与分片**：quota 粒度越细越灵活但元数据越多；按 `user_id` 分片水平扩展，热点用户单独隔离。

**面试官关注点**：不是画「Redis + DB + API」的空洞架构，而是从真实业务约束出发，意识到「未使用 quota 回收」这个最易被忽略却代价很高的问题，并能比较 push vs lazy 的权衡。
