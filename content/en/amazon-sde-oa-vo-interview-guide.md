---
slug: amazon-sde-oa-vo-interview-guide
zhSlug: amazon-ng-sde-vo-ood-meeting-rooms-interval-guide
title: Amazon SDE Interview Process Guide (2026/2027): HackerRank OA, 4-Round VO Loop, OOD & LP Rubric
date: 2026-11-28
topic: VO Loop Playbooks
focus: Amazon / NG & L4–L5 SDE
readTime: 14 min read
figure: /static/figures/amazon-ng-vo-ood-meeting-rooms.svg
figureAlt: Amazon SDE 4-round Virtual Onsite OOD Locker architecture, interval heap scheduling, and Leadership Principles rubric
summary: End-to-end preparation guide for Amazon North America SDE I (New Grad) and SDE II (L5) loops: HackerRank OA + Work Style Simulation traps, extensible Locker/Parking OOD, heap-based interval scheduling, and how Bar Raisers score Leadership Principles.
tldr1: Amazon's HackerRank OA pairs 2 Medium-Hard coding problems (70 mins) with the **Work Simulation & Work Style Assessment** — candidates who ace both coding questions still get auto-rejected if their behavioral sliders contradict *Ownership*, *Bias for Action*, and *Customer Obsession*.
tldr2: At least one Virtual Onsite round tests **Logical & Maintainable Code (OOD)** such as Amazon Locker or Parking Lot; interviewers grade interface extensibility (size-tier strategy + expiration/concurrency hooks) rather than boilerplate getters/setters.
tldr3: Every VO round dedicates 15–20 minutes to **Leadership Principles (LPs)**. Bar Raisers probe 3 layers deep ("What did *you* specifically decide?", "What metric moved?", "What trade-off failed?") — never reuse the exact same STAR story across all four interviewers.
---

## 1. Amazon 2026/2027 SDE Funnel & Bar Raiser Scoring Structure

Whether you are interviewing for **SDE I (University Grad / Fungible SDE)** or **SDE II (L5)** in Seattle, Bellevue, Austin, or New York, Amazon evaluates technical depth and Leadership Principles with equal veto power:

| Stage | Format & Duration | Core Evaluation Signals | Top Candidate Failure Mode |
| --- | --- | --- | --- |
| **Stage 1: Online Assessment** | 70m Coding (2 Qs) + Work Simulation + Work Style | Greedy/prefix-sum `O(N log N)` efficiency + LP alignment consistency | Treating the Work Style survey casually with neutral middle-of-the-road answers |
| **VO Round 1: Coding + LP** | 25m LP + 30m Graphs / Trees / Sliding Window | Bug-free production syntax, complexity trade-offs, edge-case coverage | Jumping into BFS/DFS before clarifying disconnected components or cycles |
| **VO Round 2: OOD / Maintainable Code** | 20m LP + 35m Object-Oriented Design | SOLID separation, Strategy pattern for policies, clean entity ownership | Dumping 200 lines of logic inside a single monolithic `ParkingLot` class |
| **VO Round 3: Coding / Bar Raiser** | 25m Deep LP Probe + 30m Heap / Interval / DP | Ownership under ambiguity + optimal data structure selection | Using "we" instead of "I" during LP follow-ups; no quantified impact metrics |
| **VO Round 4: System Design (L5+) / Coding (L4)** | L5: Distributed Architecture; L4: 3rd Algo/Design hybrid | Read/write QPS sizing, DynamoDB partition key design, DLQ retries | Proposing distributed transactions across microservices without idempotency keys |

---

## 2. OOD Round Deep Dive: Extensible Amazon Pickup Locker System

When an interviewer gives a deliberately vague prompt like *"Design the software for an Amazon Hub Locker pickup station"*, spend the first 3 minutes locking down requirements:
1. Package & compartment size tiers (`SMALL`, `MEDIUM`, `LARGE`) with **smallest-fit-first** allocation;
2. One-time pickup token generation and expiration eviction;
3. Separation between **allocation strategy** and **physical locker state** so cold-storage or VIP rules can be added without rewriting `LockerStation`.

