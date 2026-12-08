---
slug: amazon-ng-sde-vo-ood-meeting-rooms-interval-guide
enSlug: amazon-sde-oa-vo-interview-guide
title: Amazon NG SDE 四轮 VO 面经精讲：Locker/Parking OOD、Meeting Rooms 堆与合并区间及 LP 深挖
date: 2026-11-27
topic: VO 现场面经
focus: Amazon / NG SDE
readTime: 14 分钟
figure: /static/figures/amazon-ng-vo-ood-meeting-rooms.svg
figureAlt: Amazon NG SDE 四轮 VO Locker 分配与停车场 OOD、Meeting Rooms 堆与合并区间及 Leadership Principles 架构图
summary: 完整复盘 Amazon New Grad SDE 四轮 VO：HM 轮的 Locker & Package 最小柜分配 OOD、Meeting Rooms 重叠判定与最小堆求最少会议室、三层停车场 Parking Lot OOD，以及合并区间与区间交集 Follow-up；并系统梳理 Leadership Principles 与 GenAI 追问的答题策略。
tldr1: Amazon NG SDE 的四轮 VO 是「技术 + BQ/LP」交替混排，每一轮都可能穿插 Leadership Principles 深挖，LP 与 Coding 必须一起练，不能只准备 Bar Raiser 那一轮。
tldr2: Locker 与 Parking Lot 的 OOD 核心都是「最小可用匹配」：小包裹/小车优先用能容纳的最小空柜/车位，避免小对象提前占用大资源；并发分配时同一柜位/车位的状态更新必须原子化。
tldr3: Meeting Rooms 求最少会议室用**最小堆存结束时间**（堆顶最早结束，新会议开始前弹出已结束的），堆的最大长度即答案；同刻复用与否要先确认「结束 == 开始」是否允许复用，再决定扫描线的平局顺序。
---

## 一、Amazon NG SDE 四轮 VO 全景

亚麻 New Grad SDE 的四轮终面典型结构为：一轮 Hiring Manager + 三轮技术轮，每一轮都掺入 Leadership Principles（LP）与项目深挖。题目不偏怪，但写完代码后会被不断改条件、追项目细节，考察「把思路讲清楚」的能力。

| 轮次 | 技术题 | 核心考点 | 常见追问 |
| --- | --- | --- | --- |
| **Round 1（HM）** | Locker & Package 分配 | OOD + 最小柜匹配 + 并发原子性 | 包裹超时、柜门故障、重复投递、并发分配 |
| **Round 2** | Meeting Rooms | 重叠判定 + 最小堆求最少房间 | 同刻复用边界；扫描线写法 |
| **Round 3** | Parking Lot（三层停车场） | OOD 类职责划分 + assign | 预约、充电位、无障碍位扩展 |
| **Round 4** | Merge Intervals + 区间交集 | 排序合并 + 双指针交集 | `[1,3]+[3,5]` 是否重叠；空数组、完全包含 |

## 二、Round 1：Locker & Package 分配（最小可用柜）

### 类设计与最小匹配策略

`Package` 存包裹 ID 与尺寸；`Locker` 存柜号、尺寸、状态（占用/空闲）与当前包裹。`assign` 时**优先找能容纳包裹的最小空柜**（小包裹先找小柜，没有再往中、大找），避免小包裹提前占掉大柜；取件后柜子恢复可用。

```python
from dataclasses import dataclass
from typing import List, Optional


@dataclass
class Package:
    package_id: str
    size: int


@dataclass
class Locker:
    locker_id: str
    size: int
    occupied: bool = False
    package: Optional[Package] = None


class LockerSystem:
    def __init__(self, lockers: List[Locker]) -> None:
        # 按尺寸 -> 柜子列表组织，便于最小匹配
        self.by_size: dict[int, list[Locker]] = {}
        for locker in lockers:
            self.by_size.setdefault(locker.size, []).append(locker)

    def assign(self, package: Package) -> Optional[str]:
        # 从小到大找第一个能容纳包裹且空闲的柜子
        for size in sorted(self.by_size):
            if size < package.size:
                continue
            for locker in self.by_size[size]:
                if not locker.occupied:
                    locker.occupied = True
                    locker.package = package
                    return locker.locker_id
        return None  # 无可容纳的空柜

    def release(self, locker_id: str) -> None:
        for lockers in self.by_size.values():
            for locker in lockers:
                if locker.locker_id == locker_id and locker.occupied:
                    locker.occupied = False
                    locker.package = None
                    return
```

> **并发分配**是 Round 1 的隐藏考点：两个请求同时分配同一柜子时，若「读状态→改状态」非原子，可能拿到同一个柜。主动提出「对柜子状态更新加锁或用 CAS 原子操作」即加分。追问方向：包裹超时（TTL 释放）、柜门故障（标记不可用）、重复投递（幂等键）。

## 三、Round 2：Meeting Rooms（重叠判定 + 最少房间）

### 1. 判断重叠 + 最少会议室

- **是否有重叠**：按开始时间排序，比较相邻会议 `curr.start < prev.end` 即可（半开区间 `[start, end)`）。
- **最少会议室**：最小堆存正在使用的会议室结束时间。新会议开始前弹出 `end <= curr.start` 的（已结束可复用），再把当前会议结束时间压入堆；堆的最大长度就是答案。

