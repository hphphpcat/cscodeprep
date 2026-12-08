---
slug: hsbc-oa-cells-simulation-union-find-guide
title: HSBC OA 两道真题拆解：八个细胞状态周期优化与并查集团队实力计算
date: 2026-11-02
topic: OA 笔试真题
focus: HSBC / HackerRank
readTime: 9 分钟
figure: /static/figures/hsbc-oa-cells-union-find.svg
figureAlt: HSBC HackerRank OA 八个细胞状态周期优化与并查集团队实力计算架构图
summary: 深度复盘汇丰银行（HSBC）技术岗 OA 两道编程题：八个细胞按邻居异或规则同步演化的状态模拟及大 N 周期优化，以及基于并查集合并卡片配对关系并累加团队实力求最大值的随机组队游戏。
tldr1: HSBC OA 技术岗通常出 2 道基础数据结构题（数组模拟 + 并查集），难度不高，但考察「同步更新」与「合并关系的传递性」这两个基本功是否扎实。
tldr2: 八细胞状态题的演化规则是 `next[i] = left[i] XOR right[i]`（两端缺失邻居按 0 处理），即经典的「N 天后牢房」问题——对超大天数必须**用 2^8=256 状态周期检测把 N 对周期取模**，否则 `O(days)` 直接 TLE。
tldr3: 随机组队游戏只需标准 DSU（路径压缩 + 按大小合并）把卡片配对位置合并成连通分量，再按根累加实力值取最大；位置是 1-based，孤立位置自成队伍。
---

## 一、HSBC OA 双题画像与解题节奏

汇丰银行（HSBC）的技术岗位在线测评（HackerRank）相比量化机构温和许多，但依然会卡一批基本功不牢的候选人。本次两道题分别考察**同时更新（Simultaneous Update）的数组模拟**与**并查集的传递合并**，属于「简单但必须写对边界」的送分题，目标 20 分钟内双 AC。

| 题目 | 算法本质 | 最优复杂度 | 高频翻车点 |
| --- | --- | --- | --- |
| **Q1：Eight Cells State Change** | 同步数组模拟 + 周期检测 | `O(2^N)` 状态 / 均摊 `O(N)` | 原地更新污染当天状态；大天数不做周期优化 |
| **Q2：Random Team Game** | 并查集（DSU）+ 连通分量求和 | `O((N + M) α(N))` | 未处理孤立节点；根节点累加时用错父节点 |

## 二、Question 1：八个细胞的状态变化（Prison Cells 变体）

### 1. 演化规则推导

一排 8 个细胞，每天每个细胞按左右邻居状态更新：**若左右邻居状态相同（同 0 或同 1）则次日变 0，不同则次日变 1**；两端缺失的邻居视为 0。用 `left` 与 `right` 表示第 `i` 个细胞两侧邻居：
- `left == right`（`00` 或 `11`）→ `next[i] = 0`
- `left != right`（`01` 或 `10`）→ `next[i] = 1`

这恰好就是**异或（XOR）**：`next[i] = left[i] XOR right[i]`。边界处 `left[0] = 0`、`right[7] = 0`。

### 2. 同步更新 + 超大天数周期检测

对于一般 `days <= 10^5` 直接逐天模拟即可，但**必须用新数组承接结果**（不能原地改，否则「当天更新」会污染相邻细胞的判断）。而对 `days` 高达 `10^9` 的隐藏用例，8 个细胞只有 `2^8 = 256` 种状态，状态序列必然进入周期，采用「检测周期 + 取模」把复杂度降到与周期长度无关。

```python
from typing import List


def _next_state(cells: List[int]) -> List[int]:
    n = len(cells)
    nxt = [0] * n
    for i in range(n):
        left = cells[i - 1] if i > 0 else 0
        right = cells[i + 1] if i < n - 1 else 0
        nxt[i] = left ^ right
    return nxt


def cells_after_days(cells: List[int], days: int) -> List[int]:
    if days == 0:
        return cells

    n = len(cells)
    # 用位掩码压缩 8 个细胞为一个 0..255 的整数，便于哈希记录周期
    seen: dict[int, int] = {}
    state = cells
    for step in range(days):
        key = tuple(state)
        if key in seen:
            # 找到周期起点与长度
            cycle_start = seen[key]
            cycle_len = step - cycle_start
            remaining = (days - cycle_start) % cycle_len
            # 从周期起点再演化 remaining 次
            state = cells
            for _ in range(cycle_start + remaining):
                state = _next_state(state)
            return state
        seen[key] = step
        state = _next_state(state)

    return state
```

以 `cells = [1, 0, 0, 0, 0, 1, 0, 0]`、`days = 1` 为例：
- `i=0`：`left=0, right=cells[1]=0` → `0^0=0`
- `i=1`：`left=cells[0]=1, right=cells[2]=0` → `1^0=1`
- 依次类推，得到 `[0, 1, 0, 0, 1, 0, 1, 0]`。此即 LeetCode 957 的经典首轮结果，验证 XOR 推导正确。

> 更简洁的掩码写法：把 8 位编码为整数 `mask`，一轮演化等价于 `((mask << 1) ^ (mask >> 1)) & 0xFF`（注意首尾掩码边界即缺失邻居为 0），配合周期检测可在 5 行内完成。

## 三、Question 2：随机组队游戏（Random Team Game）

### 1. 传递闭包与并查集

`N` 个孩子按 1..N 站成一排，各有实力值 `X[i]`。给出 `M` 张卡片，每张卡片含两个位置 `(a, b)`，表示二者同队。同队关系具有**传递性**（`[1,4]` + `[4,3]` → `{1,3,4}` 同队）。未出现在任何卡片的孤立孩子自成队伍。求所有队伍实力总和的最大值。

这正是并查集的标准应用：`union(a, b)` 合并位置，随后按根节点累加实力值，最后取最大分量和。

```python
from typing import List, Tuple


class DSU:
    def __init__(self, n: int) -> None:
        self.parent = list(range(n))
        self.size = [1] * n

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return
        if self.size[ra] < self.size[rb]:
            ra, rb = rb, ra
        self.parent[rb] = ra
        self.size[ra] += self.size[rb]


def winning_team_power(
    num: int,
    strengths: List[int],
    pairs: List[Tuple[int, int]],
) -> int:
    # 位置 1-based，转 0-based
    dsu = DSU(num)
    for a, b in pairs:
        dsu.union(a - 1, b - 1)

    team_power = [0] * num
    for i, s in enumerate(strengths):
        team_power[dsu.find(i)] += s

    return max(team_power)
```

**自检要点**：
1. **位置基准**：卡片位置是 1-based，`union` 前务必 `-1`；否则会越界或错位合并。
2. **孤立节点**：`team_power` 初始化为 `[0]*num`，孤立孩子通过 `find(i)` 指向自身根，自然被计入，无需特殊处理。
3. **负实力值**：若题面允许负实力值，`max(team_power)` 仍是正确语义（取和最大队伍），但需确认「空队伍」是否参与比较——这里每个位置至少属于一个孩子，无空分量问题。

## 四、HSBC OA 备考要点

1. **Q1**：先确认「缺失邻居按 0」的边界；牢记同步更新（新旧数组分离）；看到 `days` 量级先想周期检测。
2. **Q2**：DSU 一定带路径压缩与按大小合并；根节点累加用 `find(i)` 而非 `parent[i]`（后者在未压缩时可能不是最终根）。
3. 两道题合计建议控制在 20 分钟内，把省下的时间用于反复核对输入输出格式（HSBC 常要求精确的空格/换行）。
