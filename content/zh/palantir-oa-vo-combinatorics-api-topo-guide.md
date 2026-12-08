---
slug: palantir-oa-vo-combinatorics-api-topo-guide
enSlug: palantir-interview-process-oa-vo-decomp
title: Palantir OA + VO 全流程真题手册：等频子序列组合计数、REST API 与按序拓扑启动轮数
date: 2026-11-24
topic: VO 现场面经
focus: Palantir / SWE & FDSE
readTime: 13 分钟
figure: /static/figures/palantir-oa-vo-playbook.svg
figureAlt: Palantir OA 与 Virtual Onsite 组合数学、REST API、最短路及按序微服务拓扑启动架构图
summary: 一站式打通 Palantir Technologies 在线测评（OA）与终面（VO）六道经典真题：相邻同字符游程替换、Good Subsequences 费马小定理组合数求积、HackerRank REST API 边界防御、双向路网 BFS/Dijkstra、微服务按编号顺序扫描启动轮数（附 O(V+E) DAG DP 进阶）及通配括号构造还原。
tldr1: Palantir 招聘覆盖 Software Engineer 与 Forward Deployed Software Engineer（FDSE），OA 混合算法与真实 HTTP JSON 接口调用，VO 则聚焦代码审查（Code Review）与业务约束追问。
tldr2: Good Subsequences 切忌暴力枚举子序列，枚举统一出现频次 `k = 1 .. max_freq`，利用乘法原理 `prod_{c} (1 + C(cnt[c], k)) - 1` 配合 `O(N)` 阶乘逆元即可秒过 `10^5` 长度。
tldr3: VO 微服务启动轮数题中系统按 `0 -> N-1` 顺序原地检查，编号靠后的服务可在**同一轮**立即复用前面刚启动的依赖——标准 Kahn BFS 分层会算错轮数，进阶追问可用 `round[u] = max(round[dep] + (1 if dep > u else 0))` 在 `O(V + E)` 拿下满分！
---

## 一、Palantir 技术面全链路画像（OA → Karat/Phone → VO）

Palantir 的工程面试不仅考察理论最优复杂度，还极度重视**生产代码防御性（Defensive Engineering）与需求变更适应力**。在 OA 阶段你会遇到纯算法与 RESTful HTTP 客户端混考；到了 Virtual Onsite（含 Coding、Decomposition 与 Learning/Code Review），面试官会紧盯无向图漏加反向边、循环依赖死锁、以及从判定问题（Decision）升级为方案构造（Reconstruction）的现场改写。

| 环节与题名 | 考点内核 | 最优复杂度 | 面试官重点审视细节 |
| --- | --- | --- | --- |
| **OA 1：No Pairs Allowed** | 连续相同字符游程 `L // 2` 贪心替换 | `O(sum |w|)` | `"boook"` 只需改中间 1 个 `'o'`，不可重复累加 |
| **OA 2：Good Subsequences** | 预处理阶乘模逆元 + 频次枚举乘法原理 | `O(N + 26 · maxF)` | 扣除全不选的空子序列 `-1`；模 `10^9 + 7` 负数修正 |
| **OA 3：Population Density API** | URL 参数编码 + JSON 解析 + 异常兜底 | `O(1)` 请求 | 国家名含空格（如 `United Kingdom`）未 `quote` 导致 400 |
| **VO 1：Road Network Shortest Path** | 无向邻接表 + 单位权 BFS vs 非负权 Dijkstra | `O(V+E)` / `O((V+E)log V)` | Code Review 必抓：双向道路只建了单向边 |
| **VO 2：Microservice Startup Rounds** | 0..N-1 顺序就地激活 vs DAG 拓扑 DP | `O(N^2)` 模拟 / `O(V+E)` DP | 同轮内 `dep < u` 立即可用、`dep > u` 需跨轮等待 |
| **VO 3：Valid Parentheses + 构造追问** | `[lo, hi]` 贪心判定 + 双栈下标配对还原 | 判定 `O(1)` 空间 / 构造 `O(N)` | `lo` 触底归零截断；还原时确保 `*` 位于未配对 `(` 右侧 |

## 二、Palantir OA 三道高频真题完整代码

### 1. No Pairs Allowed（消除相邻重复字符的最少替换数）

对长度为 `L` 的连续相同字符段（例如 `"aaaaa"`，`L = 5`），每隔一个位置把字符替换成一个不等于左右邻居的新字母，最少只需 `L // 2` 次修改。等价地，单指针扫描遇到 `word[i] == word[i - 1]` 时令计数 `+1` 并直接令 `i += 2` 跳过下一位。

