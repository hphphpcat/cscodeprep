---
slug: uber-interview-process-oa-system-design
zhSlug: uber-surge-pricing-matching-engine
title: Uber SWE Interview Process Guide (2026/2027): CodeSignal OA, Graph Coding & Surge Pricing System Design
date: 2026-11-24
topic: System Design & Loops
focus: Uber / L4 & L5A SWE
readTime: 13 min read
figure: /static/figures/uber-surge-pricing.svg
figureAlt: Uber H3 hexagonal spatial indexing, Flink sliding-window surge pricing, and bipartite dispatch matching architecture
summary: Deep-dive guide to Uber's 2026/2027 SWE & Backend interview loop: CodeSignal screening expectations, multi-source graph & Dijkstras live coding, and production architecture for real-time H3 geo-sharded dispatch & surge pricing.
tldr1: Uber's L4 and Senior (L5A) SWE process moves from a **70-minute CodeSignal OA** (or 60-minute Karat/CoderPad phone screen) to a **4–5 round Virtual Onsite** featuring two Practical/Algo Coding rounds, one Depth/System Design round, and Hiring Manager Collaboration.
tldr2: In Uber's System Design round, using naive `WHERE lat BETWEEN ... AND lng BETWEEN ...` SQL queries is an instant red flag — anchor your design on **Uber H3 hexagonal hierarchical indexing**, in-memory geo-partitioned driver state, and stream-computed supply/demand ratios.
tldr3: To prevent price flicker and rider drop-off when supply oscillates across cell boundaries, combine **exponential smoothing across k-ring neighbor hexagons** with a **signed quote_token TTL (60–90 seconds)** for checkout idempotency.
---

## 1. Uber SWE Interview Loop Breakdown (L4 vs. L5A)

Uber's engineering bar emphasizes **real-time state mutation, concurrency safety, and geospatial/graph reasoning** far more than abstract brainteasers:

| Interview Round | Duration | What Uber Interviewers Expect |
| --- | --- | --- |
| **Online Assessment / Phone Screen** | 60–70 mins | CodeSignal GCA (target 550+/600) or live CoderPad with executable unit tests (BFS with state bitmask, interval sweep, or rate limiter class) |
| **VO Coding 1: Algorithms & Graphs** | 45–60 mins | Multi-source BFS, Dijkstra with dynamic edge weights, Union-Find, or topological dependency scheduling — code **must compile and pass asserts** |
| **VO Coding 2: Low-Level / Concurrency** | 45–60 mins | Thread-safe task scheduler, delayed job queue with worker pool, or in-memory pub-sub broker |
| **VO System Design (Critical for L5A)** | 60 mins | Real-time Ride Dispatch, Surge Pricing Engine, Eats ETA Prediction, or Distributed Payment Ledger |
| **VO Behavioral / Manager Depth** | 45 mins | Past production architecture deep dive, incident post-mortem ownership, and cross-functional trade-offs |

---

## 2. System Design Flagship: Real-Time Dispatch & Surge Pricing Engine

### Back-of-the-Envelope Scale Targets

- **Active Drivers Sending GPS Pings**: `1.5M` concurrent drivers × `1 ping / 4s` ≈ **`375,000` write QPS** (peak `750k/s`).
- **Rider Fare Quotes & Match Requests**: **`60,000` read/quote QPS**, **`15,000` trip creation QPS**.
- **Latency SLA**: Driver location update ingestion `< 150ms`; Fare quote + H3 surge lookup `P99 < 80ms`.

### Why H3 Hexagons Beat Geohash Rectangles for Dispatch

Standard rectangular Geohashes suffer from unequal distances between diagonal vs. cardinal neighbors and sudden distortion near latitude bands. **Uber H3** partitions the globe into hierarchical hexagons (e.g., Resolution 8 ≈ `0.74 km²` for surge pricing; Resolution 9 ≈ `0.1 km²` for street-level pickup):
1. Every hexagon has **6 equidistant neighbors**, making `kRing(cell_id, k=1)` expansion uniform in every direction;
2. Driver GPS pings map to `h3_index = latLngToCell(lat, lng, res=9)` in `O(1)` CPU arithmetic without spatial index tree locks;
3. Partitioning Kafka topics and sharded in-memory Location Stores by **coarse H3 parent cell (Resolution 5 / Metro ID)** keeps 99% of nearby driver lookups inside a single shard.

