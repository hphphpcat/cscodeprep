---
slug: visa-codesignal-oa-four-questions-number-reversal-guide
title: Visa New Grad CodeSignal OA 四题全解：Y 形矩阵枚举、传送门环检测与数字反转代数不变量
date: 2026-11-18
topic: OA 笔试真题
focus: Visa / CodeSignal
readTime: 10 分钟
figure: /static/figures/visa-codesignal-oa-four-questions.svg
figureAlt: Visa CodeSignal OA 四道真题 Y 形矩阵、传送门状态环检测与 flip 代数移项哈希架构图
summary: 完整复盘 Visa 北美 New Grad SWE 70 分钟 CodeSignal 四道编程真题：奇数阶 Y 形矩阵 6 排列最少涂改、成绩字典序复合排序、带传送门网格行走死路与无限环区分，以及将 a + flip(b) = b + flip(a) 化归为 O(N) 哈希统计的压轴解法。
tldr1: Visa SWE OA 采用 CodeSignal 公共评测体系（与 Capital One、Uber、TikTok 同源题库），登录后直接在 Assessment 面板开考，目标是在 45 分钟内稳拿满分 600/850。
tldr2: Q3 网格传送门（Grid Portals）必须区分**阻断死路（返回 `-1`）**与**传送死循环（返回 `-2`）**：由于每格行走规则（优先向右、受阻向下、踩门必传）完全确定，整张图是出度至多为 1 的函数图，再次踏入已访问格即严格等价于进入无限环。
tldr3: Q4 数字反转等式 `nums[i] + flip(nums[j]) == nums[j] + flip(nums[i])` 千万不能 `O(N^2)` 暴力配对，移项得不变量 `x - flip(x)`，哈希频次计数 `c * (c + 1) // 2` 即可 `O(N)` 秒杀（含 `i == j` 自配对）。
---

## 一、Visa CodeSignal 70 分钟四题通关地图

Visa 北美校园招聘与社招初高级 SDE 在线笔试普遍使用 CodeSignal 70 分钟四题标准卷。前三题考察二维坐标推导、字符串清洗排序与确定性状态机模拟；第四题则是典型的**等式移项分离变量（Algebraic Variable Separation）**高频原题。

| 题号 | 题目名称 | 最优时间复杂度 | 易错边界提醒 |
| --- | --- | --- | --- |
| **Q1** | **Y-Shaped Matrix** | `O(N^2)` | `n` 为奇数，中心点 `(mid, mid)` 切勿在三条线段里重复计分 |
| **Q2** | **Score Ranking** | `O(N log N)` | 冒号两侧多余空白需 `strip()`；分数降序、同分姓名 ASCII 升序 |
| **Q3** | **Grid Portals** | `O(N · M)` | 传送落地后若该落点本身也是另一扇门起点或紧邻障碍，需统一状态循环判定 |
| **Q4** | **Number Reversal Pairs** | `O(N · log10(Max))` | 看清题面是 `i <= j`（含自身对 `c*(c+1)//2`）还是 `i < j`（`c*(c-1)//2`） |

## 二、Q1 & Q2 稳拿满分模板

### 1. Question 1：奇数阶 Y 形矩阵最少修改次数（Y-Shaped Matrix）

给定 `n × n` 矩阵（`n >= 3` 且 `n` 为奇数），元素取值仅限 `{0, 1, 2}`。定义 **Y 形前景区域**由三部分并集构成（设 `mid = n // 2`）：
- 左上主对角线半段：`r == c` 且 `r <= mid`；
- 右上副对角线半段：`r + c == n - 1` 且 `r <= mid`；
- 中心到底部竖线：`c == mid` 且 `r >= mid`。

需要挑选两个**互不相同**的值 `y_val != bg_val`（选自 `{0, 1, 2}`，共 `3 × 2 = 6` 种有序对），将 Y 形前景全部改为 `y_val`、其余背景全部改为 `bg_val`，返回最小修改格子数。

```python
from typing import List


def min_edits_to_y_matrix(grid: List[List[int]]) -> int:
    n = len(grid)
    mid = n // 2
    y_freq = [0, 0, 0]
    bg_freq = [0, 0, 0]
    y_total = 0
    bg_total = 0

    for r in range(n):
        for c in range(n):
            in_y = (
                (r <= mid and (r == c or r + c == n - 1))
                or (r >= mid and c == mid)
            )
            val = grid[r][c]
            if in_y:
                y_freq[val] += 1
                y_total += 1
            else:
                bg_freq[val] += 1
                bg_total += 1

    best_changes = n * n
    for y_val in range(3):
        for bg_val in range(3):
            if y_val == bg_val:
                continue
            changes = (y_total - y_freq[y_val]) + (bg_total - bg_freq[bg_val])
            if changes < best_changes:
                best_changes = changes

    return best_changes
```

直接先统计前景与背景各自的 `{0, 1, 2}` 频次，6 次常数比较即可得出最优解，甚至无需在每种组合里重扫矩阵！

### 2. Question 2：成绩解析与双关键字排序（Score Ranking）

给定形如 `"Alice: 95"` 的字符串数组，按分数从高到低排序，同分按姓名字典序升序返回名字列表。用 `partition(":")` 比 `split(":")` 更安全（即使名字异常含分隔符也能精准切分首冒号），配合 `float`/`int` 自适应解析。