```python
from typing import List


def minimal_operations(words: List[str]) -> List[int]:
    ans: List[int] = []
    for w in words:
        ops = 0
        i = 1
        n = len(w)
        while i < n:
            if w[i] == w[i - 1]:
                ops += 1
                i += 2  # 假想修改 w[i]，直接跳过避免连算
            else:
                i += 1
        ans.append(ops)
    return ans
```

### 2. Good Subsequences（等频非空子序列总数）

给定长度 `<= 10^5` 的小写字母串 `word`，若非空子序列中所有登场字符的出现次数均等于同一个正整数 `k`，则称为 Good Subsequence。
- 统计 26 个字母各自频次 `freq[0..25]`，令 `max_f = max(freq)`；
- 固定目标频次 `k`（`1 <= k <= max_f`）：对于频次 `c = freq[ch]` 的字母，若不选它有 `1` 种方案，若选它则必须从 `c` 个位置里挑 `k` 个，共 `C(c, k)` 种方案。各字母独立选择，总组合数为 `prod_{c >= k} (1 + C(c, k)) - 1`（减 `1` 排除 26 个字母全不选的空串）。

```python
MOD = 10**9 + 7


def count_good_subsequences(word: str) -> int:
    n = len(word)
    freq = [0] * 26
    for ch in word:
        freq[ord(ch) - ord("a")] += 1

    max_f = max(freq)
    fact = [1] * (max_f + 1)
    inv_fact = [1] * (max_f + 1)
    for i in range(1, max_f + 1):
        fact[i] = (fact[i - 1] * i) % MOD

    inv_fact[max_f] = pow(fact[max_f], MOD - 2, MOD)
    for i in range(max_f, 0, -1):
        inv_fact[i - 1] = (inv_fact[i] * i) % MOD

    def nCr(n_val: int, r_val: int) -> int:
        if r_val < 0 or r_val > n_val:
            return 0
        return fact[n_val] * inv_fact[r_val] % MOD * inv_fact[n_val - r_val] % MOD

    active_counts = [c for c in freq if c > 0]
    total = 0
    for k in range(1, max_f + 1):
        ways = 1
        has_candidate = False
        for c in active_counts:
            if c >= k:
                has_candidate = True
                ways = (ways * (1 + nCr(c, k))) % MOD
        if has_candidate:
            total = (total + ways - 1) % MOD

    return total
```

### 3. Population Density REST API（防空格 URL 崩溃与除零保护）

调用 `https://jsonmock.hackerrank.com/api/countries?name=<name>` 时，**必须用 `urllib.parse.quote` 转义国家名称中的空格与特殊符号**，否则查询 `"South Korea"` 或 `"United States"` 会直接抛出 `InvalidURL` 异常！

```python
import json
import urllib.parse
import urllib.request


def get_population_density(country_name: str) -> float:
    encoded = urllib.parse.quote(country_name.strip())
    url = f"https://jsonmock.hackerrank.com/api/countries?name={encoded}"
    try:
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return -1

    records = payload.get("data") or []
    if not records:
        return -1

    entry = records[0]
    population = entry.get("population")
    area = entry.get("area")
    if population is None or area in (None, 0):
        return -1

    return float(population) / float(area)
```

## 三、Palantir VO 三道现场编程与深水区追问

### 1. Road Network Shortest Path（双向路网 BFS 与 Dijkstra 统一封装）

面试官常给出一份带 Bug 的初级代码让你做 Code Review：检查重点包括**双向边是否对称插入**、**自环/重边处理**、**起点等于终点返回 `0`**、**不可达返回 `-1`**，以及在等权 `w == 1` 时退化为 `O(V + E)` 的 `deque` BFS。

```python
import heapq
from collections import defaultdict, deque
from typing import Dict, List, Tuple


class RoadNetwork:
    def __init__(self, roads: List[Tuple[str, str, int]]) -> None:
        self.adj: Dict[str, List[Tuple[str, int]]] = defaultdict(list)
        self.all_unit_weight = True
        for u, v, dist in roads:
            if dist < 0:
                raise ValueError("Negative road distance is not supported.")
            if dist != 1:
                self.all_unit_weight = False
            self.adj[u].append((v, dist))
            self.adj[v].append((u, dist))  # 双向道路必须对称建边

    def shortest_distance(self, src: str, dst: str) -> int:
        if src == dst:
            return 0
        if self.all_unit_weight:
            return self._bfs_unit(src, dst)
        return self._dijkstra(src, dst)

    def _bfs_unit(self, src: str, dst: str) -> int:
        q = deque([(src, 0)])
        visited = {src}
        while q:
            u, d = q.popleft()
            for nxt, _ in self.adj.get(u, ()):
                if nxt == dst:
                    return d + 1
                if nxt not in visited:
                    visited.add(nxt)
                    q.append((nxt, d + 1))
        return -1

    def _dijkstra(self, src: str, dst: str) -> int:
        best: Dict[str, int] = {src: 0}
        pq: List[Tuple[int, str]] = [(0, src)]
        while pq:
            d, u = heapq.heappop(pq)
            if u == dst:
                return d
            if d > best.get(u, float("inf")):
                continue
            for nxt, w in self.adj.get(u, ()):
                nd = d + w
                if nd < best.get(nxt, float("inf")):
                    best[nxt] = nd
                    heapq.heappush(pq, (nd, nxt))
        return -1
```

