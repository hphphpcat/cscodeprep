---
slug: databricks-vo-transport-tictactoe-automl-guide
title: Databricks 四轮 VO 复盘精讲：成本感知运输问题、MxN TicTacToe AI 与 AutoML 系统设计
date: 2026-11-30
topic: VO 现场面经
focus: Databricks / SDE VO
readTime: 13 分钟
figure: /static/figures/databricks-vo-transport-tictactoe-automl.svg
figureAlt: Databricks 四轮 VO 成本感知运输问题、MxN TicTacToe AI 与 AutoML 系统设计架构图
summary: 完整复盘 Databricks 四轮 VO：算法轮 Transportation Problem 从 BFS 寻路到成本感知最短路的 Follow-up 演进、Coding 轮 MxN TicTacToe 类的落子与胜负判定及 AI 自动落子扩展、Behavioral 轮的 STAR 项目深挖，以及压轴 System Design 轮的黑盒 AutoML 服务架构。
tldr1: Databricks VO 的算法题本身不难，但 follow-up 极深——运输问题基础版 BFS 找路径，进阶版每种运输方式有不同 cost 时求最小成本路径，本质升级为 Dijkstra / Uniform-Cost Search。
tldr2: MxN TicTacToe 的胜负判定别在每次 move 后全盘重扫——维护每行、每列、两条对角线的计数，落子时只更新该位置影响的行列对角线即可做到 O(1) 判定。
tldr3: AutoML 系统设计是整场最硬的一轮，需要覆盖 API 接口、数据库 schema、训练任务调度、实验与模型版本管理、多租户隔离——只有 ML platform / data infra 经验的人才能把细节讲落地。
---

## 一、Databricks 四轮 VO 全景与考核画像

Databricks 的软件工程师终面通常四轮：Algorithm、Coding、Behavioral、System Design。整体题目不刁钻，但 **follow-up 深**——停留在刷题思维会在追问时露怯。System Design 围绕 Databricks 的 ML 平台场景（AutoML）展开，是决定录用的一轮。

| 轮次 | 题目 | 核心考点 | Follow-up 深入点 |
| --- | --- | --- | --- |
| **Algorithm** | Transportation Problem | BFS 寻路 | 每种方式有 cost → 最小成本路径；避免重复计算 |
| **Coding** | MxN TicTacToe `move(i,j)` | 状态管理 + 胜负判定 + 玩家切换 | `isAI` 自动落子模式 |
| **Behavioral** | 项目深挖 | STAR 框架 | 技术难点、决策、个人贡献、结果 |
| **System Design** | Black-box AutoML Service | API、DB schema、调度、版本、隔离 | 训练调度、实验存储、模型版本、多租户 |

## 二、Algorithm Round：Transportation Problem（成本感知最短路）

### 基础版 BFS → 进阶版 Dijkstra / UCS

给定多种 transportation methods（不同运输方式/路径），求起点到终点的可行路径并计算成本。基础版用 BFS 找路径即可；进阶版**每种方式有不同 cost**，求最小成本路径——本质是带权最短路，用 Dijkstra（或代价一致的 Uniform-Cost Search）。

```python
import heapq
from typing import Dict, List, Tuple


def min_cost_transport(
    graph: Dict[str, List[Tuple[str, int]]],
    start: str,
    end: str,
) -> Tuple[int, List[str]]:
    """
    graph: {node: [(neighbor, cost), ...]}
    返回 (最小成本, 对应路径)；不可达返回 (-1, [])
    """
    if start == end:
        return 0, [start]

    # Dijkstra + 记录前驱以重建路径
    dist: Dict[str, int] = {start: 0}
    prev: Dict[str, str] = {}
    pq: List[Tuple[int, str]] = [(0, start)]
    visited = set()

    while pq:
        cost, node = heapq.heappop(pq)
        if node in visited:
            continue
        visited.add(node)
        if node == end:
            break
        for nxt, w in graph.get(node, []):
            nd = cost + w
            if nd < dist.get(nxt, float("inf")):
                dist[nxt] = nd
                prev[nxt] = node
                heapq.heappush(pq, (nd, nxt))

    if end not in dist:
        return -1, []

    # 重建路径
    path = [end]
    while path[-1] != start:
        path.append(prev[path[-1]])
    path.reverse()
    return dist[end], path
```

**Follow-up 应对**：
1. **如何记录每条路径成本**：在图的邻接表里为每条边存 `(neighbor, cost)`；Dijkstra 的 `dist` 数组天然记录到每个节点的最小成本。
2. **路径很多如何避免重复计算**：Dijkstra 的 `visited` 集合保证每个节点只被确定一次最短路，避免重复扩展；若查询频繁可引入 memoization 缓存节点到终点/起点的最短距离。
3. **BFS 如何扩展为 cost-aware search**：把 BFS 的 FIFO 队列换成按累计成本排序的优先队列即 UCS；若所有边权为 1，UCS 退化为 BFS。

## 三、Coding Round：MxN TicTacToe（含 AI 模式）

### O(1) 胜负判定与玩家切换

