---
slug: citadel-swe-vo-coderpad-nbbo-order-book-guide
enSlug: citadel-quant-swe-oa-coderpad-vo-guide
title: Citadel SWE CoderPad 与 VO 真题拆解：多交易所 BBO 与全市场 NBBO 订单簿引擎设计
date: 2026-12-01
topic: VO 现场面经
focus: Citadel / Trading Systems
readTime: 11 分钟
figure: /static/figures/citadel-vo-nbbo-orderbook.svg
figureAlt: Citadel SWE CoderPad 面试多交易所 BBO 与全市场合并 NBBO 订单簿插入及撤单架构图
summary: 深度还原 Citadel 软件工程（SWE）CoderPad 电面与 VO 核心交易系统真题：从只增模式 O(1) 多交易所 BBO / 全市场 NBBO 报价簿起步，平滑演进至支持撤单（Cancel）、改量与部分成交的价位聚合 + 懒删除双层极值堆完整 Python / C++ 实现。
tldr1: Citadel SWE 的 CoderPad 编程轮直接取材真实多市场行情聚合（Consolidated Market Data Feed），代码不仅要跑通样例，还必须经得起“加入撤单与成交后复杂度如何保持亚对数级”的连环追问。
tldr2: 基础只增场景（Append-Only Positive Orders）只需按 `exchange_id` 维护局部 `(best_bid, best_ask)` 并同步刷新全局极值，单次插入与 `get_exchange_bbo` / `get_nbbo` 均为严格 `O(1)`，且价格必须使用**定点整数 Tick（或整数美分）**严禁浮点比较。
tldr3: 进入撤单/成交 Follow-up 后，采用**订单明细表 `orders[oid]` + 交易所价位总量表 `level_qty` + 懒删除极值堆（或 C++ `std::map`）**架构，并注意在跨交易所碎片化市场中**绝不可假设全局 `NBBO Bid < NBBO Ask`**（跨市场瞬时倒挂 Crossed Market 完全合法）！
---

## 一、Citadel SWE 交易工程面考察内核

在美股多交易所生态（NASDAQ、NYSE、CBOE BZX 等十余家撮合中心并存）中，每家交易所各自拥有局部最优买卖报价 **BBO（Best Bid and Offer）**，而全市场所有交易所合并后的最高买价（National Best Bid）与最低卖价（National Best Offer）构成了监管与路由核心指标 **NBBO**。

Citadel 面试官喜欢用这道题做两级分层筛选：
- **前 15 分钟（Base Requirement）**：仅接收新增挂单 `(exchange_id, price, quantity, side)`，实现 `O(1)` 查询单所 BBO 与全局 NBBO；
- **后 25 分钟（Production Follow-up）**：引入 `order_id` 支持实时 `cancel_order(order_id)` 与 `reduce_order(order_id, fill_qty)`，要求当最优价位挂单被撤空时毫秒级自动回退至次优有效档位，并同步输出最优档位上的聚合总挂单量（Top-of-Book Aggregated Size）。

| 演进阶段 | 数据结构组合 | `add` / `cancel` 复杂度 | `get_bbo` / `get_nbbo` 复杂度 |
| --- | --- | --- | --- |
| **Stage 1：只增订单流** | 哈希表记录各所 `(max_bid, min_ask)` + 全局双变量 | `O(1)` / 不支持 | 严格 `O(1)` |
| **Stage 2：全生命周期 Python 版** | `order_map` + 价位量表 + 单所懒删除堆 + 全局单所最优懒删除堆 | 均摊 `O(log P + log E)` | 干净读 `O(1)`，均摊 `O(log P)` |
| **Stage 2：低延迟 C++20 版** | `unordered_map` + 单所 `std::map` 红黑树 + 全局 `multiset` / 堆 | 严格最坏 `O(log P + log E)` | 严格 `O(1)`（直接读 `rbegin()/begin()`） |

## 二、Stage 1：零冗余 `O(1)` 只增 BBO / NBBO 极速起手式

面试开局先确认两个关键前置条件：① 价格精度（例如保留两位小数则统一乘 `100` 转为整数 `price_ticks`，或直接输入整数 Tick）；② 某方向尚无任何挂单时的返回值约定（通常返回 `None`）。5 分钟内先落盘干净的 Stage 1 跑通基础测试，稳住基本盘：

