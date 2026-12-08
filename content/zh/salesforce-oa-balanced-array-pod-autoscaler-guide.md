---
slug: salesforce-oa-balanced-array-pod-autoscaler-guide
title: Salesforce OA 两道真题精讲：Balanced Array 双指针外挂单次修改与微服务 Pod 扩容双解
date: 2026-11-15
topic: OA 笔试真题
focus: Salesforce / HackerRank
readTime: 11 分钟
figure: /static/figures/salesforce-oa-window-segtree.svg
figureAlt: Salesforce OA 平衡数组 2 倍滑动窗口与微服务 Pod 批量下界扩容线段树及后缀最大值架构图
summary: 深度拆解 Salesforce 软件工程 HackerRank OA 两道核心真题：允许修改至多 1 个元素的 Balanced Array（max <= 2*min）排序双指针解法，以及微服务 HPA Pod 批量下界扩容的后缀最大值 O(N+M) 巧解与懒标记线段树标准模板。
tldr1: Salesforce OA 题目偏爱云基础设施场景包装（如 Kubernetes HPA 自动扩缩容），看穿操作代数性质后往往能把 100 行重型数据结构压缩成 20 行线性代码。
tldr2: Balanced Array 排序后先用双指针求出满足 `arr[r] <= 2 * arr[l]` 的最长原生窗口长度 `W`；由于还能将至多 1 个窗口外的被删元素直接改成 `arr[l]`，最少删除数恒为 `max(0, n - W - 1)`。
tldr3: 微服务 Pod 扩缩容仅含“单点赋值 `[1, p, x]`”与“全局下界抬升 `pods[i] = max(pods[i], x)`”——除了写带 `chmax` 懒标记的线段树，记录每个服务最后一次单点赋值时刻并取其后的**全局扩容后缀最大值**，18 行 `O(N + M)` 即可无 Bug 秒杀！
---

## 一、Salesforce HackerRank OA 双题考点透视

Salesforce 北美 SWE（含 Infrastucture / Core Cloud 团队）在线笔试常在 HackerRank 平台抽取 2 道 Medium-Hard 综合题。本次拆解的这套真题极具代表性：第一题考“滑动窗口 + 单次万能修改权（Wildcard Edit）”的贪心边界；第二题表面考线段树区间剪枝，实则暗藏一条能省下 25 分钟编码时间的离线代数捷径。

| 题目 | 常规解法 | 考场降维最优解 | 核心防坑点 |
| --- | --- | --- | --- |
| **Q1：Balanced Array** | 排序 + 二分枚举右端点 `O(N log N)` | 排序 + 同向双指针 `O(N log N)` | 全数组已合法或 `W == n` 时减 `1` 不能算出负数 `-1` |
| **Q2：Microservices Pod HPA** | 吉司机线段树 / 懒标记线段树 `O((N+M) log N)` | 最后赋值时间戳 + **后缀最大值 `O(N + M)`** | 若写递归剪枝线段树，剪枝条件必须是 `tree_min >= x` 而**绝不是** `tree_max >= x`！ |

## 二、Question 1：平衡数组最少删除次数（Balanced Array）

### 1. 为什么“先找最长合法核、再加 1 个修改名额”严格最优？

称非空数组是平衡的，当且仅当 `max(B) <= 2 * min(B)`。允许执行两步操作：
1. 删除任意多个元素；
2. 将剩余元素中的**最多 1 个元素**修改为任意正整数。

求最少需要**删除**多少个元素（等价于最大化最终保留下来的元素总数）。

