---
slug: amazon-sde2-phone-screen-interview-guide
zhSlug: amazon-sde2-phone-screen-lp-coding-rubric-guide
title: Amazon SDE II (L5) Technical Phone Screen Guide (2026/2027): LP Deep-Dive Rubric, Monotonic Throughput Search & Sweep-Line Assignment
date: 2026-12-07
topic: VO Loop Playbooks
focus: Amazon / SDE II (L5) Phone Screen
readTime: 13 min read
figure: /static/figures/amazon-sde2-phone-screen-rubric.svg
figureAlt: Amazon SDE II L5 55-minute Technical Phone Screen Leadership Principles rubric, monotonic binary search, and sweep-line host assignment diagram
summary: Field-tested 2026/2027 playbook for Amazon North America SDE II (L5) Technical Phone Screens: hitting L5 scope bars on Dive Deep & Invent and Simplify under compressed clocks, proving monotonicity in answer-space binary search, and extending interval overlap checks into exact min-heap host allocation.
tldr1: An Amazon SDE II (L5) Phone Screen is a strict **two-gate leveling filter** (20 minutes of 3-layer LP probing + 30 minutes of live no-compiler coding with progressive follow-ups); delivering an L4-scoped hotfix story without a long-term mechanism triggers a rejection or down-level even if your code is optimal.
tldr2: When interviewers join late from on-call incidents and compress a 55-minute slot to 35 minutes, pivot immediately to **90-second headline-first LP answers** (impact metric → hypothesis elimination → durable guardrail) so you preserve 20 full minutes for coding and manual dry-runs.
tldr3: Across the two dominant L5 phone-screen coding archetypes — **monotonic batch-drain throughput search `O(N log M)`** and **half-open interval capacity & worker ID assignment `O(N log N)`** — stating boundary invariants (`[start, end)` tie-breaking and overflow-safe integer ceiling) upfront separates Strong Inclined ratings from borderline passes.
faq1Q: How long is an Amazon SDE II (L5) Technical Phone Screen, and how is time split?
faq1A: Standard scheduling is 55–60 minutes on Amazon Chime plus an uncompiled shared code pad: roughly 18–22 minutes for two Leadership Principle questions (with 2–3 follow-up probes each), 28–32 minutes for a multi-part coding problem, and 5 minutes for reverse Q&A.
faq2Q: What distinguishes an L5 LP answer from an L4 answer during the phone screen?
faq2A: L4 stories stop at fixing the immediate bug or completing an assigned ticket. L5 Inclined signals require independent ambiguity resolution (ruling out competing root-cause hypotheses with telemetry) and shipping a systemic Mechanism (automated CI gate, chaos test, or architectural simplification) quantified by before-and-after metrics.
faq3Q: Does Amazon's phone-screen editor execute code or run hidden test suites?
faq3A: LiveCode / Chime pads used in live phone screens do not compile or execute your solution. Interviewers grade your proactive constraint clarification, clean helper decomposition, explicit Big-O distinction (`O(N log M)` value-range vs. `O(N log N)` input-size), and line-by-line dry-run verification.
faq4Q: How quickly does Amazon release SDE II Phone Screen results in North America?
faq4A: Interviewers typically log written Inclined / Not Inclined feedback within 24 hours, and most experienced-hire candidates hear back from their recruiter within 1 to 3 business days to schedule the 4-round Virtual Onsite Loop.
---

## 1. Anatomy of an Amazon L5 Phone Screen: Why Strong Coders Still Get Down-Leveled

For experienced engineers interviewing across Seattle, Bellevue, Bay Area, Austin, and New York, the **Amazon SDE II (L5) Technical Phone Screen** acts as a high-signal calibration gate before the team invests four senior engineers in a full Virtual Onsite Loop.

Candidates who treat the phone screen as a casual warm-up usually stumble on one of three hidden rubric traps:

| Evaluation Gate | Clock Budget | Strong L5 Inclined Signal | Common L4 / Not-Inclined Trap |
| --- | --- | --- | --- |
| **Gate 1: Leadership Principles** | 18–22 mins (2 LPs × 3 drill-down layers) | Hypothesis-driven root-cause analysis + durable prevention **Mechanism** + hard delta metrics | Spending 5 minutes on project background, saying *"we decided"*, or stopping at a one-off patch |
| **Gate 2: Progressive Live Coding** | 28–32 mins (no code execution) | Clarifying `[start, end)` vs. `[start, end]` in 60s, clean primary solution, seamless follow-up extension | Consuming 25 minutes on Part 1 sorting and leaving heap slot-assignment or scale follow-ups unfinished |
| **Gate 3: Compressed-Clock Resilience** | Occasional 35-min window (on-call delay) | Compressing initial STAR narrative to 90 seconds and running 3 boundary dry-run cases unprompted | Reciting rehearsed 6-minute monologues and starving your own coding window |

---

## 2. Winning the First 20 Minutes: High-Frequency L5 LP Probes

Phone-screen interviewers are assigned 1–2 specific Leadership Principles — overwhelmingly **`Dive Deep` + `Ownership`** paired with **`Invent and Simplify` + `Deliver Results`**. Structure each story around a **2-minute headline-first spine** so the interviewer's follow-ups pull out your strongest technical decisions:

1. **Non-Obvious Root-Cause Triage (`Dive Deep` + `Ownership`)**
   - **Prompt Archetype**: *"Tell me about a time you tracked down a subtle production degradation or data corruption where surface symptoms were misleading."*
   - **L5 Execution**: Open with the blast radius and final SLA recovery in one sentence. Next, walk through **two competing hypotheses you tested and falsified** using concrete signals (e.g., flamegraphs, lock-contention counters, shard skew histograms). Close with the **systemic Mechanism** you instituted (canary regression gate, backpressure circuit breaker) so that entire class of failure could never recur.
2. **Workflow / Architectural Simplification & Failure Ownership (`Invent & Simplify` / `Earn Trust`)**
   - **Prompt Archetype**: *"Describe a legacy bottleneck you simplified without being asked, or a technical bet you owned that missed the mark."*
   - **L5 Execution**: Quantify exact engineering leverage (e.g., cutting deployment verification from 4 hours to 18 minutes across 30 engineers, or reducing DynamoDB write amplification by 62%). When discussing a setback, own your flawed assumption directly in the first 20 seconds, detail the containment plan, and highlight the design review checklist it produced.

---

## 3. Coding Archetype 1: Schedule Conflict → Peak Capacity → Exact Host Assignment

Amazon frequently wraps interval scheduling inside AWS compute reservations, fulfillment dock slotting, or calendar conflict services, escalating across three stages:

1. **Part A (Fast Overlap Check)**: Lock down endpoint semantics first — *"If Job A finishes at `t = 30` and Job B starts at `t = 30`, can the same host run Job B immediately?"* Under standard half-open `[start, end)` semantics, sort by `start` and flag conflict iff `curr_start < prev_end`.
2. **Part B (Peak Fleet Count via Sweep Line)**: Emit `(start, +1)` and `(end, -1)`. Because `end == next_start` frees capacity before acquiring it, `-1` **must sort before `+1`** at identical timestamps.
3. **Part C (L5 Follow-Up — Exact Worker/Room ID Mapping)**: Sweep line loses individual host identities. Switching to a **min-heap of `(free_timestamp, host_id)`** answers both minimum fleet size *and* the exact host assignment per request in `O(N log N)` time.

