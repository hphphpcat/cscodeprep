---
slug: hrt-codesignal-oa-diagonal-pattern-interval-merge-guide
title: HRT CodeSignal OA 四题满分复盘：交叉相乘防精度漂移、对角线 1-2-0 匹配与 64 位区间动态合并
date: 2026-10-31
topic: OA 笔试真题
focus: HRT / CodeSignal
readTime: 11 分钟
figure: /static/figures/hrt-codesignal-oa-intervals.svg
figureAlt: Hudson River Trading CodeSignal OA 四题时间分配与 64 位不相交区间动态合并架构图
summary: 逐题拆解量化巨头 Hudson River Trading（HRT）70 分钟 CodeSignal 四道真题：分数交叉相乘精确比大小、小鸟交替方向筑巢双指针模拟、矩阵对角线 1-2-0-2-0 边界终止匹配，以及 10^18 字节流动态区间合并。
tldr1: HRT 的 CodeSignal 70 分钟 4 题测评容错率极低（通常需 4 题全 AC 且耗时领先才能进电面），前两题务必压缩在 10 分钟内完成，给 Q4 动态区间合并留足 25 分钟。
tldr2: Q3 最致命的读题陷阱是模式序列为 `1, 2, 0, 2, 0, 2, 0...`（仅首项为 `1`，后续无限 `2, 0` 交替，而非 `1, 2, 0` 三元循环），且只有**落在矩阵四条边界上的格子**才能结算有效长度。
tldr3: Q4 字节下标高达 `10^18`，必须用有序不相交闭区间集合（C++ `std::map` 或 Python `bisect` 双数组）做增量吞并，均摊 `O(Q log Q)` 实时输出唯一字节总数。
---

## 一、HRT CodeSignal 70 分钟四题全局节奏

Hudson River Trading（HRT）Algo Developer 与 Core SWE 岗位的初筛普遍采用 CodeSignal GCA 四题卷。量化机构对分数线的卡控远严于普通互联网公司：不仅要求隐藏测试点全绿，连提交速度都会折算进综合评分。下面按考场实战顺序给出全套零失误代码。

| 题号 | 核心考点 | 建议用时 | 常见翻车原因 |
| --- | --- | --- | --- |
| **Q1：Best Rating-to-Price** | 分数精确比较与最小下标平局 | 3 分钟 | 用 `float` 除法在大整数下发生精度粘连 |
| **Q2：Bird Nest Sticks** | 左右双指针交替搜索与累计终止 | 7 分钟 | 单侧木棍耗尽后数组越界，或忘记将已拾取位置清零 |
| **Q3：Diagonal 1-2-0 Pattern** | 四对角方向枚举 + 边界落点判定 | 22 分钟 | 把 `1,2,0,2,0...` 误写成 `i % 3`；中途非边界位置提前更新了最大值 |
| **Q4：Unique Transmitted Bytes** | `64-bit` 动态闭区间插入与长度增量维护 | 25 分钟 | 开哈希集合逐字节存爆内存；每次插入后 `O(Q)` 全表重扫退化成 `O(Q^2)` |

## 二、Q1 & Q2 极速满分代码（10 分钟内清场）

### 1. 第一题：最高性价比商品下标（交叉相乘零浮点误差）

给定正整数数组 `prices` 与 `ratings`，返回 `ratings[i] / prices[i]` 最大的最小下标 `i`。比较 `r_i / p_i > best_r / best_p` 等价于比较整数乘积 `r_i * best_p > best_r * p_i`，严格大于号 `>` 自动保证比值相等时保留更小的下标。

```python
from typing import List


def best_value_item(prices: List[int], ratings: List[int]) -> int:
    best_idx = 0
    for i in range(1, len(prices)):
        if ratings[i] * prices[best_idx] > ratings[best_idx] * prices[i]:
            best_idx = i
    return best_idx
```

### 2. 第二题：小鸟交替方向拾木棍筑巢（Bird Nest Simulation）

数组 `forest` 中正整数代表木棍长度，`0` 代表空位，初始位置 `pos` 保证为 `0`。小鸟先向右找第一根木棍取回，再向左找第一根木棍取回，左右严格交替，直到累计木棍长度 `>= 100`（或两侧木棍全部取尽）停止，返回所有被取走木棍的原下标列表。

因为每次都是从同一个固定鸟巢位置 `pos` 出发向左右寻找**最近未取走的木棍**，右侧指针 `r_ptr` 只增不减、左侧指针 `l_ptr` 只减不增，双指针总时间复杂度仅为 `O(N)`！

```python
from typing import List


def build_bird_nest(forest: List[int], pos: int, target: int = 100) -> List[int]:
    n = len(forest)
    r_ptr = pos + 1
    l_ptr = pos - 1
    go_right = True
    total_len = 0
    picked_indices: List[int] = []

    while total_len < target:
        if go_right:
            while r_ptr < n and forest[r_ptr] == 0:
                r_ptr += 1
            if r_ptr < n:
                total_len += forest[r_ptr]
                picked_indices.append(r_ptr)
                r_ptr += 1
        else:
            while l_ptr >= 0 and forest[l_ptr] == 0:
                l_ptr -= 1
            if l_ptr >= 0:
                total_len += forest[l_ptr]
                picked_indices.append(l_ptr)
                l_ptr -= 1

        if r_ptr >= n and l_ptr < 0:
            break
        go_right = not go_right

    return picked_indices
```

## 三、Q3 矩阵模拟：最长对角线模式匹配（1, 2, 0, 2, 0...）

### 审题双保险：序列通项与边界终止约束

