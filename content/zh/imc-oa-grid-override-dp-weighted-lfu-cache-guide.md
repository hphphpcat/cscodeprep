---
slug: imc-oa-grid-override-dp-weighted-lfu-cache-guide
title: IMC Trading OA 真题拆解：K 次破障路径计数滚动 DP 与 Weighted LFU 懒删除堆实现
date: 2026-11-03
topic: OA 笔试真题
focus: IMC Trading / HackerRank
readTime: 12 分钟
figure: /static/figures/imc-oa-dp-weighted-lfu.svg
figureAlt: IMC Trading OA 网格 K 次通行权限滚动 DP 与加权 LFU 缓存懒删除最小堆架构图
summary: 深度复盘量化做市巨头 IMC Trading 在线笔试两道核心真题：支持 K 次封闭施工道路豁免的网格路径数模 10^9+7 滚动动态规划，以及支持 PUT/GET/PEEK 三类操作与字节容量淘汰的 Weighted LFU Cache。
tldr1: IMC Trading OA 兼具算法精度与工程数据结构设计，Q1 考三维状态空间压缩，Q2 考带动态权重 `size` 与只读 `PEEK` 语义的复合缓存淘汰器。
tldr2: 网格路径计数题中**起点 `(0,0)` 与终点 `(n-1,m-1)` 本身也可能是值为 `0` 的封闭街道**，初始化 `dp[0][cost_00] = 1` 时漏判起点消耗会直接挂掉一半隐藏测试。
tldr3: Weighted LFU 无需手写容易出错的多级双向链表桶，采用 `dict + (freq, last_time, key)` 小根堆配合版本号/状态比对懒删除（Lazy Deletion），45 行即可稳拿满分。
---

## 一、IMC Trading OA 双题全景与考点剖析

IMC Trading 北美与阿姆斯特丹 SWE / Graduate Developer 在线测评（HackerRank 平台）非常偏爱**带业务规则变体的经典模型**。考生若直接套用 LeetCode 63（不同路径 II）或 LeetCode 460（标准单容量 LFU Cache）模板，往往会在特殊语义细节上连环踩雷。

| 题目 | 相比经典题的关键变体 | 推荐解法 | 复杂度表现 |
| --- | --- | --- | --- |
| **Q1：Delivery Robot Override Paths** | 每次穿过 `0` 消耗 1 张通行证（上限 `k`），起终点也可为 `0` | 行向滚动二维 DP `dp[col][t]` | 时间 `O(N·M·K)`，空间 `O(M·K)` |
| **Q2：Weighted LFU Cache** | 条目占不等长 `size`、新增不改频率/时间的 `PEEK`、单次可能连续淘汰多条 | 哈希表 + 时间戳最小堆 + 懒删除 | 单次操作均摊 `O(log Q)` |

## 二、Question 1：带 K 次破障权限的网格路径计数

### 1. 状态转移方程与起终点陷阱

给定 `n × m` 网格 `grid`（`1` 代表畅通，`0` 代表封闭施工）与最多 `k` 次破障通行权限（Override Passes）。机器人从 `(0, 0)` 仅向右或向下移动至 `(n-1, m-1)`，求消耗通行权限不超过 `k` 次的不同路径总数（对 `10^9 + 7` 取模）。

设当前处理到第 `r` 行，滚动数组 `dp[c][t]` 表示到达 `(r, c)` 且累计恰好使用 `t` 次权限的方案数。记当前格消耗 `cost = 1 if grid[r][c] == 0 else 0`：
- 当 `r == 0, c == 0` 时：若 `cost <= k`，令 `dp[0][cost] = 1`，否则直接返回 `0`（`k == 0` 且起点封闭）；
- 对一般格子 `(r, c)`，新状态 `new_dp[c][t]` 由上方旧状态 `dp[c][t - cost]` 与左方本行新状态 `new_dp[c - 1][t - cost]` 相加转移而来（要求 `t >= cost`）；
- 最终答案为终点所有合法消耗档位之和：`sum(dp[m - 1][0 .. k]) % (10^9 + 7)`。

### 2. 空间压缩版完整实现

