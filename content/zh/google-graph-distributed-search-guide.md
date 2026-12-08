---
slug: google-graph-distributed-search-guide
title: Google L4/L5 图论与分布式搜索面试全景指南：从双向 BFS 到倒排索引分片
date: 2026-11-23
topic: 算法与分布式系统
focus: Google
readTime: 9 分钟
figure: /static/figures/google-graph-search.svg
figureAlt: 分布式倒排索引 Scatter-Gather 架构与图遍历核心模式图
summary: 系统拆解 Google L4/L5 面试中最常出现的两类高区分度考核：复杂图论建模（状态扩展 Dijkstra、双向 BFS、动态连通性）与大规模分布式倒排搜索的尾延迟控制。
tldr1: Google Coding 极少直接给出标准图结构，核心难点在于把模糊业务需求抽象成“状态图 + 边权”。
tldr2: 无权最短路且起终点明确时，双向 BFS 可将搜索空间从 O(b^d) 压缩到 O(b^(d/2))。
tldr3: L5 分布式搜索设计优先采用按文档分片（Document-Partitioned）+ Hedged Reads，避免单分片长尾拖垮 P99。
---

## 一、Google Coding 轮次为什么高频考察图论建模

Google 面试官偏爱开放式、偏抽象的题干：题目往往不会明说“给你一张有向图”，而是描述成**汇率换算、依赖任务排期、权限继承链或带预算的路线规划**。能否在 3 分钟内识别出隐式图结构并确定状态维度，决定了整场面试的上限。

### 四类高频图模型速查表

| 业务特征描述 | 对应图论抽象 | 首选算法与复杂度 |
| --- | --- | --- |
| 最少步数、无边权、单源或已知双端 | 无权图最短路径 | 双向 BFS，`O(b^(d/2))` |
| 带非负费用且允许最多 K 次跳步/打折 | 分层状态图最短路 | Dijkstra + `(node, rem_k)`，`O((V·K + E·K) log(V·K))` |
| 依赖顺序、是否存在循环依赖 | 有向无环图（DAG） | Kahn 拓扑排序（入度队列），`O(V + E)` |
| 动态加边后频繁查询两点是否连通 | 动态无向连通分量 | 路径压缩 + 按秩合并 Union-Find，近 `O(1)` |

## 二、核心代码模板：状态扩展 Dijkstra（带步数/预算约束）

当题目引入额外维度约束（如“最多换乘 K 次”或“中途最多经过 K 个高危节点”）时，切忌只用一个 `visited[node]` 布尔数组，而要维护 `best[node][state]`：

```python
import heapq
from collections import defaultdict
from typing import Dict, List, Tuple


def shortest_path_with_budget(
    n: int,
    edges: List[Tuple[int, int, int, int]],
    src: int,
    dst: int,
    max_cost: int,
) -> int:
    """
    Find minimum travel time from src to dst without exceeding max_cost.
    Each edge is (u, v, travel_time, fee).
    """
    graph: Dict[int, List[Tuple[int, int, int]]] = defaultdict(list)
    for u, v, t, fee in edges:
        graph[u].append((v, t, fee))

    # Track minimum fee needed to reach node at an earlier (smaller) travel_time.
    # Because heap pops strictly increasing travel_time, any future visit with
    # higher-or-equal fee is strictly dominated and can be pruned.
    min_fee_seen = [max_cost + 1] * n
    pq: List[Tuple[int, int, int]] = [(0, 0, src)]  # (time, fee, node)

    while pq:
        cur_time, cur_fee, u = heapq.heappop(pq)
        if u == dst:
            return cur_time
        if cur_fee >= min_fee_seen[u]:
            continue
        min_fee_seen[u] = cur_fee

        for v, dt, dfee in graph[u]:
            next_fee = cur_fee + dfee
            if next_fee <= max_cost and next_fee < min_fee_seen[v]:
                heapq.heappush(pq, (cur_time + dt, next_fee, v))

    return -1
```

## 三、L5 系统设计加分项：分布式倒排索引的尾延迟治理

如果进入 System Design 环节讨论大规模搜索（如设计文档/代码搜索引擎），面试官通常会顺着 **Scatter-Gather（扇出聚合）** 追问三个生产级问题：

1. **按词分片（Term-Partitioned）还是按文档分片（Document-Partitioned）？**
   生产引擎几乎一律采用**按文档分片**：虽然每次查询需要广播给所有分片并做 Top-K 归并，但它天然隔离单分片故障，且不会出现热门词把单台机器打爆的问题。
2. **如何把 100 个分片的 P99 尾延迟压到 120ms 以内？**
   结合 **WAND（Weak AND）动态早停裁剪**减少单分片打分文档数，并在 Coordinator 侧启用 **Hedged Requests**（如果某分片超过 P95 阈值 40ms 未回，立刻向备份副本发起二次探测，取先到者）与可降级超时截断（98% 分片返回即出结果）。
3. **增量写入与实时检索如何平衡？**
   新写入文档先进入内存小型倒排段（Near-Real-Time Segment），后台周期性执行类似 LSM-Tree 的分段归并（Segment Merge）与删除位图清理。

## 四、面试高频追问快答

- **问：如果图非常大，无法一次性装进单机内存怎么办？**
  答：将邻接表按节点 ID 哈希或社区聚类（Graph Partitioning）切分到多机，采用 Pregel / BSP 超步消息传递模型，同时在高频边入口引入本地热点顶点缓存减少跨机 RPC。
- **问：面试中遇到图论题如何避免漏掉边界？**
  答：动笔前明确确认 4 件事——是否有向、是否有负权边或零权环、是否允许自环/重边、以及起终点相同或不可达时的约定返回值。
