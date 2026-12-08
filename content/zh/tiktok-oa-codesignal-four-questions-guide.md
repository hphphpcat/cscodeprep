---
slug: tiktok-oa-codesignal-four-questions-guide
enSlug: tiktok-oa-codesignal-guide
title: TikTok 2026/2027 NG & Intern CodeSignal OA 四道高频题精讲：挂点诊断与 70 分钟满分策略
date: 2026-11-29
topic: OA 笔试真题
focus: TikTok / CodeSignal
readTime: 13 分钟
figure: /static/figures/tiktok-codesignal-oa-four-questions.svg
figureAlt: TikTok 2026/2027 CodeSignal OA 四道高频真题挂点诊断与 70 分钟时间分配架构图
summary: 从候选人高频挂点诊断与 CodeSignal GCA 600 分评分机制出发，完整拆解 TikTok 2026/2027 秋招与春招四道典型 OA 真题：滑动窗口波动阈值、循环数位等价对、二维重力连通块消除模拟，以及同余桶拼接整除计数 O(N) 实现。
tldr1: TikTok 北美 SDE / MLE 笔试严格执行「隐藏测试点通过率 + 代码变更轨迹」双筛：Q4 分值权重显著高于 Q3，切忌在 Q3 二维模拟上死磕超过 28 分钟，标准拿分顺序必须是 Q1 → Q2 → Q4 → Q3。
tldr2: 候选人在 Q2 循环移位配对最常挂在「前导零判定不一致」（如 `10` 右移变成 `01` 是否合法）以及 `O(N · D^2)` 暴力双循环超时；先为每个数字生成去重规范最小表示即可 `O(N · D)` 一次扫完。
tldr3: Q4 十进制拼接被 `K` 整除题（`concat(a[i], a[j]) % K == 0`）若写双重循环在 `N = 10^5` 下必 TLE；按位数长度 `L` 与余数建立 `freq[L][rem]` 哈希桶，再扣掉 `i == j` 的自配对贡献即可稳拿满分。
---

## 一、为什么刷过 400 道题仍会在 TikTok CodeSignal OA 卡在 480/600？

在 2026–2027 北美秋招与春招季，TikTok（含 San Jose、Seattle、New York 办公室的 Backend SDE、MLE 与 Infra 岗）普遍采用 **70 分钟 4 道题的 CodeSignal GCA / 定制题库**。我们在复盘上百场候选人实测记录时发现，绝大多数没进 VO 的同学并不是不会写算法，而是踩中了以下三个典型的**考场工程挂点**：

| 典型挂点类型 | 考场真实表现 | 直接扣分后果 | 满分修正动作 |
| --- | --- | --- | --- |
| **Q3 时间黑洞倒挂** | 在 Q3 重力下落/矩阵旋转上反复调下标耗掉 42 分钟 | Q4 只剩 8 分钟写暴力解，隐藏大用例全部 TLE，总分跌破 510 | 10 分钟内清完 Q1+Q2 后**直接跳做 Q4**，最后留 25 分钟稳推 Q3 |
| **Q2 前导零与重复自配对** | 循环移位把 `"100"` 移出 `"010"` 当成 `10` 与两位数配对 | 隐藏边界点卡 2–3 个 Case，痛失 60–80 分 | 严格限定相同十进制位数集合内移位，或对旋转集合先 `set` 去重 |
| **Q4 忘记扣除 `i == j`** | 哈希桶统计 `(a[i] * 10^L + a[j]) % K == 0` 时把自己和自己拼算了进去 | 样例恰好不触发自整除，提交后隐藏点全挂 | 累加完桶计数后，显式检查 `(x * 10^len(x) + x) % K == 0` 并减 1 |

---

## 二、Q1 & Q2：10 分钟零失误速通模板与边界自检

### 1. Q1 高频模型：连续三元组局部单调波动判定（Sliding Window Trend）

给定短视频实时播放量采样数组 `views`，对每个长度为 3 的连续窗口 `(views[i], views[i+1], views[i+2])`，若满足严格递增或严格递减且首尾差值绝对值不超过 `limit`，返回 `1`，否则返回 `0`。

