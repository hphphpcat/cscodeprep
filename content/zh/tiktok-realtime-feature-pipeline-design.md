---
slug: tiktok-realtime-feature-pipeline-design
title: 短视频推荐与实时特征管道工程复盘：消除 Train-Serve Skew 的完整架构
date: 2026-11-21
topic: 机器学习系统
focus: TikTok / MLE
readTime: 9 分钟
figure: /static/figures/tiktok-realtime-features.svg
figureAlt: 短视频推荐系统实时特征存储与多阶段排序漏斗架构图
summary: 针对北美 MLE 与推荐系统面试，系统拆解亿级视频召回-粗排-精排-重排漏斗、Flink 秒级实时特征更新、Online Feature Logging 避免训练预测不一致，以及延迟反馈样本拼接方法。
tldr1: 短视频推荐的核心胜负手在秒级实时反馈——用户刚划走 3 条体育视频，下一次刷新必须立即反映兴趣偏移。
tldr2: 解决 Train-Serve Skew 最可靠的工业做法是“在线推理落盘特征快照（Feature Logging）”，而非离线事后用 SQL 重新回算。
tldr3: 面试需覆盖完整 4 级漏斗（召回 → 粗排 → MMoE 多目标精排 → 多样性重排）与冷启动探索流量分配。
---

## 一、短视频推荐系统与其他推荐场景的本质区别

与传统电商或新闻信息流不同，短视频消费具有三个极端特征：**单次曝光反馈极快（1–15 秒即产生完播或秒划信号）、强隐式负样本（快速划走）、以及海量新上传视频的冷启动诉求**。

因此，在 MLE System Design 面试中，只讲双塔模型（Two-Tower）和 DeepFM 远远不够，必须把**实时特征管道与样本一致性工程**作为核心模块讲透。

## 二、四阶段推荐漏斗与延迟预算分配

假设端到端推荐接口 P99 延迟预算为 **180ms**，每一层的候选规模与模型选型必须严格匹配算力预算：

| 阶段 | 候选集规模 | 延迟预算 | 核心模型与目标 |
| --- | --- | --- | --- |
| 1. 多路召回（Retrieval） | `10^8 -> 2,000` | `≤ 35ms` | 双塔 ANN（HNSW/IVF）、协同过滤、关注链、热门与新视频探索池 |
| 2. 粗排（Pre-Ranking） | `2,000 -> 200` | `≤ 25ms` | 轻量解耦双塔 / Cold-Start 蒸馏模型，过滤明显低质候选 |
| 3. 精排（Deep Ranking） | `200 -> 30` | `≤ 70ms` | MMoE / PLE 多任务网络，同时预测完播率、时长、点赞、分享、跳过概率 |
| 4. 重排（Re-Ranking） | `30 -> 8` | `≤ 20ms` | DPP / MMR 多样性打散、同作者频控、曝光去重（Bloom / Redis） |

## 三、核心工程难题：如何彻底消除 Train-Serve Skew

在北美高级 MLE 面试中，**训练-推理特征不一致（Train-Serve Skew）**几乎是必考追问。如果离线训练用 Hive 定时任务回算“过去 1 小时点击率”，而线上用 Flink 实时累加，时间对齐偏差（Time-Travel Leakage）会直接导致离线 AUC 上涨但线上 A/B 下跌。

### 工业级解法：Online Feature Logging + 流式样本拼接
1. **Serving 时记录精确特征**：排序服务每次打分时，把实际输入模型的特征向量连同 `request_id` 异步写入 Kafka 特征日志流；
2. **Label 流异步回流拼接**：用户产生完播、点赞或关闭事件后，通过 Flink 带时间窗口（例如 5–15 分钟归因窗口）的流式 Join，按 `(request_id, video_id)` 将真实标签拼回到对应的特征快照上；
3. **实时在线更新（Online Learning）**：拼接完成的训练样本直接送入参数服务器或分布式增量训练集群，每隔 5–15 分钟把增量 Embedding 权重同步给线上推理节点。

```python
from collections import deque
from typing import Deque, Dict, Tuple


class RealTimeUserCounter:
    """Sliding-window real-time feature counter (e.g. last 10m category skips)."""

    def __init__(self, window_seconds: int = 600) -> None:
        self._window = window_seconds
        self._events: Dict[str, Deque[Tuple[int, str]]] = {}
        self._counts: Dict[str, Dict[str, int]] = {}

    def _evict(self, user_id: str, now_ts: int) -> None:
        q = self._events.get(user_id)
        if not q:
            return
        cutoff = now_ts - self._window
        bucket = self._counts[user_id]
        while q and q[0][0] < cutoff:
            _, tag = q.popleft()
            bucket[tag] -= 1
            if bucket[tag] <= 0:
                del bucket[tag]

    def record(self, user_id: str, tag: str, ts: int) -> None:
        self._events.setdefault(user_id, deque()).append((ts, tag))
        bucket = self._counts.setdefault(user_id, {})
        bucket[tag] = bucket.get(tag, 0) + 1
        self._evict(user_id, ts)

    def get_features(self, user_id: str, now_ts: int) -> Dict[str, int]:
        self._evict(user_id, now_ts)
        return dict(self._counts.get(user_id, {}))
```

## 四、面试官常追问的 3 个业务与评估细节

1. **新发布视频没有历史交互怎么冷启动？**
   基于视频多模态内容（封面/帧视觉向量 + ASR 语音文本 + 标题 Tag）做内容召回，并分配固定的初始保底曝光池（如 300–500 次精准流量试探），依据首批完播率决定是否晋级更大流量池。
2. **多任务分数怎么融合成单一排序分？**
   使用非线性融合公式 `Score = w1 * E[WatchTime] + w2 * P(Finish) + w3 * P(Share) - w4 * P(QuickSkip)`，并通过贝叶斯优化或在线实验动态校准权重。
3. **线上 A/B 实验最怕什么污染？**
   作者侧或社交网络存在**网络效应（Network Interference）**，除了常规用户分桶，测试激励创作者的策略时需采用 Cluster Randomization（按创作者/社区聚类分桶）。