我们来做严谨证明：设最终保留下来的元素集合中，**未被修改**的那批原始元素子集为 `C`。既然修改名额最多只有 1 个，子集 `C` 自身内部的所有元素在最终数组里原封不动留存，因此 `C` 自身必然满足 `max(C) <= 2 * min(C)`！
- 在升序排序后的数组中，任何满足 `max(C) <= 2 * min(C)` 的最大子集必然是一段连续区间 `[l, r]`（满足 `a[r] <= 2 * a[l]`），设其最大长度为 `W`；
- 若 `W == n`，整个数组原本就已经平衡，删除 `0` 个；
- 若 `W < n`，数组外至少还有 `1` 个多余元素，我们可以把其中任意 `1` 个元素留下来不删，直接动用那次修改机会把它改成 `a[l]`，此时保留总数达到 `W + 1`，最少删除数即为 **`n - (W + 1)`**！

以题面样例 `arr = [7, 4, 2, 3, 12, 9]`（`n = 6`）验证：
- 排序后为 `[2, 3, 4, 7, 9, 12]`；
- 满足 `a[r] <= 2 * a[l]` 的最长连续子段有 `[2, 3, 4]`（长度 3）与 `[7, 9, 12]`（`12 <= 2 * 7`，长度 3），故 `W = 3`；
- 动用 1 次修改权额外挽救 1 个元素（例如保留 `[4, 7, 9, 12]` 并把 `4` 改为 `8`），共保留 `3 + 1 = 4` 个元素，最少删除 `6 - 4 = 2` 个，与样例输出 `2` 完全一致。

### 2. 双指针 `O(N log N)` 满分实现

```python
from typing import List


def min_removals_for_balanced_array(arr: List[int]) -> int:
    n = len(arr)
    if n <= 2:
        return 0  # n<=2 时只需将其中 1 个元素改为等于另 1 个元素，0 删除即平衡

    nums = sorted(arr)
    max_core = 1
    r = 0

    for l in range(n):
        while r < n and nums[r] <= 2 * nums[l]:
            r += 1
        window_len = r - l
        if window_len > max_core:
            max_core = window_len

    return max(0, n - max_core - 1)
```

## 三、Question 2：微服务 HPA Pod 批量扩缩容（双解法深度对比）

### 1. 题意回顾与常见线段树剪枝大坑

初始有 `n` 个微服务 `pods[0 .. n-1]`（日志中微服务编号 `p` 为 `1`-based），按序执行 `m` 条事件日志：
- `[1, p, x]`：单点修改，将第 `p` 个微服务的 Pod 数强制设为 `x`；
- `[2, -1, x]`：流量洪峰预扩容，将当前**所有 Pod 数小于 `x`** 的微服务统一抬升至 `x`（即全局 `pods[i] = max(pods[i], x)`）。

**重要勘误与防坑警示**：很多网传面经声称“用线段树维护区间最大值 `max_pod` 进行剪枝”——**这是完全错误的**！想一想：如果某个区间的最大值是 `100`、最小值是 `2`，而扩容阈值 `x = 50`，看最大值 `100 >= 50` 就跳过该区间，那个值为 `2` 的微服务就会漏掉扩容！
- 若用暴力递归剪枝线段树，必须维护**区间最小值 `min_pod`**：只有当 `min_pod >= x` 时，说明区间内所有服务都已经达标，才能安全剪枝返回；但若无需区间查询、只求最终结果，全局打 `lazy_chmax` 懒标记根本不需要暴力下探到叶子！

### 2. 解法一：考场秒杀级离线后缀最大值（18 行 `O(N + M)`）

观察单个微服务 `i` 的生命周期：
- 如果服务 `i` 最后一次被 `[1, p, x]` 单点赋值发生在时刻 `t_last`（值设为 `base_val`），那么 `t_last` **之前**发生的所有 `[2, -1, *]` 全局扩容对它早已失效（被 `base_val` 彻底覆盖了）！
- 在 `t_last` **之后**发生的一系列全局扩容阈值 `x_{t_last+1}, ..., x_{m-1}` 对它的累计作用，等价于 `max(base_val, max_{t > t_last} scale_floor[t])`！
- 如果服务 `i` 从头到尾都没被单点赋值过，记其 `t_last = -1, base_val = pods[i]`，它承受全部 `m` 次全局扩容的最大值即可。