- **面试官 / 评测机边界点**：当 `len(views) < 3` 时应立即返回空列表 `[]`；注意“严格单调”意味着相等元素（如 `[5, 5, 6]`）必须判 `0`。

```python
from typing import List


def detect_monotonic_windows(views: List[int], limit: int) -> List[int]:
    n = len(views)
    if n < 3:
        return []
    ans: List[int] = []
    for i in range(n - 2):
        a, b, c = views[i], views[i + 1], views[i + 2]
        strictly_mono = (a < b < c) or (a > b > c)
        within_limit = abs(c - a) <= limit
        ans.append(1 if (strictly_mono and within_limit) else 0)
    return ans
```

### 2. Q2 高频模型：同位数循环移位等价对计数（Cyclic Digit Shift Pairs）

给定正整数数组 `nums`，如果两个下标 `i < j` 满足：`nums[i]` 与 `nums[j]` 十进制位数完全相同，且将 `nums[i]` 的十进制字符串循环左移若干位（允许 0 位）可以得到 `nums[j]`（包括首位变为 `'0'` 的中间移位形态，但仅当目标数字本身位数一致时才可能相等），求满足条件的下标对总数。

- **挂点诊断**：不少同学对每对 `(i, j)` 做字符串拼接判断，复杂度 `O(N^2 · D)` 在 `N = 10^5` 时直接超时。正确做法是为每个数字字符串 `s` 计算**字典序最小的循环表示（Canonical Rotation）**：两个同长度字符串互为循环移位，当且仅当它们的字典序最小循环串完全一致。由于 `nums[i] <= 10^9`，位数 `D <= 10`，单个数求最小循环串仅需 `O(D^2)`，总复杂度 `O(N · D^2)` 不到 80ms 即可跑满全分。

```python
from collections import Counter
from typing import List


def count_cyclic_shift_pairs(nums: List[int]) -> int:
    canonical_counts: Counter[str] = Counter()
    total_pairs = 0

    for val in nums:
        s = str(val)
        d = len(s)
        doubled = s + s
        # 取所有长度为 d 的旋转串中的字典序最小者，天然携带长度区分且免疫重复旋转（如 "1212"）
        canon = min(doubled[k : k + d] for k in range(d))
        total_pairs += canonical_counts[canon]
        canonical_counts[canon] += 1

    return total_pairs
```

---

## 三、Q4 优先抢分：十进制拼接整除计数（Concatenation Modulo K）

### 题意与复杂度陷阱

给定正整数数组 `a`（`1 <= len(a) <= 10^5`，`1 <= a[i] <= 10^9`）与正整数 `k`（`1 <= k <= 10^5`），统计有多少个有序下标对 `(i, j)`（要求 `i != j`）使得将 `a[i]` 与 `a[j]` 首尾十进制拼接后的整数 `int(str(a[i]) + str(a[j]))` 能被 `k` 整除。

### 数学归约与 `O(10 · N)` 哈希桶解法

设 `a[j]` 的十进制位数为 `L`（`1 <= L <= 10`），则拼接值等价于：

`(a[i] * 10^L + a[j]) mod k == 0`  ⇔  `(a[i] * 10^L) mod k == (-a[j]) mod k`

由于 `L` 只有 `1..10` 十种取值：
1. 预处理 `pow10[L] = (10 ** L) % k`（`L = 1..10`）；
2. 第一遍扫描数组，按 `(位数 L, a[j] % k)` 存入二维频次表 `bucket[L][rem]`；
3. 第二遍枚举每个 `a[i]`，对 `L = 1..10` 计算所需的右半余数 `need = (-a[i] * pow10[L]) % k`，累加 `bucket[L][need]`；
4. **关键防挂步**：若 `i == j` 自身拼接 `(a[i] * pow10[len(a[i])] + a[i]) % k == 0`，从答案中减 1。

