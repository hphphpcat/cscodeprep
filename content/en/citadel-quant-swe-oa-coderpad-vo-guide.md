---
slug: citadel-quant-swe-oa-coderpad-vo-guide
zhSlug: citadel-swe-vo-coderpad-nbbo-order-book-guide
title: Citadel & Citadel Securities SWE Guide (2026/2027): HackerRank OA & CoderPad NBBO Order Book VO
date: 2026-12-02
topic: Quant & Low-Latency
focus: Citadel / Quant SWE
readTime: 14 min read
figure: /static/figures/citadel-vo-nbbo-orderbook.svg
figureAlt: Citadel SWE CoderPad multi-exchange BBO and consolidated NBBO order book architecture diagram
summary: Technical breakdown of Citadel and Citadel Securities 2026/2027 Software Engineer interviews: 65-minute HackerRank OA algorithmic reductions (DSU palindrome orbits & 10^9 coordinate compression sweep-line) and live CoderPad multi-exchange NBBO order book design.
tldr1: Citadel's 2-question HackerRank OA sets `N <= 2·10^5` and coordinate spans up to `10^9` with zero partial-credit tolerance for `O(N^2)` solutions — expect **DSU component frequency matching**, **coordinate-compressed sweep-line**, or **monotonic deque DP**.
tldr2: In CoderPad Phone Screens and Virtual Onsite rounds, Citadel heavily favors **stateful market-microstructure systems** (Per-Exchange BBO → Consolidated NBBO Order Book, Weighted LFU Cache, or Lock-Free Ring Buffers) where every method must pass live unit assertions.
tldr3: When implementing an NBBO aggregator across `M` exchanges, lazy-deletion heaps (`O(1)` update push + `O(log K)` amortized top cleanup) dramatically outperform rebuilding sorted lists on high-frequency quote cancellations and price modifications.
---

## 1. Citadel vs. Big Tech SWE Interviews: What Actually Changes

At Citadel and Citadel Securities (Chicago, New York, Miami, London), SWE interviews test **mechanical sympathy, exact asymptotic bounds, and clean state invariants under rapid updates**:

| Stage | Format | Key Differences vs. Standard FAANG |
| --- | --- | --- |
| **HackerRank OA** | 65–75 mins (2 Hard-leaning Qs) | Tight runtime limits; 64-bit integer arithmetic and `O(N log N)` / `O(N α(N))` required to clear hidden stress tests |
| **CoderPad Technical Screen** | 45–60 mins | Multi-part stateful class design with live `assert` execution; interviewers inspect memory overhead & data locality |
| **Virtual Onsite (3–4 Rounds)** | Algorithms + Low-Latency Design + Systems Internals | Deep follow-ups on CPU cache lines, hash-table probing vs. flat arrays, lock contention, and network packet batching |

---

## 2. HackerRank OA Core Pattern: 10^9 Coordinate-Compressed Sweep-Line

A recurring Citadel OA archetype asks: *"Given `N <= 2·10^5` active liquidity or compute reservations `[start_day, end_day, weight]` over a horizon `[1, 10^9]`, compute the maximum concurrent weight (or total days where active count >= K)."*

Allocating a difference array of size `10^9` immediately triggers `MemoryError`. Instead, emit `+weight` at `start_day` and `-weight` at `end_day + 1`, sort unique event coordinates, and sweep across compressed intervals `[x_i, x_{i+1} - 1]`:

```python
from collections import defaultdict
from typing import List, Tuple


def sweep_compressed_horizon(
    intervals: List[Tuple[int, int, int]], min_weight_threshold: int
) -> Tuple[int, int]:
    """
    intervals: list of (start_inclusive, end_inclusive, weight) with 1 <= l <= r <= 10^9.
    Returns (peak_weight, total_days_meeting_threshold).
    """
    deltas = defaultdict(int)
    for left, right, w in intervals:
        deltas[left] += w
        deltas[right + 1] -= w

    coords = sorted(deltas.keys())
    running = 0
    peak = 0
    qualifying_days = 0

    for idx in range(len(coords) - 1):
        pos = coords[idx]
        next_pos = coords[idx + 1]
        running += deltas[pos]
        if running > peak:
            peak = running
        if running >= min_weight_threshold:
            qualifying_days += next_pos - pos

    return peak, qualifying_days
```

