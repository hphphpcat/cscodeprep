---
slug: tiktok-oa-codesignal-guide
zhSlug: tiktok-oa-codesignal-four-questions-guide
title: TikTok CodeSignal OA Guide 2026/2027: 4 High-Frequency Questions & 70-Minute Pacing Rubric
date: 2026-11-30
topic: OA Walkthroughs
focus: TikTok / CodeSignal GCA
readTime: 12 min read
figure: /static/figures/tiktok-codesignal-oa-four-questions.svg
figureAlt: TikTok 2026-2027 CodeSignal OA 70-minute pacing rubric and Q1-Q4 diagnostic diagram
summary: Complete engineering diagnostic for the 2026/2027 TikTok North America SWE & MLE CodeSignal OA: why strong candidates stall at 480/600, optimal Q1→Q2→Q4→Q3 execution order, canonical cyclic digit hashing, O(10·N) modulo-K concatenation buckets, and rigid-body gravity simulation.
tldr1: TikTok's North America SWE and MLE screening weights hidden-test completion heavily, and Q4 carries higher GCA weight than Q3 — always execute **Q1 → Q2 → Q4 → Q3** so 2D matrix simulation bugs never starve your Q4 submission.
tldr2: In Q2 Cyclic Digit Shift Pairs, brute-force `O(N^2 · D)` string slicing times out at `N = 10^5`; map every integer string `s` to its lexicographically smallest rotation in `s + s` (`O(D^2)`) to finish in linear time.
tldr3: In Q4 Concatenation Divisible by K, precompute `10^L mod K` for lengths `1..10`, index elements into `bucket[len][val % K]`, and explicitly subtract self-pairs `(i == j)` where `(x * 10^len(x) + x) % K == 0`.
---

## 1. Why Experienced Candidates Still Miss the 600/600 Cutoff on TikTok's OA

Across the 2026–2027 New Grad, Intern, and L4/L5 hiring cycles in San Jose, Seattle, and New York, TikTok's online assessment follows the **70-minute, 4-problem CodeSignal GCA / custom assessment format**. Reviewing dozens of candidate post-mortems shows that sub-530 scores rarely come from unfamiliarity with algorithms — they come from **three predictable execution traps**:

| Failure Pattern | What Happens During the 70-Min Clock | Score Impact | Corrective Strategy |
| --- | --- | --- | --- |
| **Q3 Simulation Sinkhole** | Spending 40+ minutes debugging off-by-one row/column indices on Q3 | Only 8 minutes left for Q4; naive `O(N^2)` solution hits TLE on hidden tests | Clear Q1+Q2 in 10 mins, **solve Q4 immediately**, then spend 25 calm minutes on Q3 |
| **Q2 Leading-Zero Ambiguity** | Treating `"100"` shifted to `"010"` as integer `10` and matching it with 2-digit numbers | Fails 2–3 hidden corner-case suites | Keep fixed string length `D` and hash each string's lexicographically minimal rotation |
| **Q4 Self-Pair Overcounting** | Counting `(i, i)` when matching remainder buckets for `concat(a[i], a[j]) % k == 0` | Passes sample tests where self-concat isn't divisible, fails all large hidden batches | Subtract `1` whenever `(a[i] * 10^len(a[i]) + a[i]) % k == 0` |

---

## 2. Q1 & Q2: 10-Minute Clean Templates

### Problem 1: Bounded Strictly Monotonic Triplets

Given an integer array `views` and a non-negative integer `limit`, return an array of length `len(views) - 2` where index `i` is `1` if `(views[i], views[i+1], views[i+2])` is strictly increasing or strictly decreasing **and** `abs(views[i+2] - views[i]) <= limit`, or `0` otherwise.

```python
from typing import List


def bounded_monotonic_windows(views: List[int], limit: int) -> List[int]:
    if len(views) < 3:
        return []
    out: List[int] = []
    for i in range(len(views) - 2):
        a, b, c = views[i], views[i + 1], views[i + 2]
        is_strict = (a < b < c) or (a > b > c)
        out.append(1 if (is_strict and abs(c - a) <= limit) else 0)
    return out
```

### Problem 2: Cyclic Digit Shift Equivalent Pairs

