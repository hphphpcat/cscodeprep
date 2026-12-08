---
slug: uber-surge-pricing-matching-engine
enSlug: uber-interview-process-oa-system-design
title: Uber / Lyft 动态定价与高并发供需匹配引擎设计深度拆解
date: 2026-11-22
topic: 系统设计
focus: Uber
readTime: 9 分钟
figure: /static/figures/uber-surge-pricing.svg
figureAlt: 动态加价与供需滑动窗口流式管道架构图
summary: 完整解析出行平台动态定价（Surge Pricing）的系统架构：从 H3 空间聚合、Flink 滑动窗口平滑防跳变，到 HMAC 签名报价令牌防止下单前后价格漂移的工程实现。
tldr1: 动态定价的核心矛盾是“实时反映供需”与“防止边界网格价格剧烈震荡影响转化”之间的平衡。
tldr2: 采用 H3 六边形网格 + 2 分钟滑动窗口（15 秒步进）并叠加邻域空间平滑，可消除行政区或网格边缘的价格断崖。
tldr3: 通过带 3 分钟 TTL 的 HMAC 签名 Quote Token 锁定展示价，彻底避免并发刷新导致的“看到一个价、扣款另一个价”。
---

## 一、为什么动态定价题是评估架构权衡的经典标尺

Uber、Lyft、Grab 等双边市场平台在 L5 系统设计中经常考察 **Dynamic Surge Pricing**。它不像纯 CRUD 系统那样只看吞吐量，而是同时考验候选人对**流式计算、地理空间平滑、价格一致性与故障降级**的综合掌控力。

## 二、核心数据流与参数设计

整个系统分为三个低耦合平面：**实时信号摄取 → 流式供需窗口计算 → 报价锁定与订单校验**。

| 组件层 | 输入/输出 | 推荐技术选型 | 关键工程参数 |
| --- | --- | --- | --- |
| 信号采集 | 乘客打开 App / 司机空闲心跳 | Kafka（按城市分区） | 仅保留有效心跳，去重同一用户高频刷新 |
| 窗口计算 | 各 H3 网格原始倍率 | Flink Sliding Window | 窗口 2 分钟、步长 15 秒，水位线允许 5 秒乱序 |
| 平滑与护栏 | 最终生效 Surge 倍率 | 内存状态机 + Redis | 邻域加权平滑 + 单分钟变化幅度限幅 `±0.2x` |
| 报价锁定 | 不可篡改报价令牌 | 无状态 HMAC / Redis | 报价有效期 180 秒，下单时强校验签名与起终点 |

## 三、如何防止价格“抽风”与网格边缘断崖

如果在面试白板上只画一个“需求数 / 空闲司机数”公式，通常只能拿到 L4 评价。补充以下两个细节即可明显抬升架构层次：

1. **空间邻域平滑（Spatial Smoothing）**：如果一个 H3 格子倍率 `2.2x`，隔壁仅隔一条马路的格子是 `1.1x`，乘客只需走 50 米就能省一半钱，导致大量虚假跨区下单。工程上会对当前格子与 1-ring（6 个相邻六边形）按权重 `0.6 * self + 0.4 * avg(neighbors)` 做一次卷积平滑。
2. **时间阻尼与限幅（Temporal Damping）**：演唱会散场瞬间需求暴涨时，若倍率从 `1.0x` 直接跳到 `3.5x` 会引发大量乘客取消。通过指数移动平均（EMA）加单周期最大步进（如每分钟最多涨 `0.2x`）与城市级上限护栏（如极端天气封顶 `2.0x`），兼顾市场出清与用户体验。

## 四、可落地的无状态签名报价令牌（Quote Token）实现

报价查询（Read）QPS 往往是实际下单（Write）的 15–20 倍。如果把每一次预览报价都写入数据库，写放大极其惊人。用 **HMAC-SHA256 无状态签名令牌** 即可把预览阶段的存储写入降为零：

```python
import base64
import hashlib
import hmac
import json
import time
from typing import Dict, Optional


class FareQuoteSigner:
    def __init__(self, secret_key: bytes, ttl_seconds: int = 180) -> None:
        self._secret = secret_key
        self._ttl = ttl_seconds

    def issue_quote(self, rider_id: str, h3_cell: str, fare_cents: int, surge: float) -> str:
        payload = {
            "rider_id": rider_id,
            "cell": h3_cell,
            "fare_cents": fare_cents,
            "surge": round(surge, 2),
            "exp": int(time.time()) + self._ttl,
        }
        raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
        sig = hmac.new(self._secret, raw, hashlib.sha256).digest()
        return base64.urlsafe_b64encode(raw).decode() + "." + base64.urlsafe_b64encode(sig).decode()

    def verify_quote(self, token: str, rider_id: str) -> Optional[Dict]:
        try:
            raw_b64, sig_b64 = token.split(".", 1)
            raw = base64.urlsafe_b64decode(raw_b64)
            sig = base64.urlsafe_b64decode(sig_b64)
        except Exception:
            return None

        expected = hmac.new(self._secret, raw, hashlib.sha256).digest()
        if not hmac.compare_digest(sig, expected):
            return None

        data = json.loads(raw.decode("utf-8"))
        if data.get("rider_id") != rider_id or time.time() > data.get("exp", 0):
            return None
        return data
```

## 五、故障降级与面试追问清单

- **问：Flink 实时作业崩溃 5 分钟怎么办？**
  答：报价服务读取 Redis 中带有时间戳的 `last_known_good` 倍率；若数据过期超过 5 分钟，自动衰减回退至历史同时段基准倍率或 `1.0x`，优先保证“能叫到车”，绝不让计价故障阻断下单主链路。
- **问：如何防止恶意刷请求人为抬高某区域 Surge？**
  答：按 `user_id` 在窗口内去重，并只对通过设备风控校验、具备真实位置轨迹的请求计入有效需求分子。
