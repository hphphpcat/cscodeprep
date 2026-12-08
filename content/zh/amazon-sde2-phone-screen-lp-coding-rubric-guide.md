---
slug: amazon-sde2-phone-screen-lp-coding-rubric-guide
enSlug: amazon-sde2-phone-screen-interview-guide
title: Amazon SDE II (L5) 技术电面通关指南：55 分钟 LP 行为追问、单调吞吐二分与时间轴容量调度拆解
date: 2026-12-08
topic: VO 现场面经
focus: Amazon / SDE II (L5) Phone Screen
readTime: 14 分钟
figure: /static/figures/amazon-sde2-phone-screen-rubric.svg
figureAlt: Amazon SDE II L5 技术电面 55 分钟 LP 行为评估漏斗、单调速率二分与扫描线容量分配架构图
summary: 基于北美社招 Amazon SDE II (L5) 真实技术电面（Technical Phone Screen）评分标准拆解：如何在 55 分钟（及面试官压缩时长突发场景）内稳拿 Dive Deep / Ownership 行为高分，并一次写对单调速率二分（Batch Drain Rate）与半开区间容量复用分配（Sweep-Line vs. Min-Heap Host Assignment）完整追问链。
tldr1: Amazon L5 社招电面并非“只考一道简单题的预热关”——标准 55 分钟被严格切为「前 18–22 分钟两道 LP 深挖 + 后 30 分钟带连续变体的生产级编码」，任意一侧低于 L5 独立负责（Scope）水位会直接触发拒信或降级为 L4 评估。
tldr2: L5 与 L4 在 LP 环节的核心分水岭是**“长效机制（Mechanism）而非一次性救火”**：讲根因排查（Dive Deep）必须给出排错淘汰树，讲流程改造（Invent & Simplify）必须对比改造前后的工程指标差值（如 P99 延迟、On-call 告警降幅）。
tldr3: 电面高频的两大算法原型——**离散吞吐率二分搜索**与**时间窗口资源冲突/峰值节点分配**，面试官最看重写代码前口头证完「可行性单调不变量」与「端点相接 `[t1, t2)` 释放优先于占用」的排序序关系。
faq1Q: Amazon SDE II (L5) 技术电面通常持续多久，如果面试官因线上值班迟到压缩了时间怎么办？
faq1A: 标准排期为 55–60 分钟（约 20 分钟 2 道 LP + 30 分钟 Coding 含变体 + 5 分钟反向提问）。AWS 一线工程师因 Sev-2 On-call 晚进会议室并不罕见；一旦时长被压缩到 35 分钟以内，务必主动把单题 LP 首轮陈述压缩到 90 秒（先抛结论与量化结果，细节留给追问），确保为 Coding 与口头 Dry Run 保底留出 20 分钟。
faq2Q: L5 电面的 Coding 难度与北美 New Grad OA / VO 相比有什么本质区别？
faq2A: 题干底层模型多为经典中档算法（区间扫描线、优先队列、答案空间二分、BFS 图遍历），但 L5 往往套着 AWS / 履约中心真实业务外壳，且**必带 1–2 层工程追问**：例如从“判断时间窗是否重叠”一路追问到“输出每条任务具体绑定的物理节点编号”，或追问数据规模扩大到流式输入时如何控制内存。
faq3Q: 为什么很多候选人二分搜索和扫描线代码写出来了，最后还是收到电面 Reject？
faq3A: 高频失分点不在主干思路，而在三处工程细节：① 未向考官证明目标函数的单调性就直接套 `while left < right` 模板；② 整数上取整在 C++/Java 中写成 `(x + k - 1) / k` 未防 32 位有符号溢出；③ 区间端点相接（`end == next_start`）未先跟考官对齐是否允许瞬时复用资源。
faq4Q: Amazon SDE II 电面结束后一般几个工作日出结果进 Virtual Onsite？
faq4A: 北美社招通道推进极快，面试官通常在面完 24 小时内向招聘系统提交书面 Inclined / Not Inclined 评语，绝大多数候选人会在 1–3 个工作日内收到 Recruiter 进入四轮 Virtual Onsite Loop 的排期邮件。
---

