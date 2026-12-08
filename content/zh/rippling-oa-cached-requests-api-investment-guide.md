---
slug: rippling-oa-cached-requests-api-investment-guide
title: Rippling OA 三道真题拆解：缓存请求二分时间、国际生人数分页 API 与服务器投资闭式推导
date: 2026-11-14
topic: OA 笔试真题
focus: Rippling / HackerRank
readTime: 11 分钟
figure: /static/figures/rippling-oa-binarysearch-api-investment.svg
figureAlt: Rippling HackerRank OA 缓存请求二分、分页 API 国际生人数与服务器投资闭式推导架构图
summary: 完整复盘 Rippling HackerRank OA 三道编程题：通过二分总时间判定服务请求调度可行性的 Cached Requests、逐页遍历大学数据库并做城市筛选与最大值比较的 Highest International Students，以及基于不等式推导直接求解的服务器投资（Server Investment）贪心。
tldr1: Rippling OA 是「二分查找 + REST 分页 + 数学推导」的典型组合，另附带 4 道选择题；编程题难度 Medium 到 Hard，重在可行性判定与分页完整性。
tldr2: Cached Requests 的二分判定是：对时间上限 `t`，每个服务 `i` 的缓存请求数 `cnt[i]` 超出 `t` 的部分必须外迁，而每个服务可提供的额外容量为 `(t - cnt[i]) // 2`（外迁请求耗时 2 单位），当总外迁量 ≤ 总容量时 `t` 可行。
tldr3: Server Investment 无需二分——对第 `i` 个网络设升级 `k` 台、出售 `n-k` 台，由 `money + (n-k)*sell >= k*upgrade` 直接解得 `k <= (money + n*sell)/(upgrade + sell)`，取 `floor` 并夹在 `[0, n]` 即得答案。
---

## 一、Rippling OA 全景与三道题定位

Rippling（SaaS HR/IT 管理平台）的在线测评在 HackerRank 平台发放，含 4 道选择题 + 2–3 道编程题，考察重点是**二分查找的可行性建模、REST API 分页的完整性遍历，以及业务场景下的数学闭式推导**。三道编程题代码量都不大，但每道都有一个「想清楚再写」的模型点。

| 题目 | 算法内核 | 最优复杂度 | 关键卡点 |
| --- | --- | --- | --- |
| **Q1：Cached Requests** | 二分答案 + 容量判定 | `O(m log m)` | 外迁容量只能按「2 单位/个」计，不可混用缓存容量 |
| **Q2：Highest International Students** | REST 分页 + 城市筛选 | `O(total_pages)` 请求 | `"15,075"` 千分位字符串转 int；城市 1 优先、城市 2 回退 |
| **Q3：Server Investment** | 不等式闭式推导 + 贪心 | `O(n)` | 升级数量夹在 `[0, n]`；出售与升级是「卖旧筹新」的耦合关系 |

## 二、Question 1：Cached Requests（缓存请求调度）

### 1. 二分答案与可行性判定模型

`n` 个服务处理 `m` 个请求，`cache[i]` 表示第 `i` 个请求的缓存所在服务（1-based）。请求若由自身缓存服务处理耗时 `1` 单位，若外迁到其它服务处理耗时 `2` 单位；不同服务并行，同一服务同一时刻只处理一个请求。求处理完所有请求的最短总时间。

设答案时间为 `t`。先统计每个服务的缓存请求数 `cnt[1..n]`：
- 服务 `i` 自己在 `t` 时间内最多处理 `t` 个请求，若 `cnt[i] > t`，则超出部分 `excess_i = cnt[i] - t` 必须外迁；
- 服务 `i` 在 `t` 时间内除了处理自己的 `cnt[i]` 个缓存请求，还能**用剩余时间处理外迁请求**（每个 2 单位），可提供的容量为 `capacity_i = (t - cnt[i]) // 2`（仅当 `cnt[i] < t` 时为正）；
- 若 `Σ excess_i <= Σ capacity_i`，则所有超出的缓存请求都能被外迁消化，`t` 可行。

二分最小的可行 `t` 即为答案。`t` 的下界是 `max(cnt)`（缓存请求最集中的服务至少要这么久），上界可设为 `m * 2`。

```python
from typing import List


def min_time_cached_requests(n: int, cache: List[int]) -> int:
    m = len(cache)
    cnt = [0] * (n + 1)
    for c in cache:
        cnt[c] += 1

    def feasible(t: int) -> bool:
        excess = 0
        capacity = 0
        for i in range(1, n + 1):
            c = cnt[i]
            if c > t:
                excess += c - t
            else:
                capacity += (t - c) // 2
        return excess <= capacity

    lo, hi = max(cnt), m * 2
    ans = hi
    while lo <= hi:
        mid = (lo + hi) // 2
        if feasible(mid):
            ans = mid
            hi = mid - 1
        else:
            lo = mid + 1
    return ans
```