给定元素仅含 `{0, 1, 2}` 的矩阵 `matrix`，沿四个对角方向 `(-1,-1), (-1,1), (1,-1), (1,1)` 寻找匹配目标序列的最长连续对角线段，且**终点必须位于矩阵最外圈边界上**（即 `r == 0` 或 `r == R-1` 或 `c == 0` 或 `c == C-1`）。

请把下面两条规则刻在草稿纸上：
1. **通项公式**：步数索引 `step = 0` 时期望值为 `1`；当 `step >= 1` 时，奇数步（`1, 3, 5...`）期望值为 `2`，偶数步（`2, 4, 6...`）期望值为 `0`。
2. **仅在边界更新答案**：一条匹配了 `1 -> 2 -> 0 -> 2` 却在矩阵内部断掉的对角线**不能按长度 4 计分**！只有在延伸过程中某个匹配格恰好踩在矩阵四条边上时，才能用 `step + 1` 刷新 `ans`（注：一旦踩到矩阵边界，下一步沿着对角方向必然越界，除非起点本身就在边界上还可以往内走——注意起点在边界时，`step = 0` 本身就是一个长度为 `1` 的合法边界终点，而往内走最终若没能抵达另一侧边界，中间段不刷新 `ans`）。

```python
from typing import List


def longest_diagonal_pattern(matrix: List[List[int]]) -> int:
    if not matrix or not matrix[0]:
        return 0

    rows, cols = len(matrix), len(matrix[0])
    dirs = ((-1, -1), (-1, 1), (1, -1), (1, 1))
    best = 0

    def expected_val(step: int) -> int:
        if step == 0:
            return 1
        return 2 if (step & 1) == 1 else 0

    def is_border(r: int, c: int) -> bool:
        return r == 0 or r == rows - 1 or c == 0 or c == cols - 1

    for sr in range(rows):
        for sc in range(cols):
            if matrix[sr][sc] != 1:
                continue
            for dr, dc in dirs:
                r, c = sr, sc
                step = 0
                while 0 <= r < rows and 0 <= c < cols and matrix[r][c] == expected_val(step):
                    if is_border(r, c):
                        if step + 1 > best:
                            best = step + 1
                    r += dr
                    c += dc
                    step += 1

    return best
```

## 四、Q4 压轴硬仗：64 位字节区间流实时去重统计

### 均摊 `O(Q log Q)` 动态不相交区间树

文件分片依次到达，第 `i` 个分片 `segments[i] = [start, end]` 表示闭区间 `[start, end]` 的字节已送达（`1 <= start <= end <= 10^18`）。每收到一个分片，立即追加输出当前累计收到的**唯一字节总数**。

设我们始终维护按左端点严格升序、彼此互不重叠（甚至可将紧邻的 `[1, 3]` 与 `[4, 6]` 一并合并为 `[1, 6]`）的区间组 `(starts, ends)`，以及当前总覆盖长度 `covered_bytes`：
- 当新闭区间 `[L, R]` 到来时，利用二分查找定位第一个满足 `ends[idx] >= L - 1` 的区间下标 `idx`；
- 向右扫描所有满足 `starts[j] <= R + 1` 的旧区间 `[starts[j], ends[j]]`：
  - 将 `covered_bytes` 减去这些被吞并旧区间的长度 `ends[j] - starts[j] + 1`；
  - 同步扩张 `L = min(L, starts[j])`、`R = max(R, ends[j])`；
- 将 `[idx : j]` 这批旧区间一次性切片替换为单个合并后的 `[L, R]`，并令 `covered_bytes += R - L + 1`。

下面同时给出 **Python `bisect` 版**与 **HRT 最推荐的 C++ `std::map` 平衡树版**（严格 `O(Q log Q)` 复杂度上限）：

```python
import bisect
from typing import List


def unique_bytes_after_segments(segments: List[List[int]]) -> List[int]:
    starts: List[int] = []
    ends: List[int] = []
    covered = 0
    result: List[int] = []

    for l_raw, r_raw in segments:
        left, right = l_raw, r_raw
        # 找到第一个右端点 >= left - 1 的区间
        idx = bisect.bisect_left(ends, left - 1)
        j = idx
        removed_len = 0

        while j < len(starts) and starts[j] <= right + 1:
            if starts[j] < left:
                left = starts[j]
            if ends[j] > right:
                right = ends[j]
            removed_len += ends[j] - starts[j] + 1
            j += 1

        starts[idx:j] = [left]
        ends[idx:j] = [right]
        covered += (right - left + 1) - removed_len
        result.append(covered)

    return result
```

C++20 `std::map` 严格 `O(Q log Q)` 生产模板（彻底免疫极端逆序插入下的 `vector` 搬移开销）：

```cpp
#include <algorithm>
#include <map>
#include <vector>

std::vector<long long> uniqueBytesAfterSegments(
    const std::vector<std::vector<long long>>& segments
) {
    std::map<long long, long long> intervals; // left -> right (closed)
    long long covered = 0;
    std::vector<long long> out;
    out.reserve(segments.size());

    for (const auto& seg : segments) {
        long long L = seg[0], R = seg[1];
        auto it = intervals.upper_bound(L);
        if (it != intervals.begin()) {
            auto prev = std::prev(it);
            if (prev->second >= L - 1) {
                it = prev;
            }
        }

        while (it != intervals.end() && it->first <= R + 1) {
            L = std::min(L, it->first);
            R = std::max(R, it->second);
            covered -= (it->second - it->first + 1);
            it = intervals.erase(it);
        }

        intervals.emplace(L, R);
        covered += (R - L + 1);
        out.push_back(covered);
    }
    return out;
}
```

> 关键溢出提醒：若某道变体中 `R` 可取到 `LLONG_MAX`，做相邻合并判断 `it->first <= R + 1` 时请改写为 `it->first - 1 <= R`，避免 `R + 1` 有符号溢出。