## 一、Amazon SDE II (L5) 电面真实结构：为什么 L4 式答法会在社招电面折戟？

在近期北美西雅图（Seattle / Bellevue）、湾区与纽约的社招批次中，不少未命中 HackerRank OA 免试直通条件、或从其他大厂跳槽投递 **Amazon SDE II (L5)** 的工程师，第一关面对的都是由目标组或同 Org 资深工程师主持的 **55 分钟 Chime + LiveCode 技术电面（Technical Phone Screen）**。

很多候选人误以为电面只是“刷一道中等题验明正身”，结果代码写完却在两天后收到冷冻期拒信。复盘面试官在内部评估表里的真实打分项，L5 电面实际同时卡死两条硬指标：

| 评估模块 | 时间预算 | L5 Inclined（通过）核心信号 | 典型 L4 / 挂面失分表现 |
| --- | --- | --- | --- |
| **Part 1：LP 行为与项目审视** | 18–22 分钟（通常 2 题连追 3 层） | 独立界定跨模块根因、用可观测性数据证伪错误假设、落地自动化防复发机制（Mechanism） | 只讲“修了一个空指针 Bug”或全程用“我们组决定”，缺少个人技术拍板与前后量化对比 |
| **Part 2：基础编码到生产级变体** | 28–32 分钟（无编译运行按钮） | 90 秒澄清闭/半开边界 → 写出零语法瑕疵主解 → 10 分钟内无缝扩展出资源槽位映射/单调性证明 | 把 25 分钟耗在第一问基础排序上，导致核心的堆分配/大规模边界追问只剩口头空谈 |
| **突发抗压：压缩时钟管理** | 偶发仅剩 35 分钟（考官 On-call 晚到） | 主动提炼“结论先行”短句回答 LP，写完代码不等提醒自觉跑完 3 组极端用例走查 | 照念事先背好的 6 分钟冗长项目背景，把自己的写码时间挤爆 |

---

## 二、前 20 分钟决胜局：高频 L5 Leadership Principles 拆解与“三层追问”防御

Amazon 电面不会泛泛闲聊，考官手头带着明确分配的 1–2 条领导力准则（最常见组合为 **`Dive Deep` + `Ownership`**，以及 **`Invent and Simplify` + `Deliver Results`**）。以下是社招电面出现率最高的两类提问原型及 L5 高分结构：

### 1. 根因深挖型（Dive Deep + Ownership）：线上隐蔽故障与排错树

- **典型问法**：*“Walk me through a time when you diagnosed a non-obvious production issue or latency regression where initial symptoms pointed in the wrong direction.”*
- **L5 叙事骨架（控制在 2 分钟内交付主干）**：
  1. **一句话定性结果（Headline First）**：先交代业务冲击面与最终止损收益（例如：“我主导排查了结算网关偶发 P99 延迟从 80ms 飙升至 1.9s 的跨可用区抖动，定位到连接池半开探活锁竞争，修复后尾延迟下降 86% 且全年零复发”）。
  2. **排错证伪链（为什么体现 L5 深度）**：不要流水账式报错，重点讲**你提出了哪两个竞争假设、分别抓取了什么指标（Flamegraph、TCP 重传率、连接池等待队列）排除了表面嫌疑**。
  3. **超越补丁的制度闭环（Mechanism）**：如果故事停在“改了个配置重启恢复”，得分最高只有 L4；必须补上一句**你事后加了什么压测门禁、混沌注入或监控告警阈值**，让同类缺陷在 CI/预发阶段即被拦截。

### 2. 效率重构与挫败复盘型（Invent & Simplify / Earn Trust）

- **典型问法**：*“Tell me about an engineering process or legacy bottleneck you simplified proactively, or a technical call you made that missed expectations.”*
- **防踩坑法则**：
  - 谈**流程简化**时，严禁停留在“帮大家写了个脚本很方便”——必须给出**硬量化前后差值**（如发版回归耗时从 4.5 小时压至 22 分钟、每周释放团队 12 人时手工核对成本）。
  - 谈**决策失误/延期**时，切忌找外部借口（“PM 改需求”、“下游组接口崩了”）。遵循 **「失误决策点 → 暴露出的爆炸半径 → 24 小时止损动作 → 沉淀出的架构 Checklist」** 四步闭环，反而最能赢得考官信任。