---

## 3. Eliminating Boundary Thrashing & Locking Fare Quotes

Interviewers always probe two production failure modes:

1. **Spatial Cliff & Price Thrashing**: If Cell A has `30` riders / `3` drivers (`2.2x` surge) while adjacent Cell B (`50` meters across the street) has `2` riders / `10` drivers (`1.0x`), riders walk across the street and cause violent oscillation.
   - **Solution**: Compute raw supply/demand counts in 30-second Flink tumbling/hopping windows per H3 cell, then apply a **spatial kernel smoothing filter** over the center cell (`weight = 0.5`) and its 6 `kRing(1)` neighbors (`weight = 0.5 / 6` each), plus an EMA temporal damper limiting multiplier jumps to `±0.15x` per window.
2. **Quote Consistency Between Preview and "Request Ride"**: What if surge jumps from `1.3x` to `1.8x` while the rider is reviewing Apple Pay?
   - **Solution**: When the rider opens the fare screen, the Pricing Service writes or signs a **`quote_id` payload (`rider_id, origin_h3, multiplier=1.3, exp=now+90s`)**. Booking within 90 seconds honors `1.3x` deterministically; expired tokens return HTTP `409 Conflict` prompting a clean UI refresh.

---

## 4. Runnable Reference: K-Ring Smoothed Surge Calculator & Dispatch Matcher

```python
from dataclasses import dataclass
import time
from typing import Dict, List, Optional


@dataclass
class HexMetrics:
    active_riders: int
    idle_drivers: int


class SurgeAndDispatchEngine:
    def __init__(self, max_surge: float = 3.0, quote_ttl_sec: int = 90) -> None:
        self.max_surge = max_surge
        self.quote_ttl_sec = quote_ttl_sec
        self.cell_metrics: Dict[str, HexMetrics] = {}
        self.prev_multiplier: Dict[str, float] = {}
        self.quotes: Dict[str, tuple[float, float]] = {}

    def compute_smoothed_surge(self, center_h3: str, neighbors_h3: List[str]) -> float:
        center = self.cell_metrics.get(center_h3, HexMetrics(0, 0))
        weighted_demand = 0.5 * center.active_riders
        weighted_supply = 0.5 * center.idle_drivers

        if neighbors_h3:
            w = 0.5 / len(neighbors_h3)
            for nb in neighbors_h3:
                m = self.cell_metrics.get(nb, HexMetrics(0, 0))
                weighted_demand += w * m.active_riders
                weighted_supply += w * m.idle_drivers

        # Laplace smoothing (+2.0) prevents division-by-zero spikes in sparse suburbs
        ratio = (weighted_demand + 2.0) / (weighted_supply + 2.0)
        raw_mult = 1.0 if ratio <= 1.05 else min(self.max_surge, 1.0 + 0.45 * (ratio - 1.0))

        # Temporal EMA damping against sudden flicker
        last = self.prev_multiplier.get(center_h3, 1.0)
        smoothed = round(0.7 * raw_mult + 0.3 * last, 2)
        self.prev_multiplier[center_h3] = smoothed
        return smoothed

    def issue_quote(self, quote_id: str, center_h3: str, neighbors_h3: List[str]) -> float:
        mult = self.compute_smoothed_surge(center_h3, neighbors_h3)
        self.quotes[quote_id] = (mult, time.time() + self.quote_ttl_sec)
        return mult

    def lock_quote_for_trip(self, quote_id: str) -> Optional[float]:
        entry = self.quotes.get(quote_id)
        if entry is None:
            return None
        mult, expires_at = entry
        if time.time() > expires_at:
            return None
        return mult
```