```python
from dataclasses import dataclass
from typing import Dict, Optional, Tuple


@dataclass
class QuoteTop:
    best_bid: Optional[int] = None
    best_ask: Optional[int] = None


class AppendOnlyNBBOEngine:
    """Stage 1: 仅含正向新增挂单时的严格 O(1) BBO / NBBO 聚合器。"""

    def __init__(self) -> None:
        self.venues: Dict[str, QuoteTop] = {}
        self.global_top = QuoteTop()

    def add_order(
        self,
        exchange_id: str,
        price_ticks: int,
        quantity: int,
        order_type: str,
    ) -> None:
        if quantity <= 0:
            return
        v_top = self.venues.setdefault(exchange_id, QuoteTop())
        side = order_type.lower()

        if side == "bid":
            if v_top.best_bid is None or price_ticks > v_top.best_bid:
                v_top.best_bid = price_ticks
            if self.global_top.best_bid is None or price_ticks > self.global_top.best_bid:
                self.global_top.best_bid = price_ticks
        elif side == "ask":
            if v_top.best_ask is None or price_ticks < v_top.best_ask:
                v_top.best_ask = price_ticks
            if self.global_top.best_ask is None or price_ticks < self.global_top.best_ask:
                self.global_top.best_ask = price_ticks
        else:
            raise ValueError(f"Unknown order_type: {order_type!r}")

    def get_exchange_bbo(self, exchange_id: str) -> Tuple[Optional[int], Optional[int]]:
        v_top = self.venues.get(exchange_id)
        if v_top is None:
            return (None, None)
        return (v_top.best_bid, v_top.best_ask)

    def get_nbbo(self) -> Tuple[Optional[int], Optional[int]]:
        return (self.global_top.best_bid, self.global_top.best_ask)
```

## 三、Stage 2 核心重头戏：支持撤单、减量与档位聚合的完整引擎

当面试官追问 **“现在挂单会被撤销或成交消耗，且我们需要同时返回最优价与该价位的累计挂单量 `(price, total_qty)`，怎么改？”** 时，切忌每次 `get_nbbo()` 去遍历几十个交易所或排序价位字典！

我们构建两级**按价位聚合 + 懒删除（Lazy Deletion）优先队列**体系：
1. **单交易所侧 `VenueBook`**：
   - `bid_qty[price]` / `ask_qty[price]` 汇总该交易所对应价位上的剩余有效总量；
   - `bid_heap`（存 `-price` 实现大根堆）与 `ask_heap`（存 `+price` 小根堆）动态追踪该所的候选最优价；查询或变更时，若堆顶价格对应的 `qty == 0`，立即弹出丢弃！
2. **全市场聚合侧 `ConsolidatedOrderBook`**：
   - 维护全局大根堆 `global_bids`（存 `(-best_bid, exchange_id)`）与全局小根堆 `global_asks`（存 `(best_ask, exchange_id)`）；
   - 每当某个交易所的局部 BBO 发生改变时，将其最新局部最优压入全局堆；查询 `get_nbbo()` 时，弹出全局堆顶直到其价格与对应交易所当前实时局部最优价完全一致！

