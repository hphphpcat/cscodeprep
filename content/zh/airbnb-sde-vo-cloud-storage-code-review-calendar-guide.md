---
slug: airbnb-sde-vo-cloud-storage-code-review-calendar-guide
title: Airbnb SDE 电面与 VO 全流程拆解：配额云存储、重复扣款 Code Review 与多人连续空闲扫描线
date: 2026-11-28
topic: VO 现场面经
focus: Airbnb / SWE Loop
readTime: 13 分钟
figure: /static/figures/airbnb-sde-vo-loop.svg
figureAlt: Airbnb SDE 技术电面四级配额云存储、预订改期事务外盒 Code Review 与多人日程扫描线架构图
summary: 完整复盘 Airbnb SDE 从渐进式电面到终面（VO）四场核心硬仗：支持前缀索引与容量配额回收的四层在线存储引擎、修复预订改期先写库后调支付导致并发双扣的 Code Review（乐观锁 + Transactional Outbox）、至少 K 人连续空闲 D 天的区间合并扫描线，以及房源降价/余房订阅版本去重设计。
tldr1: Airbnb 面试链路极其考察真实全栈/后端工程闭环：渐进式四层系统实现（Screen）→ 交易一致性 Code Review → 复杂边界扫描线 Coding → 事件去重 System Design → 权重极高的 Core Values 价值观面。
tldr2: 预订改期 Code Review 绝不能只答“加一把锁”——核心根因是**数据库本地提交与外部支付 RPC 跨事务耦合 + 缺乏幂等键**；标准工业解法是预订行版本号 CAS 乐观锁 + 同库事务写入 `outbox` 事件表 + 支付网关 `idempotency_key`。
tldr3: 多旅客求“至少 `K` 人同时空闲且连续不少于 `D` 天”时，必须先对**每人内部重叠忙碌段去重合并**，再用半开区间 `[start, end)` 扫描线统计空闲人数，且**相邻两段均满足 `free >= K` 时必须先拼接成完整长区间再判定跨度 `>= D`**！
---

## 一、Airbnb SDE 面试全景与高频翻车区

Airbnb 的技术面试以题干贴合自研业务（房源日历、改期补差价、动态价格提醒）闻名。很多刷熟了常规树图题的候选人，要么在渐进式存储题里因为配额增减散落在四五个分支导致账实不符，要么在多人日程扫描线里漏掉相邻达标区间的拼接合并而挂掉隐藏用例。

| 面试环节 | 真题场景 | 核心考察点 | 通过分水岭 |
| --- | --- | --- | --- |
| **Tech Screen** | 四级渐进式云存储（新增/前缀检索/用户配额/删除迁移空间归还） | 状态单一事实源（Single Source of Truth）与有序索引 | 把容量增减收敛到唯一私有方法 `_adjust_quota`，迁移/覆盖零漂移 |
| **VO Coding 1（CR）** | 房客修改入住日期并重算支付差价的代码审查 | 分布式双写不一致、并发覆盖写、超时重试双扣 | 精准指出触发时序，给出“乐观锁 + Outbox + 幂等键”三件套 |
| **VO Coding 2** | `N` 名旅客忙碌表求 `>= K` 人共同连续空闲 `>= D` 天的全部区间 | 个体区间预合并 + 半开扫描线 + 连续达标段缝合 | 半开区间 `[check_in, check_out)` 天然兼容“上午退房下午入住” |
| **VO Sys Design** | 房源空房释放与降价提醒订阅服务（单用户每日同类限推 1 次） | 高频闪变抑制、事件版本号防倒挂、按日幂等去重 | 发送前二次校验最新 `listing_version` 防止“刚降价又涨回”假阳性 |

## 二、Tech Screen：四级可扩展配额云存储引擎

### 状态收敛设计原则

要在 45–60 分钟内丝滑写完 Level 1–4 而不推倒重构，底层只需维护三张干净表：
- `files: Dict[str, FileMeta]`：路径到 `(owner_id, size)` 的映射；
- `sorted_paths: List[str]`：始终保序的路径列表，用 `bisect_left` 在 `O(log F + M)` 内完成任意目录前缀扫描（替代全表 `O(F)` 线性扫描）；
- `user_quota / user_used`：每个用户的配额上限与当前已用字节，所有增、删、覆盖、迁移操作统一调用原子校验检查器，杜绝配额泄漏。