---

## 三、原型一：时间轴冲突检测 → 最小容量计算 → 物理节点精确分配

在 AWS 计算调度、物流装卸月台排班或日历系统中，面试官极爱用“一组时间区间 `[start, end]`”做由浅入深的三连跳测试，精准识别候选人是“只会背题号”还是具备扎实工程建模功底。

### 第一跳：端点约定澄清与 `O(N log N)` 冲突快速短路

动笔前第一句话必须主动向面试官锁死**区间开闭语义**：
> *“If task A ends at timestamp `10` and task B starts at `10`, can the exact same worker/room pick up task B immediately without cooldown?”*

在绝大多数生产调度场景中答案是 **允许无缝衔接（即半开区间 `[start, end)`）**。此时按起点升序排列后，仅当 `curr_start < prev_end`（严格小于）才构成真实冲突。

### 第二跳 & 第三跳：扫描线峰值统计 vs. 最小堆返回每项任务的专属节点 ID

如果面试官只问**全局最少需要多少台机器/会议室**，**事件扫描线（Sweep Line）** 空间最紧凑；但在 L5 电面中，考官往往紧接着追问第三跳：**“不仅要返回峰值机器数，请直接输出每个任务被分配到了哪一台具体机器编号 `0..K-1`”**——这时扫描线因为丢失了具体机器的身份标识无法直接作答，而**维护 `(释放时间, 机器编号)` 的最小堆**只需改 4 行代码即可一石二鸟！

- **扫描线易错红线**：当 `t` 时刻同时发生上一场结束 `(t, -1)` 与下一场开始 `(t, +1)`，排序元组必须把 `-1` 排在 `+1` 前面（先释放再申请），否则会把无缝交接误算成多占 1 台机器。

```python
import heapq
from typing import List, Tuple


def has_schedule_conflict(intervals: List[Tuple[int, int]]) -> bool:
    """第一跳：半开区间 [start, end) 判定是否存在任意两任务时间重叠。"""
    if len(intervals) < 2:
        return False
    ordered = sorted(intervals, key=lambda seg: seg[0])
    for i in range(1, len(ordered)):
        if ordered[i][0] < ordered[i - 1][1]:
            return True
    return False


def peak_capacity_sweep_line(intervals: List[Tuple[int, int]]) -> int:
    """第二跳（轻量统计版）：事件扫描线求最大并发度，同时间戳严格先处理释放 (-1) 再处理占用 (+1)。"""
    events: List[Tuple[int, int]] = []
    for start, end in intervals:
        if start < end:
            events.append((start, 1))
            events.append((end, -1))

    # Python tuple 默认先排时间戳，时间相同时 -1 排在 +1 之前，确保无缝复用不虚增峰值
    events.sort()
    active = peak = 0
    for _, delta in events:
        active += delta
        if active > peak:
            peak = active
    return peak


def assign_tasks_to_workers(
    intervals: List[Tuple[int, int]],
) -> Tuple[int, List[int]]:
    """
    第三跳（L5 生产扩展版）：返回 (最少所需节点数 K, 与原输入下标一一对应的 worker_id 分配表)。
    时间复杂度 O(N log N)，额外空间 O(N)。
    """
    n = len(intervals)
    if n == 0:
        return 0, []

    # 保留原始任务下标，避免排序后丢失调用方请求顺序
    indexed = sorted(enumerate(intervals), key=lambda item: item[1][0])
    # 最小堆元素: (free_at_time, worker_id)
    busy_heap: List[Tuple[int, int]] = []
    assignment = [-1] * n
    next_worker_id = 0

    for orig_idx, (start, end) in indexed:
        if busy_heap and busy_heap[0][0] <= start:
            # 复用最早空闲且已满足 <= start 的物理节点
            _, wid = heapq.heappop(busy_heap)
        else:
            wid = next_worker_id
            next_worker_id += 1

        assignment[orig_idx] = wid
        heapq.heappush(busy_heap, (end, wid))

    return next_worker_id, assignment
```

---

## 四、原型二：答案空间单调二分（最小批次消费速率 / Koko 同构模型）

