---
slug: linkedin-sde-vo-loop-concurrency-fx-dag-feed-guide
title: LinkedIn SDE 全流程 VO 面经精讲：峰值并发 Worker、带权并查集汇率图、阻塞链 DAG 与混合 Feed 流
date: 2026-11-06
topic: VO 现场面经
focus: LinkedIn / SWE Loop
readTime: 14 分钟
figure: /static/figures/linkedin-sde-vo-loop.svg
figureAlt: LinkedIn SDE 多轮终面峰值 Worker 调度、带权并查集汇率查询、带环检测阻塞链 DAG 与推拉结合信息流架构图
summary: 深度复盘斩获 LinkedIn SDE Offer 的全链路面试（Phone Screen + 多轮 Virtual Onsite）：详解多容量 Worker 最小规模扫描线、汇率转换从 BFS 到带权并查集 O(1) 高频查询优化、支持三色判环的加权任务阻塞链 DAG 最长路径、RAG 幻觉治理问答及职业社交推拉混合 Feed 系统设计。
tldr1: LinkedIn SDE 面试链路长、综合度高：除了 3 轮硬核 Coding（极其偏爱区间调度与有向图变体），还新增了 **LLM/RAG 原理与幻觉治理问答**，以及考察百万粉大 V 热点的 **社交关系与 Feed 流 System Design**。
tldr2: 汇率转换（Currency Conversion）基础分靠建双向倒数边跑 BFS；想拿 Strong Hire 必须在高频查询 Follow-up 中给出**带权并查集（Weighted Union-Find / 节点势能比值）**，将连通性判定与汇率换算从 `O(V + E)` 一步压至均摊 `O(α(V)) ≈ O(1)`！
tldr3: 任务阻塞链（Blocker Dependency Chain）求全局最长耗时路径时，真实输入可能是**多连通分量森林且混有死锁环**——必须采用 `0=未访问, 1=递归栈中, 2=已完成` 的三色记忆化搜索，在一次 `O(V + E)` 遍历中同时完成环路异常拦截与跨组件极值汇总。
---

## 一、LinkedIn SDE 全流程通关全景图

LinkedIn 的工程面试非常讲究 **“基础秒写 + Follow-up 多级架构升维”**：Coding 题本身往往是经典区间或图论模型，但面试官手里握着 3–4 个生产级扩展追问（例如单 Worker 多槽位复用、汇率实时刷新缓存失效、多连通分量带权阻塞链）。

| 阶段 | 核心考核模块 | 基础解法 → 满分升维方案 | 高频踩坑点 |
| --- | --- | --- | --- |
| **Phone Screen** | 最少 Worker 机器数 | 最小堆 `O(N log N)` → **端点精确平局扫描线 + 单机 `K` 并发槽位公式 `ceil(peak / K)`** | `end == next_start` 瞬时复用时，排序键未把释放事件 `-1` 排在占用 `+1` 之前 |
| **VO Coding 1** | 实时货币汇率换算 | 双向图 BFS → **带权并查集（势能树）`O(1)` 查询 + 版本号 TTL 缓存更新** | 忘记插反向边 `1.0 / rate`；自身查自身 `"USD" -> "USD"` 未校验货币是否已注册 |
| **VO Coding 2 + AI** | 任务 Blocker 最长耗时链 + RAG 幻觉防御 | 记忆化 DFS → **三色状态判环 + 带点权/边权森林全局关键路径（Critical Path）** | 只从单一节点出发漏掉非连通孤岛；遇到依赖环无限递归爆栈 |
| **VO Sys Design** | LinkedIn 职业动态 Feed 流 | 纯推/纯拉 → **普通连接写扩散（Push）+ 行业领袖读聚合（Pull）双轨混合架构** | 忽略双向好友（对称上限 3 万）与单向关注（无上限）的数据模型拆分 |

## 二、Phone Screen 真题：最少 Worker 数与多并发槽位扩展

### 边界复用控制与 `K` 槽位数学化归

给定任务区间列表 `tasks = [(start_i, end_i), ...]`：
- **追问 1（端点相接是否可复用）**：若前一个任务在时刻 `t` 结束，新任务恰好在时刻 `t` 开始，同一台 Worker 能否无缝接手？
  - 若**允许立即复用**（半开区间 `[start, end)`），排序事件 `(time, delta)` 时令释放事件 `delta = -1`、申请事件 `delta = +1`，元组默认比较 `(t, -1) < (t, +1)` 会**先释放再申请**，不会虚增峰值；
  - 若**不允许同刻复用**（闭区间 `[start, end]`），只需将释放事件排在申请事件之后（或放在 `end + 1`）即可一键切换！