```python
import bisect
from dataclasses import dataclass
from typing import Dict, List, Optional


@dataclass
class FileMeta:
    path: str
    owner: str
    size: int


class QuotaCloudStorage:
    def __init__(self) -> None:
        self.files: Dict[str, FileMeta] = {}
        self.sorted_paths: List[str] = []
        self.user_limit: Dict[str, int] = {}
        self.user_used: Dict[str, int] = {}
        self.user_files: Dict[str, set[str]] = {}

    def set_user_quota(self, user_id: str, quota_bytes: int) -> None:
        self.user_limit[user_id] = quota_bytes
        self.user_used.setdefault(user_id, 0)
        self.user_files.setdefault(user_id, set())

    def add_file(self, path: str, size: int, owner: str = "admin") -> bool:
        if path in self.files or size < 0:
            return False
        limit = self.user_limit.get(owner)
        used = self.user_used.get(owner, 0)
        if limit is not None and used + size > limit:
            return False

        self.files[path] = FileMeta(path=path, owner=owner, size=size)
        bisect.insort(self.sorted_paths, path)
        self.user_used[owner] = used + size
        self.user_files.setdefault(owner, set()).add(path)
        return True

    def get_file_size(self, path: str) -> Optional[int]:
        meta = self.files.get(path)
        return meta.size if meta is not None else None

    def search_prefix(self, prefix: str) -> List[str]:
        """利用有序索引二分定位前缀区间，按文件大小降序、路径字典序升序返回。"""
        idx = bisect.bisect_left(self.sorted_paths, prefix)
        matched: List[FileMeta] = []
        while idx < len(self.sorted_paths) and self.sorted_paths[idx].startswith(prefix):
            matched.append(self.files[self.sorted_paths[idx]])
            idx += 1
        matched.sort(key=lambda m: (-m.size, m.path))
        return [f"{m.path}({m.size})" for m in matched]

    def delete_prefix_and_reclaim(self, prefix: str) -> List[str]:
        """Level 4: 批量删除指定前缀下的文件，精确归还各归属人配额并返回受影响路径。"""
        idx = bisect.bisect_left(self.sorted_paths, prefix)
        removed_paths: List[str] = []
        end = idx
        while end < len(self.sorted_paths) and self.sorted_paths[end].startswith(prefix):
            p = self.sorted_paths[end]
            meta = self.files.pop(p)
            self.user_used[meta.owner] -= meta.size
            self.user_files[meta.owner].discard(p)
            removed_paths.append(p)
            end += 1

        del self.sorted_paths[idx:end]
        return removed_paths
```

## 三、VO Coding 1：预订修改重复扣款 Code Review 标准满分答法

面试官展示一段典型问题代码：用户把 3 晚订单改成 5 晚，服务先执行 `db.update_booking_dates(...)` 提交，再同步调 `payment_client.charge_delta(user_id, diff_cents)`。请你按**严重等级从高到低**给出审查结论：

1. **P0 资金资损漏洞（超时重试导致重复扣款）**：若 `payment_client.charge_delta` 在网关侧已扣款成功但响应网络超时，上游客户端或网关自动重试会再次调用接口，且未传绑定本次改期单的确定性 `idempotency_key`，直接造成房客信用卡被双倍扣款。
2. **P0 状态撕裂（DB 先落盘但支付被拒）**：日期已写入数据库占用了房东日历库存，若随后信用卡余额不足扣款失败，没有回滚或补偿状态机（`PENDING_PAYMENT -> CONFIRMED / EXPIRED`），导致“白住锁房”。
3. **P1 并发竞态（Lost Update 覆盖写）**：房客在手机端与网页端同时点击改期，“先查旧日期算差价、再更新”缺乏行级锁或版本号校验，两次差价基于同一旧基准计算，最终应收总额错误。
4. **落地修复蓝图**：
   - 引入改期单 `modification_id` 作为支付网关 `Idempotency-Key`；
   - 在同一个本地数据库事务中执行 `UPDATE bookings SET status='AMENDING', version=version+1 WHERE id=? AND version=?`（乐观锁防并发）并插入一条 `payment_outbox` 记录；
   - 异步 Worker 消费 Outbox 调支付服务，收到最终支付回执后再推进至新日期生效或回滚释放库存。

## 四、VO Coding 2：多旅客日程求至少 `K` 人连续空闲 `D` 天

### 扫描线三步防错实现

给定总人数 `num_guests`、每位旅客各自的忙碌区间列表 `schedules[i]`（可能乱序、同一人内部可能互相重叠，采用半开区间 `[start, end)` 表示从 `start` 入住到 `end` 退房）、全局查询窗口 `[window_start, window_end)`、最少同行人数 `k` 与最少连续天数 `d`。