```python
import heapq
from typing import List, Tuple


def has_overlap(intervals: List[Tuple[int, int]]) -> bool:
    sorted_intervals = sorted(intervals, key=lambda x: x[0])
    for i in range(1, len(sorted_intervals)):
        if sorted_intervals[i][0] < sorted_intervals[i - 1][1]:
            return True
    return False


def min_meeting_rooms(intervals: List[Tuple[int, int]]) -> int:
    starts = sorted(s for s, _ in intervals)
    ends = sorted(e for _, e in intervals)

    rooms = 0
    end_ptr = 0
    for start in starts:
        if start < ends[end_ptr]:
            rooms += 1  # 需要新房间
        else:
            end_ptr += 1  # 复用已结束的房间
    return rooms


def min_meeting_rooms_heap(intervals: List[Tuple[int, int]]) -> int:
    if not intervals:
        return 0
    intervals = sorted(intervals, key=lambda x: x[0])
    heap: List[int] = []
    max_rooms = 0
    for start, end in intervals:
        while heap and heap[0] <= start:  # 结束时间 <= 当前开始，房间可复用
            heapq.heappop(heap)
        heapq.heappush(heap, end)
        max_rooms = max(max_rooms, len(heap))
    return max_rooms
```

> **边界确认**：`结束时间 == 下一场开始时间` 是否允许复用同一房间？标准 Meeting Rooms 若 `end <= start` 可复用，则堆弹出条件用 `<=`；若题面要求首尾不相接，则用 `<`。先问清再写，这是必考澄清点。

## 四、Round 3：停车场 OOD（三层停车场）

### 类职责划分与最小匹配 assign

`ParkingSpot` 负责车位尺寸、是否占用、绑定车辆；`Floor` 管理本层车位；`ParkingLot` 管理所有楼层并对外提供分配入口。分配时从能容纳车辆的最小车位开始找，小车优先小车位，大车只能找大车位。

```python
from dataclasses import dataclass
from typing import List, Optional


@dataclass
class Vehicle:
    plate: str
    size: int  # 1=small, 2=medium, 3=large


@dataclass
class ParkingSpot:
    spot_id: str
    size: int
    occupied: bool = False
    vehicle: Optional[Vehicle] = None


class Floor:
    def __init__(self, floor_id: int, spots: List[ParkingSpot]) -> None:
        self.floor_id = floor_id
        self.spots = spots


class ParkingLot:
    def __init__(self, floors: List[Floor]) -> None:
        self.floors = floors

    def assign(self, vehicle: Vehicle) -> Optional[str]:
        # 全局最小可用车位：按 (车位尺寸, 楼层) 找第一个能容纳的空位
        candidates: List[ParkingSpot] = []
        for floor in self.floors:
            candidates.extend(floor.spots)
        candidates.sort(key=lambda s: (s.size, s.spot_id))

        for spot in candidates:
            if not spot.occupied and spot.size >= vehicle.size:
                spot.occupied = True
                spot.vehicle = vehicle
                return spot.spot_id
        return None

    def release(self, spot_id: str) -> None:
        for floor in self.floors:
            for spot in floor.spots:
                if spot.spot_id == spot_id and spot.occupied:
                    spot.occupied = False
                    spot.vehicle = None
                    return
```

> **扩展追问**：预约车位、电动车充电位、无障碍车位都可以从「车位属性 + 分配策略」往下加，不需要推翻 ParkingLot 整体结构。先问清是否需计费、多入口、车辆尺寸定义，需求不复杂就把 `assign` 写完整。

## 五、Round 4：合并区间与区间交集 Follow-up

```python
from typing import List, Tuple


def merge_intervals(intervals: List[Tuple[int, int]]) -> List[Tuple[int, int]]:
    if not intervals:
        return []
    intervals = sorted(intervals, key=lambda x: x[0])
    merged: List[Tuple[int, int]] = [intervals[0]]
    for start, end in intervals[1:]:
        last_start, last_end = merged[-1]
        if start <= last_end:  # 重叠（含首尾相接）
            merged[-1] = (last_start, max(last_end, end))
        else:
            merged.append((start, end))
    return merged


def interval_intersection(
    first: List[Tuple[int, int]],
    second: List[Tuple[int, int]],
) -> List[Tuple[int, int]]:
    """两个已排序区间列表求交集（双指针）。"""
    i = j = 0
    res: List[Tuple[int, int]] = []
    while i < len(first) and j < len(second):
        lo = max(first[i][0], second[j][0])
        hi = min(first[i][1], second[j][1])
        if lo <= hi:
            res.append((lo, hi))
        # 移动结束更早的那个指针
        if first[i][1] < second[j][1]:
            i += 1
        else:
            j += 1
    return res
```

**边界自查**：`[1,3]` 与 `[3,5]` 是否算重叠（`start <= last_end` 用 `<=` 则算）；空数组返回 `[]`；一个区间完全包含另一个时交集取内层区间。

## 六、Leadership Principles 与 GenAI 追问

- **LP 准备**：备 5–6 个 STAR 故事，至少覆盖「跨团队依赖、紧急交付、失败复盘、主动推动改进」四类，每个都能扛住「谁不同意、拿什么数据说服、结果如何」的追问。
- **GenAI 追问**：别只答「用 AI 写代码更快」。落到具体场景——用 AI 生成测试样例、做日志分类、辅助排查错误，再补一句「人工如何验证结果」，答案会稳很多。
- **答题细节**：没听清就让面试官重复；先给结论再讲一件具体的事，别铺太长背景。
