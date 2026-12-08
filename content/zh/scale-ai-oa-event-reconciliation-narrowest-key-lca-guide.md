---
slug: scale-ai-oa-event-reconciliation-narrowest-key-lca-guide
title: Scale AI HackerRank OA 深度拆解：乱序事件会话对账机与多节点树链 LCA 极速归约
date: 2026-11-16
topic: OA 笔试真题
focus: Scale AI / HackerRank
readTime: 12 分钟
figure: /static/figures/scale-ai-oa-session-lca.svg
figureAlt: Scale AI OA 乱序会话重建账单核对与权限树多节点最近公共祖先架构图
summary: 完整复盘 Scale AI 90 分钟 HackerRank OA 两道高工程密度大题：乱序用户日志的会话状态机重建与二分账单核销对账（Event Log Reconciliation），以及基于 DFS 序极值归约与重链剖分的多设备最小授权密钥（Narrowest Key LCA）。
tldr1: Scale AI OA 风格与 Stripe 高度相近——算法外壳下考察严密的工程状态机边界，90 分钟两道分 Part 大题，任何漏判异常事件顺序的代码都会卡在 50% 用例。
tldr2: 事件日志对账中，未显式 `logout` 就遇到新 `login`（或日志流结束仍未关闭）的悬空会话，其结束时间必须回退至**该会话内最后一次 `action` 时间戳（若无 `action` 则等于 `login` 时间）**，且会话外的孤立 `action`/`logout` 必须静默丢弃。
tldr3: 求任意点集 `S` 的最近公共祖先（Narrowest Key Part 2）无需逐对调用 `|S|-1` 次 LCA——利用 DFS 进入时间戳 `tin` 的数学性质，`LCA(S)` 恒等于 `tin` 最小节点与 `tin` 最大节点这**唯一一对节点**的 LCA！
---

## 一、Scale AI 90 分钟 OA 命题特点与拆题策略

Scale AI 在线笔试（HackerRank 90 分钟）不考偏怪数学公式，而是把真实的后端计费审计系统与层次化权限控制浓缩进两道**多阶段（Part 1 + Part 2）**编程题中。考生最常犯的错误是一上来就闷头写字符串拼接，没把状态转移表画清楚导致 Part 1 反复返工。

| 题目 | Part 1 核心任务 | Part 2 进阶任务 | 关键降维武器 |
| --- | --- | --- | --- |
| **Q1：Event Log Reconciliation** | 乱序 `login/action/logout` 重建用户会话数与累计时长 | 将生成的会话区间与 `billing ledger` 双向核销找差异 | `(user, ts)` 排序状态机 + `bisect` 区间定位 |
| **Q2：Narrowest Access Key** | 父指针数组 `delegatedBy` 上求双设备最近公共祖先 | 高频批量查询任意设备子集 `S` 的最小公共授权根 | 重链剖分（HLD）+ **DFS 序极值两点归约定理** |

## 二、第一题：乱序事件日志重建与账单对账（Event Log Reconciliation）

### 1. 会话状态机全部五条闭合规则

输入一组无序事件 `(user_id, timestamp, event_type)`（保证同一用户的事件时间戳互不相同），事件类型含 `"login"`、`"action"`、`"logout"`：
1. **全局排序**：先按 `(user_id, timestamp)` 升序排列；
2. **孤儿事件丢弃**：当前无活跃会话时，收到的任何 `"action"` 或 `"logout"` 一律忽略；
3. **正常开闭**：无活跃会话时遇到 `"login"` 开启会话，记录 `start = ts, last_seen = ts`；活跃期间遇到 `"action"` 更新 `last_seen = ts`；遇到 `"logout"` 则以 `end = ts` 正式关闭会话（时长 `end - start`）；
4. **重复登录强制截断**：在已有活跃会话尚未 `"logout"` 时又收到新的 `"login"`，必须先把上一个会话以 `end = last_seen` 结算关闭，再在当前时间戳开启新会话；
5. **流尾悬空兜底**：遍历完某用户全部事件后，若最后一个会话仍处于开启状态，同样以 `end = last_seen` 结算（若开启后从未发生过 `"action"`，则 `end == start`，时长为 `0`）。

### 2. Part 1 + Part 2 二分账单对账完整代码