```python
from collections import defaultdict
from typing import Dict, List


def count_divisible_concatenations(a: List[int], k: int) -> int:
    pow10 = [1] * 11
    for length in range(1, 11):
        pow10[length] = (pow10[length - 1] * 10) % k

    # bucket[L][rem] 记录位数为 L 且模 k 余 rem 的元素个数
    bucket: List[Dict[int, int]] = [defaultdict(int) for _ in range(11)]
    lengths = [0] * len(a)

    for idx, val in enumerate(a):
        s_len = len(str(val))
        lengths[idx] = s_len
        bucket[s_len][val % k] += 1

    ans = 0
    for idx, val in enumerate(a):
        rem_left = val % k
        for r_len in range(1, 11):
            if not bucket[r_len]:
                continue
            need = (-rem_left * pow10[r_len]) % k
            ans += bucket[r_len].get(need, 0)

        # 扣除 i == j 的自配对情况
        self_len = lengths[idx]
        if (rem_left * pow10[self_len] + rem_left) % k == 0:
            ans -= 1

    return ans
```

---

## 四、Q3 稳健收官：连通重力下落与障碍物阻挡模拟（Connected Gravity Drop）

### 为什么 Q3 最容易写崩？

CodeSignal 的 Q3 通常不考高级数据结构，而是考**包含 `'*'` 固定障碍物与 `'#'` 刚体连通块的整体下落模拟**：所有 `'#'` 格构成一个整体连接件，向下整体平移直到任意一个 `'#'` 触底或正下方紧邻 `'*'` 障碍格为止，求最终静止棋盘（或为使连接件触底最少需要清除多少个 `'*'` 障碍物）。

### 候选人最常写错的误区与正确拆解

- **致命误区**：按列独立统计每个 `'#'` 下方的空格数——忽略了刚体是**整体同步平移**的，整体最大下落步数 `drop_dist` 取决于**所有列中最先撞到地板或下方障碍物的那一格**。
- **两类高频变体统一模板**：
  1. **不消除障碍物求最终棋盘**：对每一列找出该列最底部……不对！注意如果同一列存在“上方是 `'#'`、中间隔着 `'*'`、下方还有 `'#'`”的凹形结构，**每一个 `'#'` 像素都可能被它正下方最近的 `'*'` 挡住**。因此只需对**每一个 `'#'` 坐标 `(r, c)`**，找同列中 `r' > r` 的首个 `'*'` 行号（若无则为总行数 `R`），所有 `'#'` 的 `min(first_obstacle_below(r, c) - r - 1)` 就是刚体整体下落距离 `D`。
  2. **求让刚体触底最少需炸掉多少个 `'*'`**：刚体触底时的整体下移量固定为 `shift = (R - 1) - max_row_of_figure`。此时刚体每个原像素 `(r, c)` 在下落路径 `[r + 1, r + shift]` 扫过的全部 `'*'` 坐标集合的去重大小，即为最少清除障碍数！

```python
from typing import List, Set, Tuple


def min_obstacles_to_reach_bottom(board: List[List[str]]) -> int:
    rows = len(board)
    cols = len(board[0])
    figure_cells: List[Tuple[int, int]] = []
    max_fig_row = -1

    for r in range(rows):
        for c in range(cols):
            if board[r][c] == "#":
                figure_cells.append((r, c))
                if r > max_fig_row:
                    max_fig_row = r

    if max_fig_row == -1 or max_fig_row == rows - 1:
        return 0

    shift = (rows - 1) - max_fig_row
    # 预处理每一列的障碍物行坐标，或直接标记被扫过的障碍格（去重防止同列多个 '#' 重复统计同一颗 '*'）
    crushed_obstacles: Set[Tuple[int, int]] = set()
    for r, c in figure_cells:
        limit_r = min(rows - 1, r + shift)
        for nr in range(r + 1, limit_r + 1):
            if board[nr][c] == "*":
                crushed_obstacles.add((nr, c))

    return len(crushed_obstacles)
```

> **考前 5 分钟自检清单**：提交前务必手动构造 3 组极端输入——① `nums` 含单元素与全相等元素；② 矩阵只有 1 行或连接件初始已在底行；③ C++/Java 选手检查 `a[i] * pow10` 是否使用了 `long long` / `long` 避免 32 位有符号溢出。