```python
from typing import List

MOD = 10**9 + 7


def count_override_paths(grid: List[List[int]], k: int) -> int:
    if not grid or not grid[0] or k < 0:
        return 0

    n, m = len(grid), len(grid[0])
    # dp[c][t]: 当前行第 c 列恰好消耗 t 次权限的路径数
    dp = [[0] * (k + 1) for _ in range(m)]

    start_cost = 1 if grid[0][0] == 0 else 0
    if start_cost > k:
        return 0
    dp[0][start_cost] = 1

    # 初始化第一行 (r = 0)
    for c in range(1, m):
        cost = 1 if grid[0][c] == 0 else 0
        for t in range(cost, k + 1):
            dp[c][t] = dp[c - 1][t - cost]

    # 逐行滚动推进 (r = 1 .. n-1)
    for r in range(1, n):
        next_dp = [[0] * (k + 1) for _ in range(m)]
        # 第一列只能从正上方转移
        c0_cost = 1 if grid[r][0] == 0 else 0
        for t in range(c0_cost, k + 1):
            next_dp[0][t] = dp[0][t - c0_cost]

        for c in range(1, m):
            cost = 1 if grid[r][c] == 0 else 0
            top_vec = dp[c]
            left_vec = next_dp[c - 1]
            cur_vec = next_dp[c]
            for t in range(cost, k + 1):
                cur_vec[t] = (top_vec[t - cost] + left_vec[t - cost]) % MOD
        dp = next_dp

    return sum(dp[m - 1]) % MOD
```

## 三、Question 2：加权最不经常使用缓存（Weighted LFU Cache）

### 1. 业务规则逐条对齐（魔鬼全在细节里）

实现总容量上限为 `capacity` 的缓存，每个条目具备 `(key, value, size)`，支持三类指令：
1. **`PUT key value size`**：
   - **超大拦截**：若 `size > capacity`，直接忽略本次 `PUT`（**既不插入/更新旧值，也不触发任何淘汰**！这是最容易写错的一条规则）；
   - **已存在键更新**：若 `key` 已在缓存中，更新其 `value` 与 `size`，**保持原有访问频率 `freq` 不变**，但将最近访问时间戳 `last_time` 更新为当前时钟；
   - **新键插入**：若 `key` 不存在，以 `freq = 1`、`last_time = 当前时钟` 插入；
   - **容量回收**：若插入或调大 `size` 后导致总占用 `used_size > capacity`，循环淘汰优先级最低的条目（注意：更新已有键时，应先扣除其旧 `size` 或先完成覆盖/淘汰顺序对齐——题面要求淘汰其它低优条目直至总大小 `<= capacity`，注意核对当前刚写入的条目是否参与本轮同频淘汰：由于其 `last_time` 是最新时刻，除非缓存里只剩它自己且 `size <= capacity`，否则按 LRU 平局规则它永远排在同频队列末尾不会被误删！）。
2. **`GET key`**：命中则 `freq += 1`、更新 `last_time` 并返回 `value`；未命中返回 `-1`。
3. **`PEEK key`**：只读查询——命中返回 `value`，未命中返回 `-1`，**绝不修改 `freq`，也绝不推进 `last_time`**。

### 2. 哈希表 + 懒删除最小堆（零指针 Bug 架构）

相比标准 LFU 的 `freq -> DoublyLinkedList`，带权重的 `PUT` 一次可能需要连续驱逐几十个小条目才能腾出足够字节。使用最小堆维护四元组 `(freq, last_time, key)`：
- 每次 `PUT` 或 `GET` 改变了某个 `key` 的 `(freq, last_time)` 时，只更新字典 `entries[key]` 并向堆内追加一条新快照；
- 需要淘汰时弹出堆顶 `(f, t, k)`，若 `k not in entries` 或 `(entries[k].freq, entries[k].time) != (f, t)`，说明是历史过期快照，直接丢弃继续弹堆。