```python
import heapq
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple


@dataclass
class LiveOrder:
    order_id: str
    exchange_id: str
    side: str  # "bid" or "ask"
    price: int
    quantity: int


class VenueBook:
    def __init__(self) -> None:
        self.bid_qty: Dict[int, int] = {}
        self.ask_qty: Dict[int, int] = {}
        self.bid_heap: List[int] = []  # 存 -price
        self.ask_heap: List[int] = []  # 存 +price

    def apply_delta(self, side: str, price: int, delta_qty: int) -> None:
        if side == "bid":
            new_q = self.bid_qty.get(price, 0) + delta_qty
            if new_q <= 0:
                self.bid_qty.pop(price, None)
            else:
                if price not in self.bid_qty:
                    heapq.heappush(self.bid_heap, -price)
                self.bid_qty[price] = new_q
        else:
            new_q = self.ask_qty.get(price, 0) + delta_qty
            if new_q <= 0:
                self.ask_qty.pop(price, None)
            else:
                if price not in self.ask_qty:
                    heapq.heappush(self.ask_heap, price)
                self.ask_qty[price] = new_q

    def best_bid(self) -> Optional[Tuple[int, int]]:
        while self.bid_heap:
            px = -self.bid_heap[0]
            q = self.bid_qty.get(px, 0)
            if q > 0:
                return (px, q)
            heapq.heappop(self.bid_heap)
        return None

    def best_ask(self) -> Optional[Tuple[int, int]]:
        while self.ask_heap:
            px = self.ask_heap[0]
            q = self.ask_qty.get(px, 0)
            if q > 0:
                return (px, q)
            heapq.heappop(self.ask_heap)
        return None


class ConsolidatedOrderBook:
    """支持实时挂单、撤单、部分成交的跨交易所 BBO / NBBO 订单簿。"""

    def __init__(self) -> None:
        self.orders: Dict[str, LiveOrder] = {}
        self.venues: Dict[str, VenueBook] = {}
        self.global_bids: List[Tuple[int, str]] = []  # (-price, exchange_id)
        self.global_asks: List[Tuple[int, str]] = []  # (+price, exchange_id)

    def _sync_venue_to_global(self, exchange_id: str, side: str) -> None:
        vb = self.venues[exchange_id]
        if side == "bid":
            top = vb.best_bid()
            if top is not None:
                heapq.heappush(self.global_bids, (-top[0], exchange_id))
        else:
            top = vb.best_ask()
            if top is not None:
                heapq.heappush(self.global_asks, (top[0], exchange_id))

    def add_order(
        self,
        order_id: str,
        exchange_id: str,
        price: int,
        quantity: int,
        order_type: str,
    ) -> None:
        if quantity <= 0 or order_id in self.orders:
            return
        side = order_type.lower()
        order = LiveOrder(order_id, exchange_id, side, price, quantity)
        self.orders[order_id] = order

        vb = self.venues.setdefault(exchange_id, VenueBook())
        prev_top = vb.best_bid() if side == "bid" else vb.best_ask()
        vb.apply_delta(side, price, quantity)
        curr_top = vb.best_bid() if side == "bid" else vb.best_ask()

        if prev_top is None or (curr_top is not None and curr_top[0] != prev_top[0]):
            self._sync_venue_to_global(exchange_id, side)

    def reduce_or_cancel(self, order_id: str, cancel_qty: Optional[int] = None) -> bool:
        order = self.orders.get(order_id)
        if order is None:
            return False

        removed = order.quantity if (cancel_qty is None or cancel_qty >= order.quantity) else cancel_qty
        if removed <= 0:
            return False

        order.quantity -= removed
        if order.quantity == 0:
            del self.orders[order_id]

        vb = self.venues[order.exchange_id]
        prev_top = vb.best_bid() if order.side == "bid" else vb.best_ask()
        vb.apply_delta(order.side, order.price, -removed)
        curr_top = vb.best_bid() if order.side == "bid" else vb.best_ask()

        if prev_top != curr_top:
            self._sync_venue_to_global(order.exchange_id, order.side)
        return True

    def get_exchange_bbo(
        self, exchange_id: str
    ) -> Tuple[Optional[int], Optional[int]]:
        vb = self.venues.get(exchange_id)
        if vb is None:
            return (None, None)
        b = vb.best_bid()
        a = vb.best_ask()
        return (b[0] if b else None, a[0] if a else None)

    def get_nbbo(self) -> Tuple[Optional[int], Optional[int]]:
        best_bid_px: Optional[int] = None
        while self.global_bids:
            neg_px, exch = self.global_bids[0]
            px = -neg_px
            cur = self.venues[exch].best_bid()
            if cur is not None and cur[0] == px:
                best_bid_px = px
                break
            heapq.heappop(self.global_bids)

        best_ask_px: Optional[int] = None
        while self.global_asks:
            px, exch = self.global_asks[0]
            cur = self.venues[exch].best_ask()
            if cur is not None and cur[0] == px:
                best_ask_px = px
                break
            heapq.heappop(self.global_asks)

        return (best_bid_px, best_ask_px)
```

## 四、量化面试官最欣赏的 3 个交易微结构洞察

1. **跨交易所瞬时锁市/倒挂（Locked & Crossed NBBO）**：虽然单家交易所内部撮合引擎保证 `best_bid < best_ask`，但在微秒级网络延迟下，交易所 A 的 `best_bid = 10005` 完全可能短暂高于交易所 B 的 `best_ask = 10004`（这正是高频套利策略捕捉的信号）。因此全局聚合时**千万不要写 `assert nbbo_bid < nbbo_ask`**！
2. **缓存局部性优化（Low-Latency Cache Locality）**：若在 C++ 追问实盘微秒级优化，指出在活跃股票围绕平价上下几百个 Tick 窄幅波动的规律下，可用**定长环形数组（Flat Price-Indexed Ring Array）+ 位图前导零指令 `__builtin_clzll`** 取代红黑树 `std::map` 的随机堆指针跳转，将 L3 Cache Miss 降到接近零。
3. **简历深挖（Behavioral）高压应对法则**：Citadel 的 20 分钟项目深挖严禁只讲“用了 Kafka / Redis”，必须给出**量化瓶颈指标（如 P99 尾延迟从 `18ms` 降至 `1.4ms`）、当时排除了哪两个备选方案、以及当前方案在什么极端负载下仍会失效**。
