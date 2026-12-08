---
slug: qrt-oa-keep-apart-rf-nullification-guide
title: QRT OA 三道真题全解：同值元素间距贪心、随机森林二分类与数组置空二分答案
date: 2026-11-12
topic: OA 笔试真题
focus: QRT / HackerRank
readTime: 11 分钟
figure: /static/figures/qrt-oa-greedy-rf-binarysearch.svg
figureAlt: QRT HackerRank OA 同值间距贪心、随机森林二分类与数组置空二分答案架构图
summary: 完整拆解 Qube Research & Technologies（QRT）OA 三道题：按原始下标间距约束最少删除的同值元素贪心（Keep Them Apart）、scikit-learn 随机森林二分类训练与预测、以及利用单调性二分答案求解的数组置空最少操作数（Array Nullification）。
tldr1: QRT OA 是「算法 + 机器学习 + 二分」的混合卷，HackerRank 平台约 60–90 分钟，机器学习题要求会 sklearn 的 fit/predict 全流程。
tldr2: Keep Them Apart 的贪心策略是**对每个不同值独立处理**：保留第一个出现位置后，每次跳到与上一个保留位置间隔至少 `d` 的下一个位置，累计「最多保留数」，最少删除数 = 数组总长 − 总保留数。
tldr3: Array Nullification 的可判定性对操作数单调（操作越多越容易清空），因此**二分总操作数**，在每次判定里为每个元素找到其在操作前缀中最后一次可被置空的截止位置，再验证减到 0 与置空所需操作之和是否不超限。
---

## 一、QRT OA 三题全景与难度画像

Qube Research & Technologies（QRT）是一家以量化交易闻名的机构，其 OA 常混合**经典贪心、机器学习建模与带单调性的搜索问题**，对候选人的综合工程能力要求较高。HackerRank 平台，60–90 分钟，2–3 题，难度以 LeetCode Medium 为主、个别 Hard。

| 题目 | 算法/框架内核 | 最优复杂度 | 常见失分点 |
| --- | --- | --- | --- |
| **Q1：Keep Them Apart** | 分值贪心（间隔选点） | `O(n)` 或 `O(n log n)` | 未按「原始下标」计算距离；忽略不同值之间的独立性 |
| **Q2：Random Forest** | scikit-learn 二分类 | `O(训练成本)` | `feat_0` 类别特征处理；预测结果未按 `sample_submission` 格式导出 |
| **Q3：Array Nullification** | 二分答案 + 贪心可行性判定 | `O(n log m)` | 误以为「置空」也占一次操作；漏掉 1-based 索引 |

## 二、Question 1：Keep Them Apart（同值元素最小间距）

### 1. 贪心正确性证明

给定数组 `A` 与整数 `d >= 1`，可删除任意元素。要求删除后，对于任意值 `x`，其保留的任意两个出现位置（按**原始下标** `i < j`）满足 `j - i >= d`。求最少删除数。

对每个不同的值 `x`，设它在 `A` 中的下标（升序）为 `idx_1 < idx_2 < ... < idx_t`。我们需要选出一个尽量大的子序列，使相邻选中项的下标差 `>= d`。这是经典的「最大间隔选点」问题：
- **贪心选首项**：第一个下标 `idx_1` 必须选（选它不劣于选任何更靠后的首项）。
- **每次跳到下一个合法位置**：已选 `idx_p` 后，选 `>= idx_p + d` 的最小下标作为下一项。

该贪心可用交换论证证明最优：任何最优解若未选 `idx_1`，把其首项替换为 `idx_1` 不会违反间距约束且项数不减，故可归纳得到贪心解即最优。由于不同值之间互不干扰，最终「最少删除数 = 数组总长 − 各值最大保留数之和」。

```python
from collections import defaultdict
from typing import List


def min_removals_keep_apart(arr: List[int], d: int) -> int:
    if d <= 1:
        return 0  # 间隔至少 1 意味着相邻下标差>=1，任何原数组都天然满足

    positions: dict[int, List[int]] = defaultdict(list)
    for i, val in enumerate(arr):
        positions[val].append(i)

    max_kept = 0
    for idxs in positions.values():
        # 贪心：选第一个，然后每次跳到 >= last + d 的位置
        kept = 0
        last = -10**18
        for idx in idxs:
            if idx - last >= d:
                kept += 1
                last = idx
        max_kept += kept

    return len(arr) - max_kept
```

以 `arr = [1, 2, 1, 1, 3, 1], d = 3` 验证：值 `1` 的下标为 `[0, 2, 3, 5]`，贪心选 `0`、跳到 `3`（`3-0>=3`）、再跳到 `5` 时 `5-3=2 < 3` 跳过，保留 2 个；值 `2`、`3` 各保留 1 个。总保留 4，删除 `6 - 4 = 2`，正确。

## 三、Question 2：Random Forest 二分类（scikit-learn）

### 完整训练→预测→导出管线

题目提供 `train.csv`（含数值特征与编码后的类别特征 `feat_0`，标签列 `label`）与 `test.csv`，要求用随机森林二分类并输出 `submissions.csv`（按 `sample_submission.csv` 格式）。关键点：`feat_0` 是已编码类别，可当作数值特征直接喂入（若题面另有未编码类别特征，则先 `LabelEncoder` 或 `pd.get_dummies`）。