---

## 3. CoderPad VO Flagship: Multi-Exchange BBO & Consolidated NBBO Engine

### Problem Progression in Live CoderPad

1. **Part 1**: Receive quote updates `(exchange_id, bid_price, bid_size, ask_price, ask_size)` representing the latest Top-of-Book for `exchange_id`. Query `get_exchange_bbo(exchange_id)` in `O(1)`.
2. **Part 2**: Query **National Best Bid and Offer (NBBO)** across all exchanges:
   - **National Best Bid**: Highest `bid_price` across all active exchanges, plus the **sum of `bid_size`** across all exchanges tied at that exact best bid price.
   - **National Best Ask**: Lowest `ask_price` across all active exchanges, plus the **sum of `ask_size`** across all exchanges tied at that exact best ask price.
3. **Part 3 Follow-Up**: Handle quote withdrawals (`size == 0`) and thousands of updates per millisecond without `O(M)` linear scans on every NBBO read.

### Production-Grade Implementation: Price-Aggregated Maps + Lazy Heaps

By tracking `exchange_quotes[exchange]` alongside `bid_level_size[price]` and a lazy max-heap of bid prices (min-heap for asks), every quote replacement decrements the old price level's total size in `O(1)`, increments the new price level in `O(1)`, and evicts zero-size stale prices lazily from the heap top:

```python
from collections import defaultdict
import heapq
from typing import Dict, Optional, Tuple


class NBBOOrderBook:
    def __init__(self) -> None:
        # exchange -> (bid_px, bid_sz, ask_px, ask_sz)
        self._exch: Dict[str, Tuple[int, int, int, int]] = {}
        self._bid_totals: Dict[int, int] = defaultdict(int)
        self._ask_totals: Dict[int, int] = defaultdict(int)
        self._bid_heap: List[int] = []  # store -price for max-heap
        self._ask_heap: List[int] = []  # store +price for min-heap

    def on_quote(
        self, exchange: str, bid_px: int, bid_sz: int, ask_px: int, ask_sz: int
    ) -> None:
        if exchange in self._exch:
            old_bpx, old_bsz, old_apx, old_asz = self._exch[exchange]
            if old_bsz > 0:
                self._bid_totals[old_bpx] -= old_bsz
            if old_asz > 0:
                self._ask_totals[old_apx] -= old_asz

        self._exch[exchange] = (bid_px, bid_sz, ask_px, ask_sz)

        if bid_sz > 0:
            if self._bid_totals[bid_px] == 0:
                heapq.heappush(self._bid_heap, -bid_px)
            self._bid_totals[bid_px] += bid_sz

        if ask_sz > 0:
            if self._ask_totals[ask_px] == 0:
                heapq.heappush(self._ask_heap, ask_px)
            self._ask_totals[ask_px] += ask_sz

    def get_exchange_bbo(self, exchange: str) -> Optional[Tuple[int, int, int, int]]:
        return self._exch.get(exchange)

    def get_nbbo(self) -> Tuple[Optional[Tuple[int, int]], Optional[Tuple[int, int]]]:
        best_bid: Optional[Tuple[int, int]] = None
        while self._bid_heap:
            px = -self._bid_heap[0]
            sz = self._bid_totals.get(px, 0)
            if sz > 0:
                best_bid = (px, sz)
                break
            heapq.heappop(self._bid_heap)

        best_ask: Optional[Tuple[int, int]] = None
        while self._ask_heap:
            px = self._ask_heap[0]
            sz = self._ask_totals.get(px, 0)
            if sz > 0:
                best_ask = (px, sz)
                break
            heapq.heappop(self._ask_heap)

        return best_bid, best_ask
```

> **C++ Low-Latency Follow-Up Tip**: In C++ interviews, mention storing integer ticks (`int64_t` price in `1e-4` dollar units) instead of IEEE-754 `double` keys to eliminate floating-point hashing bugs (`0.1 + 0.2 != 0.3`).