### 2. Microservice Startup Order（从 `O(N^2)` 模拟直通 `O(V + E)` 拓扑 DP）

系统每轮严格按编号 `0, 1, ..., N-1` 依次检查未启动服务：若某服务依赖已全部就绪，则**当场就地启动**（意味着同一轮后面检查到的编号更大的服务 `v > u` 可以立刻受益于 `u` 的启动；但若 `v < u`，则 `v` 在本轮检查时 `u` 尚未启动，`v` 必须多等一轮！）。

面试时先写出直观模拟，随后主动抛出 **`O(V + E)` 拓扑排序动态规划优化**，直接拉满 Hire 信号：
- 无依赖服务在第 `1` 轮即可启动：`round_needed[u] = 1`；
- 对依赖边 `dep -> u`：若 `dep < u`，`u` 可在 `dep` 启动的**同一轮**紧接着启动，候选轮数为 `round_needed[dep]`；若 `dep > u`，`u` 本轮已错过扫描窗口，必须等到 `round_needed[dep] + 1` 轮！（若出现自依赖 `dep == u` 或环，拓扑访问节点数 `< N`，直接报循环依赖 `-1`）。

```python
from collections import deque
from typing import List


def min_startup_rounds(n: int, dependencies: List[List[int]]) -> int:
    """
    dependencies[u] 为服务 u 启动前必须先启动的依赖服务编号列表。
    存在循环依赖无法全部启动时返回 -1，否则返回最少扫描轮数。
    """
    if n == 0:
        return 0

    dependents: List[List[int]] = [[] for _ in range(n)]
    indegree = [0] * n
    for u in range(n):
        for dep in dependencies[u]:
            if dep == u:
                return -1
            dependents[dep].append(u)
            indegree[u] += 1

    round_needed = [1] * n
    q = deque(i for i in range(n) if indegree[i] == 0)
    started_cnt = 0

    while q:
        dep = q.popleft()
        started_cnt += 1
        for u in dependents[dep]:
            extra_round = 1 if dep > u else 0
            cand = round_needed[dep] + extra_round
            if cand > round_needed[u]:
                round_needed[u] = cand
            indegree[u] -= 1
            if indegree[u] == 0:
                q.append(u)

    return max(round_needed) if started_cnt == n else -1
```

### 3. Valid Parentheses String 及合法方案构造追问

第一问判定合法性用 `[lo, hi]` 维护未闭合左括号数的上下界（`O(N)` 时间、`O(1)` 空间）；第二问面试官追问 **“请实际返回一个替换 `*` 后的合法括号串”** 时，使用 `open_stack` 与 `star_stack` 记录下标进行精确配对还原：

```python
from typing import Optional


def is_valid_wildcard_parens(s: str) -> bool:
    lo = hi = 0
    for ch in s:
        if ch == "(":
            lo += 1
            hi += 1
        elif ch == ")":
            lo = max(0, lo - 1)
            hi -= 1
        else:  # '*'
            lo = max(0, lo - 1)
            hi += 1
        if hi < 0:
            return False
    return lo == 0


def reconstruct_valid_parens(s: str) -> Optional[str]:
    """若合法则返回替换 '*' 后的具体有效括号串，否则返回 None。"""
    chars = list(s)
    open_stack: list[int] = []
    star_stack: list[int] = []

    for i, ch in enumerate(chars):
        if ch == "(":
            open_stack.append(i)
        elif ch == "*":
            star_stack.append(i)
        else:  # ')'
            if open_stack:
                open_stack.pop()
            elif star_stack:
                left_pos = star_stack.pop()
                chars[left_pos] = "("
            else:
                return None

    # 从右向左用靠后的 '*' 闭合剩余的 '('
    while open_stack and star_stack:
        if open_stack[-1] > star_stack[-1]:
            return None  # '*' 在 '(' 左侧，无法充当右括号
        open_stack.pop()
        right_pos = star_stack.pop()
        chars[right_pos] = ")"

    if open_stack:
        return None

    # 剩余未使用的 '*' 全部视为空串剔除
    return "".join(ch for ch in chars if ch != "*")
```