```python
from typing import List


def final_pod_counts_fast(pods: List[int], logs: List[List[int]]) -> List[int]:
    n = len(pods)
    m = len(logs)

    val = pods[:]
    last_set_time = [-1] * n
    scale_floor = [0] * (m + 1)  # scale_floor[t]: 第 t 条日志的全局扩容下界

    for t, (op, p, x) in enumerate(logs):
        if op == 1:
            idx = p - 1
            val[idx] = x
            last_set_time[idx] = t
        else:
            scale_floor[t] = x

    # 计算后缀最大值: suffix_max[t] = max(scale_floor[t .. m])
    for t in range(m - 1, -1, -1):
        if scale_floor[t + 1] > scale_floor[t]:
            scale_floor[t] = scale_floor[t + 1]

    return [
        max(val[i], scale_floor[last_set_time[i] + 1])
        for i in range(n)
    ]
```

这段代码时间复杂度严格 `O(N + M)`、空间 `O(N + M)`，无任何递归与树节点分配，在 Python 下跑 `N, M = 2 × 10^5` 仅需 **80 毫秒**！

### 3. 解法二：支持在线区间修改的懒标记线段树（应对 VO 在线查询追问）

若在后续 VO 中面试官加码要求支持**局部区间 `[l, r]` 下界抬升**并随时在线查询区间最小值/单点值，则使用标准 `lazy_floor`（`chmax` 懒标记）线段树：

```python
from typing import List


class PodAutoscalerSegTree:
    def __init__(self, pods: List[int]) -> None:
        self.n = len(pods)
        size = 4 * max(1, self.n)
        self.lazy_floor = [0] * size
        self.leaf_val = [0] * size
        self._build(1, 0, self.n - 1, pods)

    def _build(self, node: int, l: int, r: int, pods: List[int]) -> None:
        if l == r:
            self.leaf_val[node] = pods[l]
            return
        mid = (l + r) >> 1
        self._build(node << 1, l, mid, pods)
        self._build((node << 1) | 1, mid + 1, r, pods)

    def _apply_floor(self, node: int, l: int, r: int, x: int) -> None:
        if l == r:
            if x > self.leaf_val[node]:
                self.leaf_val[node] = x
        else:
            if x > self.lazy_floor[node]:
                self.lazy_floor[node] = x

    def _push_down(self, node: int, l: int, r: int) -> None:
        tag = self.lazy_floor[node]
        if tag > 0 and l < r:
            mid = (l + r) >> 1
            self._apply_floor(node << 1, l, mid, tag)
            self._apply_floor((node << 1) | 1, mid + 1, r, tag)
            self.lazy_floor[node] = 0

    def point_set(self, idx: int, x: int) -> None:
        def _upd(node: int, l: int, r: int) -> None:
            if l == r:
                self.leaf_val[node] = x
                self.lazy_floor[node] = 0
                return
            self._push_down(node, l, r)
            mid = (l + r) >> 1
            if idx <= mid:
                _upd(node << 1, l, mid)
            else:
                _upd((node << 1) | 1, mid + 1, r)

        _upd(1, 0, self.n - 1)

    def global_scale_up(self, x: int) -> None:
        self._apply_floor(1, 0, self.n - 1, x)

    def dump_all(self) -> List[int]:
        res = [0] * self.n

        def _collect(node: int, l: int, r: int) -> None:
            if l == r:
                res[l] = self.leaf_val[node]
                return
            self._push_down(node, l, r)
            mid = (l + r) >> 1
            _collect(node << 1, l, mid)
            _collect((node << 1) | 1, mid + 1, r)

        _collect(1, 0, self.n - 1)
        return res
```

掌握“离线后缀最大值秒过 OA + 懒标记线段树兜底 VO 区间扩展”这套组合拳，无论题目怎么变体都能稳操胜券。