```python
import heapq
from typing import List, Tuple


def has_overlap(intervals: List[Tuple[int, int]]) -> bool:
    """Part A: O(N log N) conflict check for half-open [start, end) windows."""
    if len(intervals) < 2:
        return False
    ordered = sorted(intervals, key=lambda x: x[0])
    for i in range(1, len(ordered)):
        if ordered[i][0] < ordered[i - 1][1]:
            return True
    return False


def peak_concurrency_sweep(intervals: List[Tuple[int, int]]) -> int:
    """Part B: Sweep-line peak capacity; (-1) sorts before (+1) on exact endpoint ties."""
    events: List[Tuple[int, int]] = []
    for start, end in intervals:
        if start < end:
            events.append((start, 1))
            events.append((end, -1))

    events.sort()
    running = peak = 0
    for _, delta in events:
        running += delta
        if running > peak:
            peak = running
    return peak


def allocate_worker_hosts(
    intervals: List[Tuple[int, int]],
) -> Tuple[int, List[int]]:
    """
    Part C (L5 Extension): Returns (total_hosts_needed, host_id_for_each_input_index).
    Time: O(N log N) | Auxiliary Space: O(N).
    """
    n = len(intervals)
    if n == 0:
        return 0, []

    indexed = sorted(enumerate(intervals), key=lambda item: item[1][0])
    busy_hosts: List[Tuple[int, int]] = []  # (free_at_time, host_id)
    assigned_host = [-1] * n
    fleet_size = 0

    for orig_idx, (start, end) in indexed:
        if busy_hosts and busy_hosts[0][0] <= start:
            _, hid = heapq.heappop(busy_hosts)
        else:
            hid = fleet_size
            fleet_size += 1

        assigned_host[orig_idx] = hid
        heapq.heappush(busy_hosts, (end, hid))

    return fleet_size, assigned_host
```

---

## 4. Coding Archetype 2: Answer-Space Binary Search (Minimum Batch Drain Rate)

Another staple L5 phone-screen problem models **SQS shard backlog draining or fulfillment conveyor pacing** (isomorphic to monotonic rate search): given `N` independent backlog queues `batches[i]`, a worker processes at most `rate` items from a single queue per hour (idling the remainder of that hour if the queue empties early). Find the **minimum integer `rate`** needed to drain all queues within `sla_hours`.

### Three Rubric Details Interviewers Listen For

1. **Upfront Infeasibility Guard**: Since each non-empty queue consumes at least 1 hour regardless of throughput, `sla_hours < count(non_empty)` is physically impossible — return `-1` in `O(1)`.
2. **Explicit Monotonicity Proof**: Total hours `H(rate) = sum(ceil(b / rate))` is monotonically non-increasing with `rate`, partitioning `[1, max(batches)]` cleanly into `[False*, True*]`.
3. **Overflow-Safe Integer Ceiling**: Avoid floating-point `math.ceil(b / rate)` (IEEE-754 precision loss above `2^53`) and prefer `1 + (b - 1) // rate` (which also avoids `b + rate` signed 32-bit overflow when ported to C++ or Java).

```python
from typing import List


def min_hourly_drain_rate(batches: List[int], sla_hours: int) -> int:
    """
    Computes the minimum per-hour per-queue drain rate to clear all backlogs within sla_hours.
    Returns -1 if sla_hours is smaller than the number of non-empty queues.
    Time: O(N * log(max(batches))) | Auxiliary Space: O(1).
    """
    active = [b for b in batches if b > 0]
    if not active:
        return 0
    if sla_hours < len(active):
        return -1

    lo, hi = 1, max(active)
    if sla_hours == len(active):
        return hi

    def meets_sla(rate: int) -> bool:
        hours_needed = 0
        for items in active:
            hours_needed += (items - 1) // rate + 1
            if hours_needed > sla_hours:
                return False
        return True

    while lo < hi:
        mid = lo + (hi - lo) // 2
        if meets_sla(mid):
            hi = mid
        else:
            lo = mid + 1

    return lo
```

---

## 5. The Final 4-Minute No-Compiler Verification Checklist

Before handing control back to your interviewer on Chime:
1. **Degenerate Single-Queue Trace**: Walk `batches = [9], sla_hours = 1` (`-> 9`) and `batches = [9], sla_hours = 9` (`-> 1`) to confirm `lo < hi` terminates without off-by-one loops.
2. **Boundary Tie Trace**: Walk `intervals = [(10, 20), (20, 35)]` and highlight `busy_hosts[0][0] <= start` reusing Host `0`.
3. **Precise Complexity Callout**: Explicitly state `M = max(batches)` when reporting `O(N log M)` time and `O(1)` auxiliary space so you never conflate value-domain binary search with `O(N log N)` comparison sorting.