**千万注意两个必死陷阱**：
1. **单人内部重叠未合并**：若旅客 A 填了 `[1, 5)` 和 `[2, 6)` 两条重叠日程，直接扔进扫描线会在区间 `[2, 5)` 把旅客 A 扣减 **2 次**空闲名额，误伤其他原本空闲的同伴！必须先对每个人的忙碌表单独做区间合并。
2. **相邻达标区间未缝合**：设总人数 4、`k = 3, d = 4`。若 `[1, 3)` 有 4 人空闲、`[3, 6)` 有 3 人空闲，两段各自长度只有 `2` 和 `3`（都 `< 4`），但拼起来在 `[1, 6)` 全程都有 `>= 3` 人空闲（总长 `5 >= 4`）！因此扫描线收集出所有 `free_count >= k` 的原子片段后，**必须先把首尾相接的片段缝合成极大连续区间，最后再过滤跨度 `>= d`**。

```python
from collections import defaultdict
from typing import List, Sequence, Tuple


def _merge_intervals(intervals: Sequence[Tuple[int, int]]) -> List[Tuple[int, int]]:
    valid = sorted((s, e) for s, e in intervals if s < e)
    if not valid:
        return []
    merged: List[Tuple[int, int]] = [valid[0]]
    for s, e in valid[1:]:
        last_s, last_e = merged[-1]
        if s <= last_e:
            merged[-1] = (last_s, max(last_e, e))
        else:
            merged.append((s, e))
    return merged


def find_common_free_windows(
    schedules: Sequence[Sequence[Tuple[int, int]]],
    window_start: int,
    window_end: int,
    min_guests_k: int,
    min_days_d: int,
) -> List[Tuple[int, int]]:
    total_guests = len(schedules)
    if min_guests_k > total_guests or window_end - window_start < min_days_d:
        return []
    if min_guests_k <= 0:
        return [(window_start, window_end)]

    # Step 1: 每位旅客内部去重合并并裁剪至全局查询窗口 [window_start, window_end)
    delta: dict[int, int] = defaultdict(int)
    delta[window_start] += 0
    delta[window_end] += 0

    for person_busy in schedules:
        for s, e in _merge_intervals(person_busy):
            cs = max(window_start, s)
            ce = min(window_end, e)
            if cs < ce:
                delta[cs] -= 1  # 进入忙碌，空闲人数 -1
                delta[ce] += 1  # 结束忙碌，空闲人数 +1

    # Step 2: 扫描相邻时间刻度，提取 free >= k 的原子时间片并无缝拼接
    points = sorted(delta.keys())
    free_cnt = total_guests
    stitched: List[Tuple[int, int]] = []

    for i in range(len(points) - 1):
        t_cur, t_nxt = points[i], points[i + 1]
        free_cnt += delta[t_cur]
        if t_cur < t_nxt and free_cnt >= min_guests_k:
            if stitched and stitched[-1][1] == t_cur:
                stitched[-1] = (stitched[-1][0], t_nxt)
            else:
                stitched.append((t_cur, t_nxt))

    # Step 3: 过滤拼接后总跨度不少于 min_days_d 的区间
    return [(s, e) for s, e in stitched if (e - s) >= min_days_d]
```

## 五、VO System Design 要点：房源余房与降价提醒（防抖动与按日去重）

面对“用户订阅某城市+日期+预算+人数，有空房或降价时推送，且同一用户单日同类提醒最多 1 条”：
1. **写端微批合并（Debouncing Flap）**：房东后台连改三次价格或房客秒订秒退会产生脉冲噪声。变更事件带单调递增 `listing_version` 进入 Kafka，按 `listing_id` 分区做 `30–60s` 时间窗聚合，仅保留窗口末尾最新状态快照再进入匹配引擎。
2. **读端倒排索引过滤**：按 `(city_id, check_in_month)` 对活跃订阅建立内存分片索引，过滤出满足 `guest_capacity >= sub.guests` 且 `total_price <= sub.budget` 的候选订阅。
3. **投递前二次校验 + 原子每日限频**：推送网关在真正发 Push/Email 前，先用 `SET notification_dedupe:{user_id}:{sub_id}:{local_yyyy_mm_dd} 1 NX EX 86400` 抢占当日唯一配额，并回查缓存确认当前 `listing_version` 仍处于可订低价状态，彻底消灭点进去发现已涨价的糟糕体验。
