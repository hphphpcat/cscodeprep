---
slug: pinterest-oa-local-maxima-gradient-descent-kmeans-guide
title: Pinterest OA 三道真题硬核拆解：严格局部极值 O(N) 预处理、纯 Python 梯度下降与余弦 K-Means
date: 2026-11-11
topic: OA 笔试真题
focus: Pinterest / SWE & MLE
readTime: 11 分钟
figure: /static/figures/pinterest-oa-ml-coding.svg
figureAlt: Pinterest OA 局部最大值单调跨度、无依赖线性梯度下降与余弦距离 K-Means 架构图
summary: 深度解析 Pinterest 近期 SWE 与 MLE 在线笔试三道核心真题：双向严格单调局部极值 O(N) 游程预处理、禁用 NumPy 手写多特征线性回归梯度下降，以及基于余弦距离的 K-Means 质心迭代实现与空簇防御。
tldr1: Pinterest OA 横跨传统数组与零依赖机器学习手写实现（Skeleton Code 填空模式），严禁导入 `numpy` 或 `scikit-learn`，且不可改动平台给定的函数签名。
tldr2: 局部最大值题要求左右 `localArea` 步内沿远离中心方向**严格递减**（相邻相等直接淘汰），通过左右双向严格单调递增跨度预处理可将 `O(N · K)` 压缩至严格 `O(N)`。
tldr3: 手写梯度下降必须对 `b` 与 `theta` 做**同步参数更新**（切忌原地边算边改污染本轮梯度）；余弦距离 K-Means 需防御零向量除零与空簇质心丢失。
---

## 一、Pinterest OA 题型特征与判题约束

Pinterest 在线笔试（SWE / ML Engineer 方向）极具辨识度：不同于纯刷题模板，它经常在同一场测评中混合考察**一维信号/序列边界判定**与**脱离第三方科学计算库的机器学习底层实现**。平台通常给出预设的 `Skeleton Code`，考生只能在 `# implement this` 区域补全逻辑。

| 模块 | 核心算法任务 | 复杂度目标 | 考场高频挂点 |
| --- | --- | --- | --- |
| **题一：Local Maximum** | 温度序列双向 `localArea` 严格单调极值索引 | `O(N)` | 只判 `a[i] > neighbors` 漏判远端相邻递增/相等；左右越界截断写错 |
| **题二：Gradient Descent** | 纯标准库多维线性回归参数迭代与预测舍入 | `O(T · N · D)` | 原地更新 `theta` 导致同轮特征串扰；损失函数 `1/N` 与 `1/(2N)` 系数看反 |
| **题三：Cosine K-Means** | 余弦距离最近质心分配 + 均值更新迭代 | `O(T · N · K · D)` | 把欧氏距离当成余弦距离；迭代中某簇为空时触发 `ZeroDivisionError` |

> 考前铁律：进入带 Skeleton 的题目后，前 90 秒先看顶部 `import` 白名单与注释里的损失公式常数（是 `MSE = (1/N) * sum(...)` 还是 `(1/2N) * sum(...)`），梯度前是否带系数 `2` 完全取决于题面定义。

## 二、第一题：序列局部极值（Strict Local Maximum）

### 题意还原与边界拆解

给定整数温度数组 `rawData` 与窗口半径 `localArea`（记为 `k`）。若下标 `i` 同时满足：
- 向左最多 `k` 步（即区间 `[max(0, i - k), i]`）从左往右**严格递增**到 `rawData[i]`；
- 向右最多 `k` 步（即区间 `[i, min(n - 1, i + k)]`）从 `rawData[i]` 开始往右**严格递减**；
- 若某一侧剩余元素不足 `k` 个，则该侧现存的所有元素都必须满足上述严格单调关系。

按升序返回所有合法下标 `i`。

### 为什么朴素双层循环容易踩坑？

许多候选人误以为只要 `rawData[i]` 大于窗口内所有元素即可，忽略了题面要求的是**整段序列沿远离 `i` 的方向严格递减**——例如 `rawData = [1, 3, 2, 5, 4, 2]`、`k = 3`，在 `i = 3`（值为 `5`）左侧序列是 `1, 3, 2, 5`，虽然 `5` 最大，但 `3 -> 2` 出现了回落，不满足“从左到 `i` 始终严格递增”，因此 `i = 3` **不合法**。

我们只需预处理两个数组：
- `left_inc[i]`：以 `i` 结尾的最长连续严格递增子段边数（即满足 `a[j] < a[j+1]` 的连续步数）；
- `right_dec[i]`：以 `i` 起点向右的最长连续严格递减步数。

对任意位置 `i`，左侧实际需要满足的步数为 `need_left = min(i, k)`，右侧为 `need_right = min(n - 1 - i, k)`，只需 `O(1)` 判断 `left_inc[i] >= need_left and right_dec[i] >= need_right`。

```python
from typing import List


def find_strict_local_maxima(raw_data: List[int], local_area: int) -> List[int]:
    n = len(raw_data)
    if n == 0 or local_area < 0:
        return []

    # left_inc[i]: 到达下标 i 时连续严格递增的步数
    left_inc = [0] * n
    for i in range(1, n):
        if raw_data[i - 1] < raw_data[i]:
            left_inc[i] = left_inc[i - 1] + 1

    # right_dec[i]: 从下标 i 向右连续严格递减的步数
    right_dec = [0] * n
    for i in range(n - 2, -1, -1):
        if raw_data[i] > raw_data[i + 1]:
            right_dec[i] = right_dec[i + 1] + 1

    ans: List[int] = []
    for i in range(n):
        need_left = min(i, local_area)
        need_right = min(n - 1 - i, local_area)
        if left_inc[i] >= need_left and right_dec[i] >= need_right:
            ans.append(i)
    return ans
```

