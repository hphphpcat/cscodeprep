---
slug: ebay-codesignal-oa-four-questions-guide
title: eBay CodeSignal OA 四道真题完整拆解：从网格图形放置到数轴相邻同色增量维护
date: 2026-10-27
topic: OA 笔试真题
focus: eBay / CodeSignal
readTime: 10 分钟
figure: /static/figures/ebay-codesignal-oa.svg
figureAlt: eBay CodeSignal GCA 四道编程题时间分配与增量维护架构图
summary: 深度复盘 eBay 近期 CodeSignal OA（GCA 四题制）真题：涵盖 Pivot 严格大小统计、首尾元音单词内部反转、五种固定方块左上优先放置模拟，以及数轴动态染色同色相邻对的 O(1) 增量更新实现。
tldr1: eBay 在线笔试采用标准 CodeSignal 4 题结构（70 分钟），核心策略是 12 分钟内秒杀 Q1/Q2，优先拿下代码更短、分值更高的 Q4，最后回头攻克模拟细节多的 Q3。
tldr2: Q3 网格放置俄罗斯方块（A–E 固定朝向）不要手写冗长分支，直接把每种方块编码为相对坐标偏移列表 `(dr, dc)`，按行优先扫描首个全 0 合法锚点即可零失误 AC。
tldr3: Q4 数轴覆盖染色切忌每次查询 `O(N)` 重扫全轴，只需在改色前后对 `coord - 1` 与 `coord + 1` 做先减旧贡献、再加新贡献的 `O(1)` 差分维护。
---

## 一、eBay CodeSignal OA 考核结构与 70 分钟抢分策略

eBay 北美 SDE（含 New Grad、Intern 与社招初高级岗位）在线笔试长期依托 **CodeSignal General Coding Assessment（GCA）** 风格题库，单场限时 70 分钟完成 4 道题。很多刷过几百道题的候选人依然拿不到满分，根本原因不是算法不会，而是**时间分配倒挂——在 Q3 二维大模拟上耗掉 40 分钟，导致思维量并不难的 Q4 来不及提交**。

| 题号 | 典型考点模型 | 目标耗时 | 高频丢分陷阱 |
| --- | --- | --- | --- |
| **Q1** | 数组遍历与 Pivot 严格比较 | 3–4 分钟 | 漏看“等于 `pivot` 的元素不计入任何一侧” |
| **Q2** | 字符串首尾元音判定与中间子串反转 | 6–8 分钟 | 大小写混排漏判、长度为 1 或 2 的短词切片越界 |
| **Q3** | `n × m` 网格五种固定形状左上角优先放置 | 25–28 分钟 | 形状坐标抄错、行列扫描顺序颠倒、边界越界 |
| **Q4** | 数轴覆盖染色 + 相邻同色坐标对实时统计 | 18–22 分钟 | 每次查询暴力全扫触发 `O(N · Q)` 超时、同色覆盖重复计数 |

> 实战建议：进入考试先把 Q1、Q2 一遍跑通隐藏测试，**直接跳到 Q4 写完 `O(1)` 增量维护拿稳高权重分**，留出充裕的 25 分钟安心调试 Q3 的五种形状偏移表。

## 二、Q1 & Q2 快速满分实现：零失误模板

### 1. 第一题：数组与基准值严格比较（Pivot Comparison）

给定整数数组 `numbers` 与基准整数 `pivot`，统计严格大于 `pivot` 的元素个数 `greater_cnt` 和严格小于 `pivot` 的元素个数 `less_cnt`：
- 若 `greater_cnt > less_cnt` 返回 `"greater"`；
- 若 `greater_cnt < less_cnt` 返回 `"smaller"`；
- 若两者相等返回 `"tie"`（注意等于 `pivot` 的元素直接忽略）。

```python
from typing import List


def compare_with_pivot(numbers: List[int], pivot: int) -> str:
    greater_cnt = 0
    less_cnt = 0
    for val in numbers:
        if val > pivot:
            greater_cnt += 1
        elif val < pivot:
            less_cnt += 1

    if greater_cnt > less_cnt:
        return "greater"
    if greater_cnt < less_cnt:
        return "smaller"
    return "tie"
```

### 2. 第二题：首尾元音单词内部反转（Text Analysis）

给定单词数组 `text`，若某个单词的首字符与末字符均为元音字母（`a, e, i, o, u`，不区分大小写），则**保留首尾两个字符原位不变，仅将中间子串反转**；否则保持原样。

这里最容易踩坑的边界是单字符词（如 `"A"`）和双字符词（如 `"AE"`）：当 `len(word) <= 2` 时中间子串为空，反转后依然是原词，代码必须兼容 `len(word) < 3` 而不产生重复拼接（例如单字符 `"A"` 千万不能写成 `w[0] + w[-1]` 变成 `"AA"`）。

```python
from typing import List

VOWELS = set("aeiouAEIOU")


def transform_vowel_words(text: List[str]) -> List[str]:
    res: List[str] = []
    for word in text:
        if len(word) >= 3 and word[0] in VOWELS and word[-1] in VOWELS:
            res.append(word[0] + word[1:-1][::-1] + word[-1])
        else:
            res.append(word)
    return res
```

时间复杂度为 `O(N · L)`（其中 `L` 为单词最大长度），远优于题面允许的 `O(N · L^2)` 上限。

## 三、Q3 深度拆解：二维网格图形放置（Grid Figure Placement）

### 题意提炼与建模技巧