```python
from abc import ABC, abstractmethod
from collections import deque
from enum import IntEnum
from typing import Deque, Dict, Optional
import secrets


class SizeTier(IntEnum):
    SMALL = 1
    MEDIUM = 2
    LARGE = 3


class Package:
    def __init__(self, package_id: str, size: SizeTier) -> None:
        self.package_id = package_id
        self.size = size


class Compartment:
    def __init__(self, comp_id: str, size: SizeTier) -> None:
        self.comp_id = comp_id
        self.size = size
        self.current_package: Optional[Package] = None

    def assign(self, pkg: Package) -> None:
        self.current_package = pkg

    def release(self) -> Optional[Package]:
        pkg = self.current_package
        self.current_package = None
        return pkg


class AllocationPolicy(ABC):
    @abstractmethod
    def acquire_compartment(
        self, free_pools: Dict[SizeTier, Deque[Compartment]], required: SizeTier
    ) -> Optional[Compartment]:
        raise NotImplementedError


class BestFitUpgradePolicy(AllocationPolicy):
    """Allocates the smallest available compartment >= package size in O(1)."""

    def acquire_compartment(
        self, free_pools: Dict[SizeTier, Deque[Compartment]], required: SizeTier
    ) -> Optional[Compartment]:
        for tier in SizeTier:
            if tier >= required and free_pools[tier]:
                return free_pools[tier].popleft()
        return None


class Ticket:
    def __init__(self, code: str, compartment: Compartment, expires_epoch: int) -> None:
        self.code = code
        self.compartment = compartment
        self.expires_epoch = expires_epoch


class LockerStation:
    def __init__(self, policy: AllocationPolicy) -> None:
        self._policy = policy
        self._free_pools: Dict[SizeTier, Deque[Compartment]] = {
            tier: deque() for tier in SizeTier
        }
        self._active_tickets: Dict[str, Ticket] = {}

    def register_compartment(self, comp: Compartment) -> None:
        self._free_pools[comp.size].append(comp)

    def deposit_package(self, pkg: Package, now_epoch: int, ttl_sec: int = 259200) -> Optional[str]:
        comp = self._policy.acquire_compartment(self._free_pools, pkg.size)
        if comp is None:
            return None
        comp.assign(pkg)
        code = secrets.token_hex(4).upper()
        self._active_tickets[code] = Ticket(code, comp, now_epoch + ttl_sec)
        return code

    def pickup_by_code(self, code: str, now_epoch: int) -> Optional[Package]:
        ticket = self._active_tickets.get(code)
        if ticket is None or now_epoch > ticket.expires_epoch:
            return None
        del self._active_tickets[code]
        pkg = ticket.compartment.release()
        self._free_pools[ticket.compartment.size].append(ticket.compartment)
        return pkg
```

---

## 3. High-Frequency Coding Pattern: Peak Concurrent Rooms & Free-Slot Gaps

Amazon frequently combines **Meeting Rooms II (min-heap)** and **Merge Intervals** into a single two-part VO problem: *"Compute the minimum fleet/room capacity needed, and also return all contiguous idle windows `[t1, t2]` where zero tasks are running."*

```python
import heapq
from typing import List, Tuple


def analyze_schedule(intervals: List[Tuple[int, int]]) -> Tuple[int, List[Tuple[int, int]]]:
    if not intervals:
        return 0, []

    ordered = sorted(intervals, key=lambda x: (x[0], x[1]))
    end_heap: List[int] = []
    peak_rooms = 0

    merged_start, merged_end = ordered[0]
    idle_gaps: List[Tuple[int, int]] = []

    for start, end in ordered:
        # 1. Maintain active rooms via min-heap of end timestamps
        while end_heap and end_heap[0] <= start:
            heapq.heappop(end_heap)
        heapq.heappush(end_heap, end)
        if len(end_heap) > peak_rooms:
            peak_rooms = len(end_heap)

        # 2. Track merged busy span & extract strictly positive zero-load gaps
        if start > merged_end:
            idle_gaps.append((merged_end, start))
            merged_start, merged_end = start, end
        elif end > merged_end:
            merged_end = end

    return peak_rooms, idle_gaps
```

---

## 4. Preparing Your 6-Story Leadership Principles Matrix

Because all four interviewers debrief together in the post-loop huddle, repeating the same internship bug-fix story twice immediately signals shallow experience. Map **6 distinct technical stories** across Amazon's core LPs before loop day:
- **Customer Obsession + Earn Trust**: Resolving a production pain point surfaced by user telemetry before stakeholders escalated.
- **Ownership + Dive Deep**: Debugging a cross-service latency regression outside your immediate team's repo using flamegraphs or distributed traces.
- **Bias for Action + Deliver Results**: Shipping a scoped MVP under a tight deadline with explicit rollback feature flags.
- **Have Backbone; Disagree and Commit**: Backing an architectural objection with benchmark numbers, or committing 100% once the team chose an alternative path.
