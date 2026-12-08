---
slug: distributed-rate-limiter-production-design
title: 分布式限流器生产级设计指南：令牌桶、滑动窗口与 Redis Lua 原子实现
date: 2026-11-20
topic: 系统设计
focus: Infrastructure
readTime: 8 分钟
figure: /static/figures/distributed-rate-limiter.svg
figureAlt: API 网关与单 RTT Redis Lua 原子分布式限流架构图
summary: 从面试常考的分布式 API Rate Limiter 出发，对比四种经典限流算法边界差异，给出可直接上生产的 Redis Lua 单往返原子令牌桶脚本，以及百万 QPS 场景下的本地令牌批租借优化。
tldr1: 固定窗口计数器存在“窗口临界点双倍突刺”漏洞，生产环境优先选用 Token Bucket（允许合理突发）或 Sliding Window Counter。
tldr2: 在多实例网关下，必须把“读取余额 → 补充令牌 → 扣减写回”打包进 Redis Lua 脚本，消除竞态条件并压缩为 1 次网络 RTT。
tldr3: 当单热点 Key 超过 Redis 单分片上限时，可引入本地配额批租借（Batch Token Leasing）并配置清晰 Fail-Open 容错策略。
---

## 一、四种限流算法的精确对比（白板开场 2 分钟）

几乎所有后端与云平台团队都考过“设计一个分布式 API 限流器”。开场用一张对比表迅速对齐业务诉求，能立刻展现你的工程条理：

| 算法 | 突发流量处理 | 内存占用 | 核心优缺点 |
| --- | --- | --- | --- |
| Fixed Window（固定窗口） | 临界点可能放行 `2x` 配额 | `O(1)` / Key | 实现极简，但存在窗口边界突刺 |
| Sliding Window Log（滑动日志） | 绝对精确 | `O(QPS)` / Key | 精度最高，但需存每次请求时间戳，高 QPS 内存爆炸 |
| Sliding Window Counter（滑动计数） | 加权估算近似平滑 | `O(1)` / Key | 兼顾极低内存与较高精度，适合通用 HTTP API |
| Token Bucket（令牌桶） | 允许可控突发（`capacity`） | `O(1)` / Key | 最贴合真实互联网流量曲线，支持按接口权重扣不同令牌数 |

## 二、为什么必须用 Redis Lua 而不是 GET + SET

在分布式网关集群中，如果网关 A 和网关 B 并发执行“先 `GET` 剩余令牌 → 本地减 1 → 再 `SET` 回 Redis”，高并发下必然发生严重的竞态超卖（Race Condition），同时耗费多次网络往返。

利用 Redis 单线程执行 Lua 脚本的原子特性，只需 **1 次网络 RTT** 即可完成惰性补充令牌与扣减判定：

```lua
-- KEYS[1]: rate_limit:{tenant}:{route}
-- ARGV[1]: capacity (max burst tokens)
-- ARGV[2]: refill_rate_per_sec
-- ARGV[3]: now_ms (current timestamp in milliseconds)
-- ARGV[4]: cost (tokens requested, default 1)

local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now_ms = tonumber(ARGV[3])
local cost = tonumber(ARGV[4])

local data = redis.call("HMGET", key, "tokens", "last_ms")
local tokens = tonumber(data[1])
local last_ms = tonumber(data[2])

if tokens == nil then
  tokens = capacity
  last_ms = now_ms
else
  local elapsed_sec = math.max(0, (now_ms - last_ms) / 1000.0)
  tokens = math.min(capacity, tokens + elapsed_sec * rate)
end

local allowed = 0
local retry_after_ms = 0

if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
else
  retry_after_ms = math.ceil(((cost - tokens) / rate) * 1000)
end

local ttl_sec = math.ceil((capacity / rate) * 2)
redis.call("HMSET", key, "tokens", tokens, "last_ms", now_ms)
redis.call("EXPIRE", key, math.max(ttl_sec, 60))

return { allowed, math.floor(tokens), retry_after_ms }
```

## 三、L5/L6 深度追问：突破单分片 QPS 与容错策略

1. **单热点租户每秒 50 万请求打爆单个 Redis 分片怎么办？**
   采用**分级配额租借（Local Batch Leasing）**：每台 API 网关不再每来 1 个请求就查一次 Redis，而是在本地内存缓存一小批令牌（例如每次向 Redis 批量申请 100 个令牌，耗尽或超过 200ms 再续租）。这样可将 Redis QPS 降低 1–2 个数量级，代价仅是极轻微的跨机误差。
2. **Redis 集群短暂超时，网关该放行还是拒绝？**
   按接口风险分级决策：对普通读接口和核心下单链路通常采用 **Fail-Open + 本地兜底保护阈值**（防止限流器故障拖垮全站）；对高成本外部计费 API 或防刷登录接口则采用 **Fail-Closed** 或触发验证码降级。
3. **响应头规范（API 工程素养）**：
   放行或返回 `HTTP 429 Too Many Requests` 时，规范返回 `X-RateLimit-Limit`、`X-RateLimit-Remaining` 和 `Retry-After`（直接取自脚本返回的 `retry_after_ms`），方便客户端执行指数退避。