给定 `n × m` 初始全 `0` 矩阵，以及由 `'A'`–`'E'` 组成的序列 `figures`。每种字母代表一种固定朝向的方块（不可旋转、不可与已有非零格子重叠）：
- **A**：`1 × 1` 单格；
- **B**：`1 × 3` 水平三连格；
- **C**：`2 × 2` 正方形四格；
- **D**：`3 × 2` 左竖三格 + 中间行右凸一格（`T` 形侧放：`[(0,0), (1,0), (1,1), (2,0)]`）；
- **E**：`2 × 3` 上中一格 + 下排三连格（正置 `┴` 形：`[(0,1), (1,0), (1,1), (1,2)]`）。

按 `figures` 顺序依次放置，第 `k` 个图形（`1`-indexed）用数字 `k` 填充。每次选择**行号 `r` 最小、同行内列号 `c` 最小**的合法外接矩形左上角锚点 `(r, c)`。

**高通过率写法**：把每种形状统一抽象成 `(height, width, cells)` 元组，主循环逻辑完全复用，彻底杜绝复制粘贴 5 套 `if` 判断带来的下标笔误：

```python
from typing import Dict, List, Tuple

# (bounding_height, bounding_width, relative_occupied_offsets)
SHAPES: Dict[str, Tuple[int, int, List[Tuple[int, int]]]] = {
    "A": (1, 1, [(0, 0)]),
    "B": (1, 3, [(0, 0), (0, 1), (0, 2)]),
    "C": (2, 2, [(0, 0), (0, 1), (1, 0), (1, 1)]),
    "D": (3, 2, [(0, 0), (1, 0), (1, 1), (2, 0)]),
    "E": (2, 3, [(0, 1), (1, 0), (1, 1), (1, 2)]),
}


def place_figures_on_grid(n: int, m: int, figures: List[str]) -> List[List[int]]:
    grid = [[0] * m for _ in range(n)]

    for idx, fig in enumerate(figures, start=1):
        h, w, offsets = SHAPES[fig]
        placed = False
        for r in range(n - h + 1):
            for c in range(m - w + 1):
                if all(grid[r + dr][c + dc] == 0 for dr, dc in offsets):
                    for dr, dc in offsets:
                        grid[r + dr][c + dc] = idx
                    placed = True
                    break
            if placed:
                break

    return grid
```

> 现场核对要点：CodeSignal 不同题库变体偶尔会微调 `D` 或 `E` 的朝向，开写前务必对照题面配图花 20 秒核对这 4 个 `(dr, dc)` 偏移点，其余框架一字不用改。

## 四、Q4 满分核心：数轴覆盖染色与相邻同色对 O(1) 增量维护

### 为什么暴力法必挂隐藏用例

长度为 `length` 的数轴（坐标 `0 .. length - 1`）初始全部未染色（记为 `0`），每次查询 `[coord, color]`（`color >= 1`）将位置 `coord` 涂成 `color`（若已有颜色则覆盖），每次操作后输出整个数轴上满足 `colors[i] == colors[i + 1] != 0` 的相邻坐标对总数。

如果每次查询都遍历一次数轴，复杂度为 `O(length · Q)`，当 `length, Q <= 10^5` 时运算量高达 `10^10` 直接 TLE。

### 局部贡献抵消法（Delta Maintenance）

观察到单次修改 `coord` **最多只会影响两条相邻边**：`(coord - 1, coord)` 与 `(coord, coord + 1)`。因此只需三步：
1. **撤销旧贡献**：若 `colors[coord] != 0`，检查它与左邻 `coord - 1`、右邻 `coord + 1` 是否同色，每命中一侧就将 `same_pairs -= 1`；
2. **写入新颜色**：执行 `colors[coord] = color`；
3. **累加新贡献**：再次检查新颜色与左右邻居是否相等，每命中一侧就将 `same_pairs += 1`。

```python
from typing import List


def count_adjacent_same_colors(length: int, queries: List[List[int]]) -> List[int]:
    colors = [0] * length  # 0 denotes uncolored
    same_pairs = 0
    ans: List[int] = []

    for coord, new_color in queries:
        old_color = colors[coord]

        # Step 1: subtract old adjacent equal pairs involving `coord`
        if old_color != 0:
            if coord > 0 and colors[coord - 1] == old_color:
                same_pairs -= 1
            if coord + 1 < length and colors[coord + 1] == old_color:
                same_pairs -= 1

        # Step 2: apply new color
        colors[coord] = new_color

        # Step 3: add new adjacent equal pairs involving `coord`
        if new_color != 0:
            if coord > 0 and colors[coord - 1] == new_color:
                same_pairs += 1
            if coord + 1 < length and colors[coord + 1] == new_color:
                same_pairs += 1

        ans.append(same_pairs)

    return ans
```

单次查询严格 `O(1)`，总时间复杂度 `O(length + Q)`（若 `length` 高达 `10^9` 而 `Q <= 10^5`，只需把 `colors` 数组换成 `dict` 哈希表存储已染色坐标，空间复杂度进一步降至 `O(Q)`）。

## 五、考前自检清单

- **Q2 短字符串测试**：手测 `["A", "AE", "aBa", "CodeSignal"]`，确认不会把长度 1 的元音字母翻倍成 2 个字符。
- **Q3 先外层行后内层列**：题目要求优先选行最小、其次列最小，循环嵌套顺序必须是 `for r ...: for c ...:`，切勿写反。
- **Q4 重复涂同色幂等性**：当某个已染成颜色 `5` 的格子再次被涂成 `5` 时，“先减后加”逻辑必须保证 `same_pairs` 数值丝毫不变。
