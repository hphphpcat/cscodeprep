---
slug: jane-street-oa-mastermind-cheating-codemaker-guide
title: Jane Street OA 递进式三问拆解：Mastermind 精确/颜色匹配、候选空间剪枝与对抗出题策略
date: 2026-11-05
topic: OA 笔试真题
focus: Jane Street / SWE OA
readTime: 11 分钟
figure: /static/figures/jane-street-mastermind-oa.svg
figureAlt: Jane Street OA Mastermind 猜码游戏三阶段函数复用与对抗分桶决策架构图
summary: 深度解析 Jane Street 软件工程递进式三连问 OA 真题：双遍历防重计数的 Secret Code Matches 评分器、1,296 候选密码一致性剪枝，以及基于最大剩余空间与二级平局规则的 Cheating Codemaker 对抗宿主算法。
tldr1: Jane Street 编程测评高度看重**纯函数组合（Functional Composability）**与状态不可变性——Part 1 写出的评分函数会被 Part 2 与 Part 3 调用上万次，接口必须零副作用且绝对精确。
tldr2: 统计精确匹配（Exact）与颜色错位匹配（Color）时必须分两趟独立消耗字符：先锁定同位同色槽位，再对剩余未配对字符按颜色频次取 `min(cnt_secret[c], cnt_guess[c])`。
tldr3: Part 3 对抗出题人（Cheating Host）不仅要选能保留最多合法候选密码的响应桶，还必须严格执行平局决胜规则：**桶大小相同时优先选 `exact` 更大的响应，仍相同时选 `color` 更大的响应**。
---

## 一、Jane Street 递进式 Coding 测评的核心哲学

与常规刷题平台单题孤立考察不同，Jane Street 的在线测评与电面一贯采用**单领域逐层深化（Multi-Part Progressive Problem）**架构：围绕经典 6 色 4 槽位猜码游戏（Mastermind，字母表 `{"R", "O", "Y", "G", "B", "P"}`），连续推进三个工程模块。如果第一问数据结构耦合太重或边界漏判，后两问将寸步难行。

| 阶段 | 函数职责 | 核心不变量 | 隐藏测试淘汰点 |
| --- | --- | --- | --- |
| **Part 1：Secret Code Matches** | 计算单次 `(secret, guess)` 的 `(exact, color)` 反馈 | 每个位置字符最多被消耗一次，精确匹配严格优先 | 重复颜色（如 `GGGG` vs `RGBG`）先算了颜色匹配抢占精确槽位 |
| **Part 2：Possible Secret Codes** | 根据历史猜测与反馈过滤剩余合法的 4 位密码 | 全空间仅 `6^4 = 1,296` 种，对全部历史记录逐条满足 | 返回顺序混乱或把输入反馈结构硬编码写死 |
| **Part 3：Cheating Codemaker** | 动态推迟敲定底牌，返回使剩余候选池最大的合法反馈 | 响应必须与既有历史自洽；平局按 `(bucket_size, exact, color)` 决胜 | 漏写两级平局优先级；历史已无合法候选时的异常兜底 |

## 二、Part 1：零重计数的双趟匹配引擎（Secret Code Matches）

### 规则精析与反例警示

密码由 4 个选自 `R, O, Y, G, B, P` 的字符组成。给定 `secret` 与 `guess`：
- **Exact Match**：位置 `i` 上 `secret[i] == guess[i]` 的个数；
- **Color Match**：颜色正确但位置不对的配对数，且已参与 Exact Match 的槽位不可再次参与，同一字符不可一女二嫁。

看一个经典易错用例：`secret = "RRGB"`, `guess = "RRRR"`。
- 第 0、1 位同为 `'R'`，产生 **2 个 Exact**；
- 剔除第 0、1 位后，`secret` 剩余 `"GB"`，`guess` 剩余 `"RR"`，交集为空，因此 **Color = 0**（总反馈 `(2, 0)`）。若不先剔除同位槽位直接统计 `'R'` 的总数，很容易把后两个 `'R'` 错误配给前两个 `'R'`。

```python
from collections import Counter
from typing import Tuple

COLORS = "ROYGBP"
CODE_LEN = 4


def evaluate_guess(secret: str, guess: str) -> Tuple[int, int]:
    """返回 (exact_matches, color_matches) 二元组。"""
    exact = 0
    rem_secret: Counter[str] = Counter()
    rem_guess: Counter[str] = Counter()

    for s_ch, g_ch in zip(secret, guess):
        if s_ch == g_ch:
            exact += 1
        else:
            rem_secret[s_ch] += 1
            rem_guess[g_ch] += 1

    color = sum(min(rem_secret[ch], rem_guess[ch]) for ch in rem_secret)
    return exact, color
```

由于代码长度恒为 `4`、字母表大小恒为 `6`，你甚至可以用固定长度为 6 的整型数组替代 `Counter`，将单次调用压到纯栈上零哈希开销。

## 三、Part 2：全空间枚举与历史一致性过滤（Possible Secret Codes）