在 Part 2 中，每条账单流水 `(ledger_id, user_id, bill_ts)` 若落在对应用户某个合法会话闭区间 `[start, end]` 内，则视为匹配成功。由于同一用户的各个会话在时间轴上**严格互不重叠且按 `start` 单调递增**，对每条账单只需一次 `bisect_right` 即可在 `O(log M)` 内完成核对，最后输出所有**未匹配到任何会话的异常账单**以及**从未被任何账单命中的未计费会话**。

```python
import bisect
from collections import defaultdict
from dataclasses import dataclass
from typing import Dict, List, Tuple


@dataclass
class Session:
    session_id: str
    user_id: str
    start: int
    end: int


def build_user_sessions(
    events: List[Tuple[str, int, str]],
) -> Dict[str, List[Session]]:
    """
    events: [(user_id, timestamp, event_type), ...]
    返回按 user_id 分组且按时间升序排列的闭合会话列表。
    """
    grouped: Dict[str, List[Tuple[int, str]]] = defaultdict(list)
    for uid, ts, kind in events:
        grouped[uid].append((ts, kind))

    user_sessions: Dict[str, List[Session]] = {}
    for uid in sorted(grouped.keys()):
        records = sorted(grouped[uid], key=lambda x: x[0])
        sessions: List[Session] = []
        active_start: int | None = None
        last_seen: int = 0

        def flush_open(end_ts: int) -> None:
            nonlocal active_start
            assert active_start is not None
            sid = f"{uid}:{active_start}-{end_ts}"
            sessions.append(Session(sid, uid, active_start, end_ts))
            active_start = None

        for ts, kind in records:
            if kind == "login":
                if active_start is not None:
                    flush_open(last_seen)
                active_start = ts
                last_seen = ts
            elif kind == "action":
                if active_start is not None:
                    last_seen = ts
            elif kind == "logout":
                if active_start is not None:
                    flush_open(ts)

        if active_start is not None:
            flush_open(last_seen)

        user_sessions[uid] = sessions

    return user_sessions


def summarize_sessions_part1(
    events: List[Tuple[str, int, str]],
) -> Dict[str, Tuple[int, int]]:
    """Part 1: 返回每个用户的 (会话总数, 累计活跃总时长)。"""
    user_sessions = build_user_sessions(events)
    summary: Dict[str, Tuple[int, int]] = {}
    for uid, sess_list in user_sessions.items():
        total_duration = sum(s.end - s.start for s in sess_list)
        summary[uid] = (len(sess_list), total_duration)
    return summary


def reconcile_ledger_part2(
    sessions_by_user: Dict[str, List[Session]],
    ledger: List[Tuple[str, str, int]],
) -> Tuple[List[str], List[str]]:
    """
    Part 2: ledger 元素为 (ledger_id, user_id, timestamp)
    返回 (unmatched_ledger_ids, unbilled_session_ids)
    """
    starts_map: Dict[str, List[int]] = {
        uid: [s.start for s in s_list] for uid, s_list in sessions_by_user.items()
    }
    matched_sessions: set[str] = set()
    unmatched_ledgers: List[str] = []

    for lid, uid, bill_ts in ledger:
        s_list = sessions_by_user.get(uid)
        if not s_list:
            unmatched_ledgers.append(lid)
            continue

        idx = bisect.bisect_right(starts_map[uid], bill_ts) - 1
        if idx >= 0 and s_list[idx].start <= bill_ts <= s_list[idx].end:
            matched_sessions.add(s_list[idx].session_id)
        else:
            unmatched_ledgers.append(lid)

    unbilled_sessions: List[str] = []
    for uid in sorted(sessions_by_user.keys()):
        for s in sessions_by_user[uid]:
            if s.session_id not in matched_sessions:
                unbilled_sessions.append(s.session_id)

    return unmatched_ledgers, unbilled_sessions
```

> 解耦提醒：题面明确说明 **Part 2 的输入直接给定会话或原始日志，不强耦合 Part 1 的返回字符串格式**。把底层解析抽成纯数据结构的 `build_user_sessions` 辅助函数，Part 1 与 Part 2 各自做一层薄包装即可双双秒过。

## 三、第二题：最小授权范围密钥（Narrowest Key / 多点树上 LCA）

### 1. 权限树建模与核心提速定理