```python
from typing import List


def rank_students(records: List[str]) -> List[str]:
    if not records:
        return []

    parsed: list[tuple[float, str]] = []
    for line in records:
        name_raw, _, grade_raw = line.partition(":")
        name = name_raw.strip()
        grade = float(grade_raw.strip())
        parsed.append((-grade, name))

    parsed.sort()
    return [name for _, name in parsed]
```

## 三、Question 3：传送门网格确定性漫步与环检测（Grid Portals）

### 状态转移语义与 `-1` / `-2` 判据

在 `n × m` 网格中，从 `(0, 0)` 前往 `(n - 1, m - 1)`：
- **行走优先级**：若右侧格 `(r, c + 1)` 在界内且非障碍，向右走一步；否则若下方格 `(r + 1, c)` 在界内且非障碍，向下走一步；若右、下均不可通且未在终点，判定为死路返回 **`-1`**。
- **传送门触发**：若踏入某个传送门入口 `(r, c) in portal_map`，立即瞬移至其绑定出口 `(tr, tc)`（注意核对题面样例中传送本身是否计 `1` 步——常见版本中“移动进入入口计 1 步，传送本身瞬发不额外加步”或“传送动作单算 1 步”，下方代码通过 `portal_cost` 参数一键对齐样例）。
- **无限环判定**：由于在任意坐标 `(r, c)` 处的下一步决策是 **100% 唯一确定**的（不存在分支选择），只要在到达终点前再次回到之前已经处于“准备出发决策”状态的同一坐标 `(r, c)`（或者单轮连环传送陷入门对门死循环），后续轨迹必然无限重复，立即返回 **`-2`**！

```python
from typing import Dict, List, Set, Tuple


def walk_grid_with_portals(
    n: int,
    m: int,
    obstacles: List[Tuple[int, int]],
    portals: Dict[Tuple[int, int], Tuple[int, int]],
    portal_step_cost: int = 0,
) -> int:
    blocked: Set[Tuple[int, int]] = set(obstacles)
    target = (n - 1, m - 1)
    cur = (0, 0)
    steps = 0
    visited_departures: Set[Tuple[int, int]] = set()

    while cur != target:
        # 处理可能的连续传送门及门间死循环
        seen_in_teleport: Set[Tuple[int, int]] = set()
        while cur in portals and cur != target:
            if cur in seen_in_teleport:
                return -2
            seen_in_teleport.add(cur)
            cur = portals[cur]
            steps += portal_step_cost

        if cur == target:
            return steps

        if cur in visited_departures:
            return -2
        visited_departures.add(cur)

        r, c = cur
        right_cell = (r, c + 1)
        down_cell = (r + 1, c)

        if c + 1 < m and right_cell not in blocked:
            cur = right_cell
            steps += 1
        elif r + 1 < n and down_cell not in blocked:
            cur = down_cell
            steps += 1
        else:
            return -1

    return steps
```

> 调参秒招：题面示例若给出 `n=3, m=4` 的步数为 `9`，拿该样例代入跑一下即可立刻确认当前题库批次的 `portal_step_cost` 是 `0` 还是 `1`。

## 四、Question 4：数字反转配对统计（Number Reversal `O(N)` 移项哈希）

### 等式变形一步破局

定义 `flip(x)` 为将非负整数 `x` 十进制数位反转并去除前导零后的整数（例如 `flip(2050) = 502`，`flip(800) = 8`）。给定长度可达 `10^5` 的数组 `nums`，统计满足 `0 <= i <= j < len(nums)` 且：

`nums[i] + flip(nums[j]) == nums[j] + flip(nums[i])`

的下标对 `(i, j)` 总数。

将含 `i` 的项移到等号左边、含 `j` 的项移到等号右边：

`nums[i] - flip(nums[i]) == nums[j] - flip(nums[j])`

令特征值 `sig(x) = x - flip(x)`。原条件完全等价于 `sig(nums[i]) == sig(nums[j])`！若某个特征值共出现了 `cnt` 次：
- 当 `i == j` 时，共有 `cnt` 对自身配对（显然 `x + flip(x) == x + flip(x)` 恒成立）；
- 当 `i < j` 时，共有 `cnt * (cnt - 1) // 2` 对跨下标配对；
- 两者合并（`i <= j`）总贡献恰为 **`cnt * (cnt + 1) // 2`**！

```python
from collections import Counter
from typing import List


def flip_int(x: int) -> int:
    rev = 0
    while x > 0:
        rev = rev * 10 + (x % 10)
        x //= 10
    return rev


def count_reversal_pairs(nums: List[int], include_self_pairs: bool = True) -> int:
    diff_counts: Counter[int] = Counter()
    for val in nums:
        diff_counts[val - flip_int(val)] += 1

    total_pairs = 0
    for cnt in diff_counts.values():
        if include_self_pairs:
            total_pairs += cnt * (cnt + 1) // 2
        else:
            total_pairs += cnt * (cnt - 1) // 2
    return total_pairs
```

用纯整数算术 `while x > 0` 计算 `flip_int` 比转字符串切片快约 2.5 倍，且在 `x == 0` 时自然返回 `0`（避免字符串 `lstrip("0")` 变空串导致 `int("")` 报错的经典大坑！）。