实现 `MxN` 棋盘 TicTacToe，核心方法 `move(i, j)`：当前玩家在 `(i,j)` 落子，更新棋盘、打印 board、判断当前玩家是否获胜。构造函数增加 `isAI` 参数控制 AI 自动落子。

**O(1) 胜负判定**：维护每行、每列、两条对角线的计数（分别记录 `X` 与 `O` 的个数），落子时只更新该位置影响的行/列/对角线计数，检查是否达到获胜长度（行满 `N` 或列满 `M` 或对角线满 `min(M,N)`）。注意 MxN 棋盘胜负规则常为「连成一线」即赢，长度取当前行/列/对角线的满长。

```python
from typing import List, Optional


class TicTacToe:
    def __init__(self, m: int, n: int, is_ai: bool = False) -> None:
        self.m = m
        self.n = n
        self.is_ai = is_ai
        self.board: List[List[str]] = [["" for _ in range(n)] for _ in range(m)]
        self.rows: List[List[int]] = [[0, 0] for _ in range(m)]      # [X, O]
        self.cols: List[List[int]] = [[0, 0] for _ in range(n)]
        self.diag: List[int] = [0, 0]
        self.anti_diag: List[int] = [0, 0]
        self.player = 0  # 0 -> 'X', 1 -> 'O'

    def _symbol(self) -> str:
        return "X" if self.player == 0 else "O"

    def move(self, i: int, j: int) -> Optional[str]:
        if not (0 <= i < self.m and 0 <= j < self.n) or self.board[i][j] != "":
            raise ValueError("Invalid move")

        p = self.player
        self.board[i][j] = self._symbol()
        self.rows[i][p] += 1
        self.cols[j][p] += 1
        if i == j:
            self.diag[p] += 1
        if i + j == self.n - 1:
            self.anti_diag[p] += 1

        self._print_board()

        win_len = self.n if self.m == 1 else (self.m if self.n == 1 else min(self.m, self.n))
        won = (
            self.rows[i][p] == win_len
            or self.cols[j][p] == win_len
            or self.diag[p] == win_len
            or self.anti_diag[p] == win_len
        )

        winner = self._symbol()
        self.player = 1 - self.player  # 切换玩家
        return winner if won else None

    def ai_move(self) -> None:
        """AI 模式：扫描第一个空位落子（可替换为 minimax / 启发式）。"""
        if not self.is_ai:
            return
        for i in range(self.m):
            for j in range(self.n):
                if self.board[i][j] == "":
                    self.move(i, j)
                    return

    def _print_board(self) -> None:
        for row in self.board:
            print("|".join(c if c else " " for c in row))
```

> **要点**：① 状态管理清晰（board + 行/列/对角线计数分离）；② 玩家切换在判定后执行；③ `isAI=True` 时 `ai_move()` 自动落子（面试可用第一个空位，进阶可讲 minimax 或启发式）。追问「平局 / 未结束」状态时，检查是否还有空位即可判断。

## 四、Behavioral Round：STAR 项目深挖

围绕简历深挖经典问题：最有挑战的项目、技术难点、如何解决、团队冲突、为何加入 Databricks。用 STAR 梳理每个项目：**技术挑战 → 决策过程 → 个人贡献 → 最终结果**，避免泛泛而谈。

## 五、System Design：Black-box AutoML Service（压轴）

### 需求与容量估算

设计一个黑盒 AutoML 服务：用户上传数据集与目标，系统自动完成特征处理、模型选择、超参搜索并产出可部署模型。先估算：日活任务数、单任务训练时长（分钟到小时）、GPU/CPU 资源池规模，再定架构。

### 核心设计要点

1. **API 接口设计**：
   - `POST /jobs` 提交训练任务（返回 `job_id`）；
   - `GET /jobs/{id}` 查询状态（`QUEUED → RUNNING → SUCCEEDED/FAILED`）；
   - `GET /jobs/{id}/model` 获取模型产物与评估指标；
   - `POST /models/{id}/predict` 在线推理（可选）。
2. **数据库 schema 设计**：拆 `experiments`（实验元数据）、`runs`（每次训练 run 的配置、指标、状态、产物路径）、`artifacts`（模型与评估文件，存对象存储并记录 URL）、`models`（已注册模型的版本与血缘 lineage）。
3. **训练任务调度**：K8s 集群 + GPU 资源池，任务队列按优先级与租户配额调度；训练任务无状态化，崩溃可重试；超参搜索用并行 trial 并早停（early stopping）。
4. **实验与模型版本管理**：每次 run 记录超参、数据版本、代码 commit 与评估指标；Model Registry 维护版本 lineage，支持回滚与 A/B。
5. **多租户隔离**：按租户做命名空间/配额隔离；数据访问走租户级 ACL；不同租户任务资源与存储隔离，避免串扰。

**面试官关注点**：系统能否真正落地（调度、存储、版本、隔离四件事是否都讲到位），而非画一个漂亮但空洞的架构图。若没有 ML platform 背景，务必提前补足「训练调度 + artifact 存储 + model registry」这条主线。