以 `n = 3, cache = [1, 1, 1, 2, 3]` 为例：`cnt = [3, 1, 1]`。`t = 3` 时服务 1 缓存 3 个恰好自处理完（excess 0），服务 2/3 各有 `(3-1)//2 = 1` 容量，总容量 2 ≥ 0，可行；`t = 2` 时服务 1 有 `1` 个 excess，服务 2/3 各 `(2-1)//2 = 0` 容量，总容量 0 < 1，不可行。故答案为 `3`。

## 三、Question 2：Highest International Students（国际生人数最多的大学）

### 分页完整性 + 城市优先回退

通过 `GET https://jsonmock.hackerrank.com/api/universities?page=num` 分页获取大学数据，目标：给定两个目标城市，返回**第一个城市**中国际生人数最多的大学名称；若第一个城市无数据，回退返回**第二个城市**中最多的大学。关键点：`international_students` 是千分位字符串（如 `"15,075"`），须去逗号转整数。

```python
import json
import urllib.parse
import urllib.request
from typing import Optional

API_BASE = "https://jsonmock.hackerrank.com/api/universities"


def _int_students(raw: Optional[str]) -> int:
    if raw is None:
        return -1
    try:
        return int(str(raw).replace(",", "").strip())
    except ValueError:
        return -1


def _fetch_page(page: int) -> dict:
    url = f"{API_BASE}?page={page}"
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def highest_international_students(city1: str, city2: str) -> Optional[str]:
    page = 1
    best1 = ("", -1)   # (university, students)
    best2 = ("", -1)

    while True:
        payload = _fetch_page(page)
        records = payload.get("data") or []
        for rec in records:
            city = (rec.get("location") or {}).get("city", "")
            if city.lower() == city1.lower():
                s = _int_students(rec.get("international_students"))
                if s > best1[1]:
                    best1 = (rec.get("university", ""), s)
            elif city.lower() == city2.lower():
                s = _int_students(rec.get("international_students"))
                if s > best2[1]:
                    best2 = (rec.get("university", ""), s)

        total_pages = int(payload.get("total_pages", 1))
        if page >= total_pages:
            break
        page += 1

    if best1[0]:
        return best1[0]
    return best2[0] if best2[0] else None
```

> 注意：城市字段可能嵌套在 `location.city` 而非顶层 `city`，务必以实际 API 返回结构为准（可先打印一页 JSON 核对字段路径）；比较时大小写不敏感，避免 `"new york"` 与 `"New York"` 失配。

## 四、Question 3：Server Investment（服务器投资）

### 闭式推导一步到位

`n` 个网络，第 `i` 个网络有 `num_servers[i]` 台服务器、初始资金 `money[i]`、升级单台费用 `upgrade[i]`、出售单台收益 `sell[i]`。目标是让每个网络**尽可能多地升级服务器**（出售未升级的服务器来筹钱）。求每个网络最多可升级的台数。

对第 `i` 个网络，设升级 `k` 台，则需出售其余 `n - k` 台（`n = num_servers[i]`）。资金约束为：

`money + (n - k) * sell >= k * upgrade`

移项合并：

`money + n * sell >= k * (upgrade + sell)`  ⇒  `k <= (money + n * sell) / (upgrade + sell)`

于是最大升级数 `k = floor((money + n*sell) / (upgrade + sell))`，再夹在 `[0, n]` 之间（不能升级比拥有的还多）。注意 `upgrade + sell > 0` 恒成立（费用与收益至少一个为正）。

```python
from typing import List


def max_upgraded_servers(
    num_servers: List[int],
    money: List[int],
    upgrade: List[int],
    sell: List[int],
) -> List[int]:
    result: List[int] = []
    for n, m, u, s in zip(num_servers, money, upgrade, sell):
        denom = u + s
        if denom == 0:
            result.append(n)  # 无成本也无收益，全部可视为已升级
            continue
        k = (m + n * s) // denom
        k = max(0, min(n, k))
        result.append(k)
    return result
```

以 `n = 5, money = 10, upgrade = 4, sell = 2` 验证：`denom = 6`，`k = (10 + 5*2) // 6 = 20 // 6 = 3`。即升级 3 台、出售 2 台，资金 `10 + 4 = 14 >= 3*4 = 12` 可行；升级 4 台需出售 1 台得 `10 + 2 = 12 < 16` 不可行，故最大为 3，正确。

## 五、Rippling OA 备考要点

1. **Q1**：二分下界用 `max(cnt)` 而非 `1`；外迁容量只算 `(t - cnt)//2`，别把缓存请求自己的时间也当成可外迁容量。
2. **Q2**：翻页必须 `while page <= total_pages`，别只取第一页；千分位字符串务必 `replace(",", "")` 再转 int。
3. **Q3**：先想清「卖旧筹新」的耦合，再列不等式一步解出 `k`，不要写循环模拟买卖过程。