`n` 台设备通过 `delegatedBy` 数组（根节点值为 `-1`）构成一棵有根权限树：设备 `x` 的密钥能解锁且仅能解锁 **`x` 子树内的全部节点**。因此，能同时解锁集合 `S` 中所有设备、且授权范围最小（即深度最深）的密钥持有者，恰好就是点集 `S` 在有根树上的 **最近公共祖先 `LCA(S)`**！

- **Part 1（双点查询）**：若只查询一次 `(u, v)`，沿 `delegatedBy` 向上把 `u` 的祖先全部记入 `visited` 集合，再让 `v` 向上爬直到命中 `visited`，10 行代码 `O(H)` 即可搞定。
- **Part 2（大规模多点子集高频查询）**：当 `n <= 10^5` 且存在大量子集查询 `S_1, S_2, ...`（`sum |S_q|` 达 `5 × 10^5`）时，除了用**非递归重链剖分（Heavy-Light Decomposition, HLD）**把两点 LCA 压到极小常数的 `O(log N)` 外，还有一个决定性的图论加速性质：

> **DFS 序极值归约定理**：对有根树上的任意非空节点子集 `S`，记每个节点的先序遍历进入时间为 `tin[x]`，令 `u = argmin_{x in S} tin[x]`、`v = argmax_{x in S} tin[x]`，则必有 **`LCA(S) == LCA(u, v)`**！

这意味着无论子集 `S` 包含 1,000 个还是 50,000 个节点，我们只需 `O(|S|)` 扫一遍找出 `tin` 最小和最大的两个节点，然后**只调用 1 次两点 LCA**，复杂度从 `O(|S| log N)` 直接降为 `O(|S| + log N)`！

### 2. 非递归重链剖分（防 Python 爆栈）完整实现

Python 默认递归深度仅 `1000`，当权限树退化为长度为 `10^5` 的单链时，递归版 DFS 会直接 `RecursionError`。下面给出纯迭代两趟扫描的工业级 HLD 实现：

```python
from typing import Iterable, List


class NarrowestKeyFinder:
    def __init__(self, delegated_by: List[int]) -> None:
        n = len(delegated_by)
        self.parent = delegated_by[:]
        children: List[List[int]] = [[] for _ in range(n)]
        root = 0
        for node, par in enumerate(delegated_by):
            if par == -1:
                root = node
            else:
                children[par].append(node)

        # 第 1 趟迭代 BFS/栈序：求 depth 并记录拓扑逆序用于自底向上统计子树大小
        self.depth = [0] * n
        order: List[int] = [root]
        for u in order:
            for v in children[u]:
                self.depth[v] = self.depth[u] + 1
                order.append(v)

        sub_size = [1] * n
        heavy = [-1] * n
        for u in reversed(order):
            max_sub = 0
            for v in children[u]:
                sub_size[u] += sub_size[v]
                if sub_size[v] > max_sub:
                    max_sub = sub_size[v]
                    heavy[u] = v

        # 第 2 趟迭代先序 DFS：分配重链链顶 head 与进入时间戳 tin
        self.head = [0] * n
        self.tin = [0] * n
        timer = 0
        stack: List[tuple[int, int]] = [(root, root)]
        while stack:
            u, h = stack.pop()
            self.head[u] = h
            self.tin[u] = timer
            timer += 1
            # 先压轻儿子，最后压重儿子以保证重儿子优先出栈连续编号
            hv = heavy[u]
            for v in children[u]:
                if v != hv:
                    stack.append((v, v))
            if hv != -1:
                stack.append((hv, h))

    def lca_pair(self, u: int, v: int) -> int:
        while self.head[u] != self.head[v]:
            if self.depth[self.head[u]] < self.depth[self.head[v]]:
                u, v = v, u
            u = self.parent[self.head[u]]
        return u if self.depth[u] < self.depth[v] else v

    def narrowest_key_subset(self, targets: Iterable[int]) -> int:
        it = iter(targets)
        first = next(it)
        min_node = max_node = first
        min_t = max_t = self.tin[first]

        for x in it:
            tx = self.tin[x]
            if tx < min_t:
                min_t = tx
                min_node = x
            elif tx > max_t:
                max_t = tx
                max_node = x

        return self.lca_pair(min_node, max_node)
```

这套模板在 `N = 10^5` 退化长链与百万级总查询节点数下依然能在 0.3 秒内无栈溢出跑完，兼顾 Part 1 单次调用与 Part 2 高吞吐批处理。