另一类在 Amazon L5 电面高频现身的题目通常包装为 **SQS 分片积压清理、仓库分拣机节拍设定或经典批次消费模型**：给定 `N` 个独立任务队列积压量 `batches[i]`，单工作周期最多只能锁定其中一个队列消费 `rate` 个单元（若该队列剩余不足 `rate` 个则清空该队列并等待下一周期），求在硬性截止窗口 `sla_hours` 内清空全部积压的**最小吞吐速率 `rate`**。

### 面试官等待你主动说出口的 3 个满分细节

1. **先声明不可能性防御（Fast Fail）**：由于每个周期最多处理一个队列，当 `sla_hours < len(batches)` 时，哪怕速率无穷大也绝对无法按时清零，应 `O(1)` 直接返回 `-1`（或抛出不可达异常）——这一句边界检查在无提醒情况下写出，在 Rubric 上直接记为 Strong Signal。
2. **用两句话口述单调性（Monotonic Predicate Proof）**：
   - 定义判定函数 `can_drain(rate)`：总周期数 `T(rate) = sum(ceil(b / rate))`。因为对任意正整数 `b`，当 `rate` 增大时 `ceil(b / rate)` 单调不增，所以可行域在 `[1, max(batches)]` 上必然呈 `[False, ..., False, True, ..., True]` 的两段式阶跃形态，寻找首个 `True` 的左边界二分严格成立。
3. **无浮点误差且防溢出的整数上取整**：
   - 严禁写 `math.ceil(b / rate)`（在极大 64 位整数下 IEEE-754 双精度只有 53 bit 尾数，会产生精度截断误判！）。
   - Python 中用 `(b - 1) // rate + 1`；若使用 C++ / Java，写成 `1 + (b - 1) / rate` 比 `(b + rate - 1) / rate` 更安全，彻底杜绝 `b + rate` 越过 `INT_MAX` 溢出成负数。

```python
from typing import List


def min_drain_throughput(batches: List[int], sla_hours: int) -> int:
    """
    计算在 sla_hours 周期内排空所有独立批次积压的最小单周期吞吐率。
    若物理上不可达（sla_hours < 非空批次数），返回 -1。
    时间复杂度: O(N * log(max(batches)))，额外空间复杂度: O(1)。
    """
    non_empty = [b for b in batches if b > 0]
    if not non_empty:
        return 0
    if sla_hours < len(non_empty):
        return -1

    low = 1
    high = max(non_empty)

    # 优化剪枝：当总时限恰好等于队列个数时，单周期必须一次吞下最大队列
    if sla_hours == len(non_empty):
        return high

    def can_finish_within_sla(rate: int) -> bool:
        hours_used = 0
        for count in non_empty:
            # 等价于 ceil(count / rate)，零浮点误差且跨语言移植无 (count + rate) 溢出风险
            hours_used += (count - 1) // rate + 1
            if hours_used > sla_hours:
                return False
        return True

    while low < high:
        mid = low + (high - low) // 2
        if can_finish_within_sla(mid):
            high = mid
        else:
            low = mid + 1

    return low
```

---

## 五、LiveCode 无编译环境下的“最后 4 分钟主动验证模板”

Amazon Chime 配套的在线白板默认不运行代码。写完最后一行右括号后，不要停下来问 *"Does this look good?"*，立刻按下面四步主动收尾：

1. **单元素与下界退化测试**：代入 `batches = [7], sla_hours = 1` 与 `batches = [7], sla_hours = 7`，口头验证 `low == high` 不会死循环且返回精确边界 `7` 和 `1`。
2. **非整除中位卡点测试**：代入 `batches = [4, 11, 20, 23, 30], sla_hours = 6`，快速口算 `mid` 收缩方向，确认命中最小可行整数而非偏大 1 的次优解。
3. **端点贴合测试（针对区间题）**：代入 `[(0, 15), (15, 30)]`，指着 `busy_heap[0][0] <= start` 里的 `<=` 强调复用成立、总节点数维持 `1`。
4. **主动报出精确时空复杂度**：对二分题明确区分输入长度 `N` 与值域上界 `M = max(batches)`，准确说出时间 `O(N log M)`、额外空间 `O(1)`（避免把 `log M` 口误说成 `log N`）。