### 为什么 `6^4 = 1,296` 直接枚举是最优工程解？

有些候选人在第二问试图写复杂的约束传播回溯树，结果花了 35 分钟还漏掉颜色上界耦合。实际上，6 种颜色、长度 4 的笛卡尔积总共只有 **`6^4 = 1,296` 个候选密码**！哪怕历史上有 20 轮猜测，总调用次数也不过 `1,296 × 20 ≈ 2.5 × 10^4` 次，Python 仅需 **1.5 毫秒**即可跑完，且代码短小精悍、100% 零逻辑死角。

```python
from itertools import product
from typing import List, Sequence, Tuple

ALL_CODES: Tuple[str, ...] = tuple("".join(p) for p in product(COLORS, repeat=CODE_LEN))


def filter_possible_codes(
    previous_guesses: Sequence[str],
    previous_responses: Sequence[Tuple[int, int]],
) -> List[str]:
    """返回与全部历史 (guess, response) 完全相容的候选密码列表。"""
    history = list(zip(previous_guesses, previous_responses))
    valid_codes: List[str] = []

    for candidate in ALL_CODES:
        if all(evaluate_guess(candidate, g) == resp for g, resp in history):
            valid_codes.append(candidate)

    return valid_codes
```

> 接口兼容提示：部分批次题面中 `previous_responses` 的元素可能是字典 `{"exact": 1, "color": 2}` 或自定义 `Response` 对象而非元组。只需在入口处用一行归一化转换器 `norm = lambda r: (r.exact, r.color)` 对齐到二元组，核心逻辑一行不用动。

## 四、Part 3：对抗性出题人策略（Cheating Codemaker / Absurdle 策略）

### 博弈机制与平局裁决数学表达

作为“作弊”的出题方（类似对抗版 Wordle —— Absurdle），我们在游戏开局**不绑定任何单一密码**，只维护当前仍与历史记录自洽的候选集合 `S`（直接调用 Part 2 的 `filter_possible_codes` 得到）。

当猜测者提交本轮新猜测 `current_guess` 时：
1. 遍历 `S` 中的每一个合法候选密码 `c`，计算如果 `c` 是真密码，会对 `current_guess` 产生什么反馈 `resp = evaluate_guess(c, current_guess)`；
2. 按 `resp` 将候选集合 `S` 划分为若干互斥等价桶 `buckets[resp]`，桶的大小 `len(buckets[resp])` 就是给出该反馈后我们下一轮还能保住的“回旋余地”；
3. **最大化目标与平局规则**：我们要挑选最优反馈 `best_resp = (exact, color)`，使其最大化三元字典序键：

`Key(exact, color) = (len(buckets[(exact, color)]), exact, color)`

注意看这个三元组的精妙之处：
- 第一关键字 `len(buckets[resp])` 越大越好（保留最多可能密码）；
- 若两个反馈保留的密码数并列最多，第二关键字 `exact` 越大越好（优先给更高精确匹配数）；
- 若 `exact` 依然相同，第三关键字 `color` 越大越好（优先给更高颜色匹配数）。

Python 原生元组比较完美贴合该全序关系，一行 `max(...)` 即可无分支精确裁决！

```python
from collections import defaultdict
from typing import Dict, List, Sequence, Tuple


def choose_cheating_response(
    previous_guesses: Sequence[str],
    previous_responses: Sequence[Tuple[int, int]],
    current_guess: str,
) -> Tuple[int, int]:
    """
    在保持与全部历史记录一致的前提下，选择保留最多候选密码的响应；
    并列时优先选择 exact 更高，其次 color 更高的响应。
    """
    candidates = filter_possible_codes(previous_guesses, previous_responses)
    if not candidates:
        raise ValueError("Inconsistent game history: zero valid secret codes remain.")

    bucket_counts: Dict[Tuple[int, int], int] = defaultdict(int)
    for code in candidates:
        resp = evaluate_guess(code, current_guess)
        bucket_counts[resp] += 1

    best_response = max(
        bucket_counts.keys(),
        key=lambda resp: (bucket_counts[resp], resp[0], resp[1]),
    )
    return best_response
```

### 实战推演：为什么这套设计深得 Jane Street 青睐？

如果在 OA 通过后的复盘电面（Phone Screen）中面试官追问：**“如果把颜色数扩充到 `C = 12`、密码长度扩充到 `L = 8`（全空间 `12^8 ≈ 4.3 × 10^8`），该如何改造？”**

你可以立刻给出清晰的架构演进方案：
1. **跨轮次状态缓存**：把无状态函数升级为有状态 `CodemakerSession` 类，仅在第一轮延迟生成或用回溯搜索构造满足前缀约束的合法集，后续每轮直接在上一轮保留下来的最优桶 `buckets[best_resp]` 上原地缩减，无需重扫全空间；
2. **对称性同构压缩（Symmetry Breaking）**：开局尚未出现过的颜色彼此完全等价，可将未登场颜色合并为单个代表元并乘以排列权重，将前两轮搜索空间压缩三个数量级以上。