Given an array of positive integers `nums` (`len(nums) <= 10^5`, `nums[i] <= 10^9`), count pairs `(i, j)` with `i < j` such that `nums[i]` and `nums[j]` have the exact same number of decimal digits and `str(nums[j])` can be obtained by cyclically shifting `str(nums[i])`.

Instead of generating a set per pair, compute the **canonical minimal rotation** of each decimal string in `O(D^2)` where `D <= 10`:

```python
from collections import Counter
from typing import List


def count_cyclic_pairs(nums: List[int]) -> int:
    seen: Counter[str] = Counter()
    pairs = 0
    for num in nums:
        s = str(num)
        d = len(s)
        doubled = s + s
        canon = min(doubled[offset : offset + d] for offset in range(d))
        pairs += seen[canon]
        seen[canon] += 1
    return pairs
```

---

## 3. Q4 Priority Target: Decimal Concatenation Divisible by K

Given positive integers `a` (`1 <= len(a) <= 10^5`, `1 <= a[i] <= 10^9`) and `k` (`1 <= k <= 10^5`), count ordered pairs `(i, j)` with `i != j` such that concatenating `a[i]` and `a[j]` in base 10 is divisible by `k`.

### Modular Reduction in `O(10 · N)`

If `a[j]` has `L` decimal digits (`1 <= L <= 10`), then:

`(a[i] * 10^L + a[j]) % k == 0`  ⇔  `a[j] % k == (-a[i] * 10^L) % k`

Group all elements by `(digit_length, val % k)` first, then sweep `a[i]` across all 10 possible right-hand lengths:

```python
from collections import defaultdict
from typing import Dict, List


def count_divisible_concat(a: List[int], k: int) -> int:
    pow10 = [1] * 11
    for d in range(1, 11):
        pow10[d] = (pow10[d - 1] * 10) % k

    buckets: List[Dict[int, int]] = [defaultdict(int) for _ in range(11)]
    digit_lens = [0] * len(a)

    for idx, val in enumerate(a):
        d = len(str(val))
        digit_lens[idx] = d
        buckets[d][val % k] += 1

    total = 0
    for idx, val in enumerate(a):
        left_rem = val % k
        for d in range(1, 11):
            if not buckets[d]:
                continue
            needed_right = (-left_rem * pow10[d]) % k
            total += buckets[d].get(needed_right, 0)

        # Exclude invalid self-pairing (i == j)
        own_len = digit_lens[idx]
        if (left_rem * pow10[own_len] + left_rem) % k == 0:
            total -= 1

    return total
```

---

## 4. Q3 Clean Finish: Rigid Connected Figure & Obstacle Gravity

Given an `R × C` board containing empty cells `'.'`, fixed obstacles `'*'`, and a single rigid figure made of `'#'` cells, determine the **minimum number of `'*'` obstacles that must be destroyed** so the rigid figure can fall all the way until its lowest cell touches row `R - 1`.

### Diagnostic Insight

Because the entire `'#'` figure translates downward as one rigid body without rotating, reaching the bottom row requires shifting every `'#'` cell down by exactly `shift = (R - 1) - max_row_of_figure`. Any `'*'` obstacle located at `(nr, c)` with `r < nr <= r + shift` beneath any figure cell `(r, c)` lies on the sweep trajectory and must be removed. Collecting swept obstacle coordinates in a `set` prevents double-counting when two `'#'` cells in the same column pass through the same `'*'`.

```python
from typing import List, Set, Tuple


def min_obstacles_destroyed(board: List[List[str]]) -> int:
    rows, cols = len(board), len(board[0])
    figure_cells: List[Tuple[int, int]] = []
    bottom_fig_row = -1

    for r in range(rows):
        for c in range(cols):
            if board[r][c] == "#":
                figure_cells.append((r, c))
                if r > bottom_fig_row:
                    bottom_fig_row = r

    if bottom_fig_row == -1 or bottom_fig_row == rows - 1:
        return 0

    shift = (rows - 1) - bottom_fig_row
    swept_obstacles: Set[Tuple[int, int]] = set()

    for r, c in figure_cells:
        end_r = min(rows - 1, r + shift)
        for nr in range(r + 1, end_r + 1):
            if board[nr][c] == "*":
                swept_obstacles.add((nr, c))

    return len(swept_obstacles)
```