- **追问 2（每台 Worker 可同时并行处理最多 `capacity` 个任务）**：设瞬时最大并发任务数为 `peak_tasks`，由于任意时刻并行任务彼此两两重叠，根据抽屉原理，最少需要的容量为 `capacity` 的 Worker 数量恒等于上取整 **`(peak_tasks + capacity - 1) // capacity`**！

```python
from typing import List, Sequence, Tuple


def min_workers_needed(
    tasks: Sequence[Tuple[int, int]],
    worker_capacity: int = 1,
    reuse_on_exact_boundary: bool = True,
) -> int:
    if worker_capacity <= 0:
        raise ValueError("worker_capacity must be positive")
    if not tasks:
        return 0

    events: List[Tuple[int, int, int]] = []
    # 三元组: (timestamp, tie_order, load_delta)
    release_rank = 0 if reuse_on_exact_boundary else 2
    acquire_rank = 1

    for start, end in tasks:
        events.append((start, acquire_rank, 1))
        events.append((end, release_rank, -1))

    events.sort()
    active_tasks = 0
    peak_tasks = 0
    for _, _, delta in events:
        active_tasks += delta
        if active_tasks > peak_tasks:
            peak_tasks = active_tasks

    return (peak_tasks + worker_capacity - 1) // worker_capacity
```

## 三、VO Coding 1：货币汇率图与带权并查集 `O(1)` 进阶

### 从单次 BFS 到高频百万 QPS 的带权并查集（Weighted DSU）

给定已知汇率三元组 `(base, quote, rate)` 表示 `1 base = rate quote`。
- 当读多写少、查询 QPS 极高时（且无套利矛盾汇率），没必要每次跑 `O(V + E)` 的 BFS！我们为每个连通分量选定一个基准根货币 `root`，在并查集中维护每个节点 `x` 相对于其父节点的倍率 `weight[x]`（满足 **`1 单位 x == weight[x] 单位 parent[x]`**）。
- 路径压缩时沿途累乘倍率，即可使每个货币直接指向根货币 `root`；查询任意 `(src, dst)` 时：
  - 若 `find(src) != find(dst)`（或任一货币未出现过），返回 `-1.0`；
  - 若同属一棵树：`1 src = weight[src] root`，`1 dst = weight[dst] root`，故 **`1 src = (weight[src] / weight[dst]) dst`**，查询耗时严格 `O(1)`！

```python
from typing import Dict, Iterable, List, Tuple


class CurrencyExchangeEngine:
    """基于带权并查集实现 O(alpha(V)) 超高速汇率转换与连通性判定。"""

    def __init__(self, quotes: Iterable[Tuple[str, str, float]] = ()) -> None:
        self.parent: Dict[str, str] = {}
        self.weight: Dict[str, float] = {}  # 1 key = weight[key] * parent[key]
        for u, v, rate in quotes:
            self.upsert_quote(u, v, rate)

    def _ensure(self, currency: str) -> None:
        if currency not in self.parent:
            self.parent[currency] = currency
            self.weight[currency] = 1.0

    def _find(self, x: str) -> Tuple[str, float]:
        """返回 (root, factor)，满足 1 x = factor * root。"""
        if self.parent[x] == x:
            return x, 1.0
        root, par_to_root = self._find(self.parent[x])
        self.parent[x] = root
        self.weight[x] *= par_to_root
        return root, self.weight[x]

    def upsert_quote(self, src: str, dst: str, rate: float) -> None:
        if rate <= 0:
            raise ValueError("Exchange rate must be positive.")
        self._ensure(src)
        self._ensure(dst)
        r_src, w_src = self._find(src)
        r_dst, w_dst = self._find(dst)
        if r_src != r_dst:
            # 已知 1 src = w_src * r_src 且 1 dst = w_dst * r_dst 且 1 src = rate * dst
            # 故 w_src * r_src = rate * w_dst * r_dst => 1 r_src = (rate * w_dst / w_src) * r_dst
            self.parent[r_src] = r_dst
            self.weight[r_src] = (rate * w_dst) / w_src

    def convert(self, src: str, dst: str, amount: float = 1.0) -> float:
        if src not in self.parent or dst not in self.parent:
            return -1.0
        if src == dst:
            return amount
        r_src, w_src = self._find(src)
        r_dst, w_dst = self._find(dst)
        if r_src != r_dst:
            return -1.0
        return amount * (w_src / w_dst)
```

> 动态汇率刷新讨论：若面试官继续追问“实时行情每秒更新已有边权（此时并查集无法原地解绑旧边）怎么办？”，立即回答：**以 ~150 种法币的现实规模，后台行情线程每隔 `100ms` 用 Floyd-Warshall 或以 USD/EUR 枢纽货币重算一张不可变快照矩阵（Immutable Snapshot Matrix），前台读线程通过原子指针无锁读取最新快照，兼顾微秒级读取与实时更新零脏读！**