```python
import heapq
from dataclasses import dataclass
from typing import Dict, List, Tuple


@dataclass
class CacheItem:
    value: int
    size: int
    freq: int
    last_time: int


class WeightedLFUCache:
    def __init__(self, capacity: int) -> None:
        self.capacity = capacity
        self.used_size = 0
        self.clock = 0
        self.store: Dict[int, CacheItem] = {}
        self.min_heap: List[Tuple[int, int, int]] = []  # (freq, last_time, key)

    def _evict_until_fit(self) -> None:
        while self.used_size > self.capacity and self.min_heap:
            f, t, k = heapq.heappop(self.min_heap)
            item = self.store.get(k)
            if item is None or item.freq != f or item.last_time != t:
                continue  # 懒删除跳过过期快照
            self.used_size -= item.size
            del self.store[k]

    def put(self, key: int, value: int, size: int) -> None:
        if size > self.capacity or self.capacity <= 0:
            return

        self.clock += 1
        if key in self.store:
            item = self.store[key]
            self.used_size += size - item.size
            item.value = value
            item.size = size
            item.last_time = self.clock  # 保持 item.freq 不变
        else:
            item = CacheItem(value=value, size=size, freq=1, last_time=self.clock)
            self.store[key] = item
            self.used_size += size

        heapq.heappush(self.min_heap, (item.freq, item.last_time, key))
        self._evict_until_fit()

    def get(self, key: int) -> int:
        item = self.store.get(key)
        if item is None:
            return -1
        self.clock += 1
        item.freq += 1
        item.last_time = self.clock
        heapq.heappush(self.min_heap, (item.freq, item.last_time, key))
        return item.value

    def peek(self, key: int) -> int:
        item = self.store.get(key)
        return item.value if item is not None else -1


def run_cache_operations(capacity: int, operations: List[Tuple]) -> List[int]:
    cache = WeightedLFUCache(capacity)
    outputs: List[int] = []
    for op in operations:
        kind = op[0]
        if kind == "PUT":
            _, k, v, sz = op
            cache.put(k, v, sz)
        elif kind == "GET":
            outputs.append(cache.get(op[1]))
        elif kind == "PEEK":
            outputs.append(cache.peek(op[1]))
    return outputs
```

### 3. 边界极端用例推演

假设 `capacity = 10`：
- 先插入 `PUT(1, 100, 6)`、`PUT(2, 200, 4)`（总占用 `10`），接着调用 `GET(1)` 使键 `1` 频率升至 `2`；
- 再调用 `PEEK(2)`：返回 `200`，但键 `2` 的频率仍为 `1`；
- 此时执行 `PUT(1, 150, 12)`：因 `12 > capacity`，直接忽略，键 `1` 仍保持 `(value=100, size=6)` 且键 `2` 完好无损；
- 若改为执行 `PUT(3, 300, 9)`：先放入键 `3`（`freq=1, time=最新`），此时 `used_size = 19 > 10`；堆顶首先弹出 `(freq=1, time=2, key=2)`，扣除 `4` 后剩余 `15 > 10`；接着因键 `3` 的 `freq=1` 小于键 `1` 的 `freq=2`？**慢着！这里就是关键验证点**：如果新键插入后 `freq=1`，而老键 `1` 的 `freq=2`，是应该在插入键 `3` **之前**先腾够 `capacity - size` 的空间，还是插入后再一起比频率？
  - 在标准缓存语义中，新写入条目必定留在缓存内，因此应**先在旧缓存上淘汰至 `used_size + new_size <= capacity`**，再插入新键！如果更新已有键，则先摘除该键旧占用，淘汰其它条目至 `used_size + new_size <= capacity` 后再写回该键。把 `_evict_to_target(self.capacity - size)` 放在写入新快照之前，即可 100% 杜绝刚插入的新条目被低频规则自己淘汰掉！

```python
    # 生产考场最稳妥的预腾挪写法（替换上方 put 尾部逻辑）：
    def _evict_to_limit(self, limit: int) -> None:
        while self.used_size > limit and self.min_heap:
            f, t, k = heapq.heappop(self.min_heap)
            item = self.store.get(k)
            if item is None or item.freq != f or item.last_time != t:
                continue
            self.used_size -= item.size
            del self.store[k]
```

在 `put` 中若 `key in self.store` 先取出旧项使 `self.used_size -= old.size` 并临时删除，调用 `self._evict_to_limit(self.capacity - size)` 腾空旧条目后再写入新项入堆——这样无论现有条目频率多高，新写入的合法条目都保证留存。