## 三、第二题：纯 Python 线性回归梯度下降（Zero-Library Gradient Descent）

### 数学推导与同步更新规范

在不使用任何第三方包的条件下，给定训练集 `x_train`（`N × D` 浮点矩阵）、标签 `y_train`（长度 `N`）、学习率 `alpha`、迭代轮数 `iterations` 以及测试样本 `x_test`。模型预测方程为：

`y_hat[i] = b + sum_{j=0..D-1} theta[j] * x_train[i][j]`

在标准均方误差 `L = (1 / (2N)) * sum (y_hat[i] - y[i])^2` 定义下（若题面采用 `1 / N` 不含 `1/2`，把下方梯度乘以 `2.0` 即可）：
- 偏置项偏导：`db = (1 / N) * sum_{i} (y_hat[i] - y[i])`
- 权重第 `j` 维偏导：`dtheta[j] = (1 / N) * sum_{i} (y_hat[i] - y[i]) * x_train[i][j]`

```python
import random
from typing import List


def linear_regression_gd(
    x_train: List[List[float]],
    y_train: List[float],
    x_test: List[List[float]],
    alpha: float = 0.01,
    iterations: int = 1000,
    mse_scale_two: bool = False,
    seed: int = 42,
) -> List[float]:
    n_samples = len(x_train)
    n_features = len(x_train[0]) if n_samples > 0 else 0

    rng = random.Random(seed)
    b = rng.uniform(-0.01, 0.01)
    theta = [rng.uniform(-0.01, 0.01) for _ in range(n_features)]
    factor = (2.0 / n_samples) if mse_scale_two else (1.0 / n_samples)

    for _ in range(iterations):
        grad_b = 0.0
        grad_theta = [0.0] * n_features

        for row, target in zip(x_train, y_train):
            pred = b + sum(w * x for w, x in zip(theta, row))
            err = pred - target
            grad_b += err
            for j in range(n_features):
                grad_theta[j] += err * row[j]

        # 同步更新 b 与全部 theta 分量
        b -= alpha * factor * grad_b
        for j in range(n_features):
            theta[j] -= alpha * factor * grad_theta[j]

    predictions: List[float] = []
    for row in x_test:
        pred = b + sum(w * x for w, x in zip(theta, row))
        predictions.append(round(pred, 2))
    return predictions
```

**工程细节提示**：若题面提供了固定的 `random.seed` 或初始权重向量，请务必保留 Skeleton 原有的初始化语句，不要自行覆盖随机数种子，否则隐藏测试点比对参数收敛轨迹时可能出现微小浮点偏差。

## 四、第三题：基于余弦距离的 K-Means 聚类（Cosine K-Means）

### 算法流程与数值鲁棒性

给定二维浮点数据集 `data`（`N × D`）、簇数 `k`、初始质心 `initial_centroids`（`k × D`）与迭代次数 `iterations`，执行标准两步迭代：
1. **分配步（Assignment）**：计算每个样本 `x` 到每个质心 `c_m` 的余弦距离 `1 - (x · c_m) / (||x|| * ||c_m||)`，归入距离最小的簇（距离并列时取下标更小的簇 `m`）；
2. **更新步（Update）**：对每个非空簇计算所有成员在各维度上的算术平均值作为新质心；若某个簇在本轮没有分配到任何样本，则**保留上一轮原质心不变**，防止除零崩溃。

```python
import math
from typing import List


def cosine_distance(u: List[float], v: List[float]) -> float:
    dot = 0.0
    norm_u = 0.0
    norm_v = 0.0
    for a, b in zip(u, v):
        dot += a * b
        norm_u += a * a
        norm_v += b * b
    denom = math.sqrt(norm_u) * math.sqrt(norm_v)
    if denom == 0.0:
        return 1.0
    # 截断浮点误差至 [-1, 1]
    cos_sim = max(-1.0, min(1.0, dot / denom))
    return 1.0 - cos_sim


def kmeans_cosine_clustering(
    data: List[List[float]],
    k: int,
    initial_centroids: List[List[float]],
    iterations: int,
) -> List[int]:
    if not data or k <= 0:
        return []

    dim = len(data[0])
    centroids = [list(c) for c in initial_centroids]
    labels = [0] * len(data)

    for _ in range(iterations):
        clusters: List[List[int]] = [[] for _ in range(k)]

        # Step 1: 样本分配至余弦距离最近的质心
        for idx, point in enumerate(data):
            best_cluster = 0
            best_dist = cosine_distance(point, centroids[0])
            for c_idx in range(1, k):
                d = cosine_distance(point, centroids[c_idx])
                if d < best_dist:
                    best_dist = d
                    best_cluster = c_idx
            labels[idx] = best_cluster
            clusters[best_cluster].append(idx)

        # Step 2: 逐簇更新质心均值
        for c_idx in range(k):
            member_ids = clusters[c_idx]
            if not member_ids:
                continue
            new_center = [0.0] * dim
            for idx in member_ids:
                for j in range(dim):
                    new_center[j] += data[idx][j]
            inv_cnt = 1.0 / len(member_ids)
            centroids[c_idx] = [val * inv_cnt for val in new_center]

    return labels
```

### 考前自检清单

- **最后一次迭代后的标签一致性**：注意题面要求返回的是“完成 `iterations` 次质心更新后再重新分配一次的结果”，还是“第 `iterations` 轮分配步产生的结果”。如不确定，用题目自带 Sample Case 手算 1 轮核对即可立即确认。
- **浮点精度与并列规则**：比较 `d < best_dist` 时采用严格小于号 `<`，天然保证并列最小距离时选中编号较小的质心。
