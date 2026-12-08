---
slug: goldman-sachs-oa-prefix-distinct-cost-redundant-backup-guide
title: Goldman Sachs Engineering OA 真题解析：数组重排最小前缀不同代价与 24 小时冗余备份检测
date: 2026-10-30
topic: OA 笔试真题
focus: Goldman Sachs / HackerRank
readTime: 9 分钟
figure: /static/figures/goldman-sachs-oa-greedy-backup.svg
figureAlt: Goldman Sachs OA 频次分块贪心重排最小前缀不同数与 86400 秒三连备份滑动检测架构图
summary: 深度复盘高盛（Goldman Sachs）Engineering HackerRank OA 两道高频算法真题：利用邻项交换论证推导数组重排最小前缀不同元素累加代价的闭式公式，以及按文件分组排序后用固定步长三元组检测 86,400 秒冗余备份。
tldr1: Goldman Sachs Engineering OA（HackerRank 60–120 分钟）注重数学化简能力与 64 位整数/闭区间边界严谨性，代码越精炼越不容易在隐藏大数组上超时。
tldr2: 数组重排求所有前缀不同元素个数之和最小值时，同值元素必定连续成块且按出现频次 `f_1 >= f_2 >= ... >= f_k` 降序排列，最小总代价直接等于闭式和 `sum_{m=1..k} m * f_m`（无需真正重排构造原数组）。
tldr3: 冗余文件备份题中“连续 24 小时内存在 3 次及以上备份”为**闭区间 `<= 86400` 秒**，分组升序排序后只需检查相邻跨度为 2 的元素对 `t[i + 2] - t[i] <= 86400`，一旦命中立即 `break` 防重复计入。
---

## 一、Goldman Sachs Engineering OA 命题特点

高盛（Goldman Sachs）Software Engineering（Analyst / Associate / Summer Intern）在线测评通常在 HackerRank 平台发放，包含 2 道算法编程题（部分岗位加考数学概率选择或业务模型校验）。本次解析的两道高频真题分别检验**贪心交换论证（Exchange Argument）**与**时间窗口日志聚合**，均可在 15 分钟内写出 `O(N log N)` 满分代码。

| 题目 | 数学/算法本质 | 最优时间复杂度 | 常见丢分陷阱 |
| --- | --- | --- | --- |
| **Q1：Minimum Prefix Distinct Cost** | 相同元素聚块 + 按频次降序排列加权求和 | `O(N + K log K)` | 结果最大可达 `N(N+1)/2 ≈ 5 × 10^9`，在 C++/Java 中用 `int` 溢出 |
| **Q2：Redundant File Backups** | 哈希分桶 + 组内排序 + `i` 与 `i+2` 差值检测 | `O(N log N)` | 把 `<= 86400` 误写为 `< 86400`；同一文件多次触发时未及时跳出导致重复计数 |

## 二、第一题：重排数组最小化前缀不同元素总代价

### 1. 交换论证（Exchange Argument）严格证明

给定长度为 `n` 的整数数组 `arr`，对任意重排后的数组 `b[0 .. n-1]`，定义第 `i` 个前缀的不同元素个数为 `D(i) = |{b[0], ..., b[i]}|`，总代价为 `Cost(b) = sum_{i=0..n-1} D(i)`。求所有排列中 `Cost(b)` 的最小值。

我们从两个层面证明最优排列的结构：
1. **同值必聚块**：设共有 `k` 种不同元素，在排列 `b` 中第 `m` 个首次登场的新元素下标为 `pos_m`（`0 = pos_1 < pos_2 < ... < pos_k`）。第 `m` 种新元素会让从 `pos_m` 到 `n - 1` 的每一个前缀的 `D(i)` 都加 `1`，故总代价可改写为：
   `Cost(b) = sum_{m=1..k} (n - pos_m)`。
   要最小化 `Cost(b)`，等价于**最大化每个新元素首次登场的位置 `pos_m`**！这意味着在引入第 `m` 种新元素之前，必须把前 `m - 1` 种已登场元素的所有副本全部排完——即每种相同元素必须紧密聚合成连续块！