## 四、VO Coding 2 + AI 轮：带权任务阻塞链 DAG 与 RAG 幻觉治理

### 1. 支持死锁环检测与多连通分量的最长耗时链

给定任务集合 `durations[task_id]`（基础版无耗时即全设为 `1`）以及依赖对 `(blocker, dependent)`，求整个项目森林中最长的串行阻塞链总耗时；若图中存在循环依赖（死锁环），立即抛出异常或返回 `-1`。

```python
from typing import Dict, Iterable, List, Tuple


def longest_blocker_chain(
    durations: Dict[str, int],
    dependencies: Iterable[Tuple[str, str]],
) -> int:
    """
    durations: {task_id: cost} (若单纯计节点数，传入全 1 即可)
    dependencies: [(u, v), ...] 表示 u 阻塞 v (u -> v)
    存在环路返回 -1；空图返回 0。
    """
    if not durations:
        return 0

    adj: Dict[str, List[str]] = {u: [] for u in durations}
    for u, v in dependencies:
        adj.setdefault(u, []).append(v)
        adj.setdefault(v, [])
        durations.setdefault(u, 1)
        durations.setdefault(v, 1)

    # 0 = 未访问, 1 = 当前递归路径中(遇之即成环), 2 = 已完成计算
    color: Dict[str, int] = {u: 0 for u in adj}
    memo: Dict[str, int] = {}

    def dfs(u: str) -> int:
        state = color[u]
        if state == 1:
            return -1  # 检测到循环阻塞环
        if state == 2:
            return memo[u]

        color[u] = 1
        max_downstream = 0
        for nxt in adj[u]:
            sub = dfs(nxt)
            if sub == -1:
                return -1
            if sub > max_downstream:
                max_downstream = sub

        color[u] = 2
        memo[u] = durations[u] + max_downstream
        return memo[u]

    global_best = 0
    for node in adj:
        res = dfs(node)
        if res == -1:
            return -1
        if res > global_best:
            global_best = res

    return global_best
```

### 2. LLM / RAG 与降低幻觉（Hallucination）结构化答题框架

在 LinkedIn 新增的 AI 基础问答中，按 **“事前数据检索 → 事中解码约束 → 事后归因校验”** 五层漏斗作答最有条理：
1. **RAG vs Fine-Tuning 边界**：需要实时私有知识（如最新职位库、用户动态）、强引用溯源与细粒度 ACL 权限隔离时必选 **RAG**；需要固化特定输出语态、领域 DSL 格式或压缩长 Prompt 指令开销时选 **SFT/LoRA**。
2. **检索层降噪**：采用 `Dense Embedding + BM25 稀疏关键词` 混合召回后接 **Cross-Encoder Reranker**，并设定最低相关度阈值——检索不到高置信片段时直接触发拒答（Abstention），不把无关噪声喂进上下文。
3. **生成与事后校验层**：降低采样 `temperature`，强制输出带 `[doc_id]` 行内引用；高敏场景在出口挂接轻量 **NLI（自然语言推理蕴含检测）Verifier**，校验每句断言是否被源文档片段逻辑蕴含（Entailed）。

## 五、VO System Design：LinkedIn 职业社交与个性化 Feed 流核心架构

1. **双图关系分离建模**：LinkedIn 同时存在**双向一度连接（Connections，上限 30,000，强对称事务）**与**单向关注（Followers，高管/公司主页可达千万级，非对称）**，存储上拆分为按 `member_id` 分片的双向邻接表与单向粉丝表。
2. **推拉结合（Hybrid Fanout）防热点雪崩**：
   - 普通用户（连接+粉丝 `< 5,000`）发帖走 **异步写扩散（Fanout-on-Write）**：经 Kafka 将 `(post_id, author_id, ts)` 推入活跃好友的内存 Timeline Inbox Cache；
   - 行业领袖/大型企业号（粉丝 `>= 5,000`）发帖**禁止写扩散**，仅写入其个人 Outbox；用户下拉刷新首页时走 **读时合并（Fanout-on-Read）**，并发拉取个人 Inbox 与所关注大 V 的最近动态流进行归并。
3. **两阶段重排与权限游标分页**：从归并候选池（~500 条）先经轻量逻辑回归/GBDT 初筛，再送入深度精排模型（融合一度/二度社交亲密度、行业匹配度与互动率），配合加密 `(score, post_id)` 复合游标分页与可见性 ACL 过滤（`Public` / `Connections-Only`）稳定支撑十万级并发读取。