```python
import pandas as pd
from sklearn.ensemble import RandomForestClassifier

RANDOM_STATE = 42


def train_and_predict(train_path: str, test_path: str, out_path: str) -> None:
    train = pd.read_csv(train_path)
    test = pd.read_csv(test_path)

    # 目标列与特征列（特征中排除 id 与 label 类列）
    label_col = "label"
    id_col = "id" if "id" in test.columns else None
    feature_cols = [c for c in train.columns if c not in (label_col, id_col)]

    X_train = train[feature_cols]
    y_train = train[label_col]
    X_test = test[feature_cols]

    clf = RandomForestClassifier(
        n_estimators=200,
        max_depth=None,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    clf.fit(X_train, y_train)
    preds = clf.predict(X_test)

    if id_col:
        submission = pd.DataFrame({id_col: test[id_col], label_col: preds})
    else:
        submission = pd.DataFrame({label_col: preds})
    submission.to_csv(out_path, index=False)
```

> 工程细节：① 固定 `random_state` 保证结果可复现；② 若 `test.csv` 缺失 `label` 列，用 `sample_submission.csv` 的列结构对齐导出列名与顺序；③ 特征列用「从 train 里排除 label/id」动态推导，避免硬编码列名导致漏特征。

## 四、Question 3：Array Nullification（数组置空最少操作）

### 1. 单调性与二分答案框架

给定长度为 `n` 的数组 `change`（**1-based 索引**）与长度为 `m` 的数组 `arr`。每一步可二选一：
1. **递减**：将 `arr` 中任一元素减 1；
2. **置空**：若 `arr[change[i]] == 0`，可把该位置设为 `NULL`（完成清除）。

目标是让 `arr` 所有元素都变为 `NULL`，求最少总操作数；无法完成返回 `-1`。

**关键观察（单调性）**：若在 `T` 步内能清空，则在 `T+1` 步内也必然能清空（多出的步骤做无用递减即可）。因此答案对操作数单调，可**二分**。

### 2. 可行性判定：每个元素的「最后置空截止位」

对二分的中值 `mid`，我们只看操作序列的前 `mid` 步。对每个 `arr[j]`：
- 它在置空前必须先被减到 `0`，需要 `arr[j]` 次递减操作；
- 在 `mid` 步前缀内，它必须存在一个「置空时刻」——即某个 `i <= mid` 满足 `change[i] == j`，且该置空发生时 `arr[j]` 已为 `0`；
- 设 `last_nullify[j]` 为元素 `j` 在 `[1..mid]` 范围内**最后一次**可被置空的操作位置（若不存在则 `j` 无法在本前缀内清空）。

贪心地：每个元素应**尽可能晚**被置空，把前面的操作都留给递减。判定时统计「总递减次数 + 总置空次数」是否 `<= mid`（每个 `arr[j]` 需 `arr[j]` 次递减 + 1 次置空；但对 `arr[j] == 0` 的元素只需 1 次置空、0 次递减）。若全部元素都能在 `mid` 内清空，则 `mid` 可行。

```python
from typing import List


def _can_nullify(arr: List[int], change: List[int], budget: int) -> bool:
    m = len(arr)
    # last_nullify[j]：元素 j 在操作前缀 [1..budget] 内最后一次置空位置（1-based 操作序号）
    last_nullify = [-1] * m
    for i in range(budget):  # i = 0..budget-1 对应操作序号 1..budget
        target = change[i] - 1  # 转 0-based
        if 0 <= target < m:
            last_nullify[target] = i + 1

    total_ops = 0
    for j in range(m):
        if last_nullify[j] == -1:
            return False  # 该元素在本前缀内从未出现可置空机会
        # 递减到 0 需 arr[j] 次，置空需 1 次
        total_ops += arr[j] + 1
        if total_ops > budget:
            return False
    return True


def min_operations_nullify(arr: List[int], change: List[int]) -> int:
    m = len(arr)
    lo, hi = 0, 10**18  # hi 给一个足够大的上界
    ans = -1

    while lo <= hi:
        mid = (lo + hi) // 2
        if _can_nullify(arr, change, mid):
            ans = mid
            hi = mid - 1
        else:
            lo = mid + 1

    return ans
```

> 判定里「每个元素只按最后一次置空机会计」是贪心关键：一旦某个元素在更早时刻也能被置空，把它推迟到最后一次机会不会更差，因为早置空反而会占用本可服务其它元素的宝贵操作位。若题面要求「置空不占步数」或「递减可与置空同一时刻发生」，需相应微调 `arr[j] + 1` 为 `arr[j]` 或重排可行性判据——务必以样例为准先验证。

## 五、QRT OA 备考要点

1. **Q1**：牢记「距离按原始下标算，不重新排列」；不同值完全独立，先分组再贪心。
2. **Q2**：sklearn 全流程要跑通（fit→predict→to_csv），列名对齐 `sample_submission`，固定随机种子。
3. **Q3**：先确认「置空是否占一次操作」「1-based 还是 0-based」，再套二分；可行性里对每个元素只取最后一次置空机会。