2. **高频块必前置**：设各不同元素的频次分别为 `f_1, f_2, ..., f_k`。在第 `m` 个块（长度为 `f_m`）内部的每一个位置上，前缀中恰好包含 `m` 种不同元素，因此第 `m` 个块对总代价的贡献恒为 `m * f_m`：

`MinCost = 1 * f_1 + 2 * f_2 + 3 * f_3 + ... + k * f_k`

根据排序不等式（Rearrangement Inequality），当正整数序列 `1 < 2 < ... < k` 与频次序列反序配对，即 **`f_1 >= f_2 >= ... >= f_k`** 时，内积取得全局严格最小值！

### 2. Python 与 C++64 位闭式实现

```python
from collections import Counter
from typing import List


def min_prefix_distinct_cost(arr: List[int]) -> int:
    if not arr:
        return 0

    freqs = sorted(Counter(arr).values(), reverse=True)
    return sum((rank + 1) * count for rank, count in enumerate(freqs))
```

若题面变体要求返回**具体达到最小代价的字典序最小重排数组**，只需按 `(-freq[val], val)` 排序并展开即可：

```python
def optimal_rearranged_array(arr: List[int]) -> List[int]:
    counts = Counter(arr)
    # 频次降序；频次相同时按数值升序保证确定性输出
    ordered_items = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    res: List[int] = []
    for val, cnt in ordered_items:
        res.extend([val] * cnt)
    return res
```

C++20 防 `int32` 溢出速写版（当 `n = 10^5` 且元素互不相同时，答案为 `10^5 × 100001 / 2 ≈ 5 × 10^9 > INT_MAX`）：

```cpp
#include <algorithm>
#include <unordered_map>
#include <vector>

long long minPrefixDistinctCost(const std::vector<int>& arr) {
    std::unordered_map<int, long long> cnt;
    cnt.reserve(arr.size());
    for (int x : arr) {
        ++cnt[x];
    }

    std::vector<long long> freqs;
    freqs.reserve(cnt.size());
    for (const auto& [_, f] : cnt) {
        freqs.push_back(f);
    }
    std::sort(freqs.begin(), freqs.end(), std::greater<long long>());

    long long total = 0;
    for (size_t i = 0; i < freqs.size(); ++i) {
        total += static_cast<long long>(i + 1) * freqs[i];
    }
    return total;
}
```

## 三、第二题：24 小时窗口冗余文件备份统计（Redundant File Backups）

### 滑动步长化简与边界处理

给定备份日志列表 `backups`（每项包含 `(file_name, timestamp_sec)`），若某个文件在**任意连续 24 小时（即 `86,400` 秒闭区间）内存在 `>= 3` 次备份**，则该文件记为冗余文件（Redundant File）。求冗余文件的去重总数。

为什么不需要写双指针 `while` 维护窗口大小？
因为单调性：如果在升序时间序列 `t[0] <= t[1] <= ... <= t[m-1]` 中存在某个包含至少 3 个元素的子区间极差 `<= 86400`，那么该子区间里的**前 3 个连续元素** `t[i], t[i+1], t[i+2]` 的极差 `t[i + 2] - t[i]` 也必然 `<= 86400`！因此只需定长跨度 `2` 线性扫描一遍即可。

```python
from collections import defaultdict
from typing import Dict, Iterable, List, Tuple

DAY_SECONDS = 86_400


def count_redundant_files(backups: Iterable[Tuple[str, int]]) -> int:
    buckets: Dict[str, List[int]] = defaultdict(list)
    for fname, ts in backups:
        buckets[fname].append(ts)

    redundant_cnt = 0
    for times in buckets.values():
        if len(times) < 3:
            continue
        times.sort()
        for i in range(len(times) - 2):
            if times[i + 2] - times[i] <= DAY_SECONDS:
                redundant_cnt += 1
                break  # 当前文件已确认冗余，立即跳出防止重复累加

    return redundant_cnt
```

### 考前提交前 30 秒核对点

1. **同一秒多次备份**：若某个文件在同一秒被备份了 3 次（如 `[100, 100, 100]`），`100 - 100 = 0 <= 86400`，属于合法冗余备份，切勿对时间戳做 `set()` 去重！
2. **恰好相差 86,400 秒**：如 `t = [0, 40000, 86400]`，`86400 - 0 == 86400`，题面“不超过 86,400 秒”包含端点，务必使用 `<=`。
