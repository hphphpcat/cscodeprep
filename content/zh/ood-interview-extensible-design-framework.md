---
slug: ood-interview-extensible-design-framework
title: 北美科技岗位 OOD（面向对象设计）满分框架：四层解耦与可扩展策略模式
date: 2026-11-19
topic: 面向对象与低延迟
focus: OOD 通用
readTime: 8 分钟
figure: /static/figures/ood-extensible-framework.svg
figureAlt: 四层可扩展面向对象设计架构图（门面层、策略层、领域实体层与存储时钟层）
summary: 拆解 Amazon、Stripe、DoorDash、Bloomberg 等大厂高频 OOD 面试（停车计费、文件检索、折扣引擎、电梯调度）的统一解法，展示如何通过四层职责切分轻松接住所有 Follow-up 需求变更。
tldr1: OOD 面试真正淘汰人的不是第一版功能，而是第 30 分钟面试官突然加新规则（如叠加优惠、复合条件筛选）时代码是否被迫大改。
tldr2: 统一采用「门面层 + 策略/规则接口 + 不可变领域实体 + 注入时钟/仓储」四层骨架，新增业务规则只需加类不改核心流程。
tldr3: 拒绝过度设计（不要为了凑模式硬塞 15 个空类），只针对“高度可能变化的需求维度”抽取接口。
---

## 一、为什么很多候选人在 OOD 轮拿到 Lean No Hire

面对“设计一个 Unix `find` 文件过滤引擎”、“设计一个支持多级优惠的购物车计费器”或“设计一个多线程停车场”，常见失分陷阱有两个极端：

- **脚本化堆积**：把所有条件写进一个 80 行的 `if / elif` 大函数，面试官刚一追问“现在要支持 `AND / OR / NOT` 组合条件”，代码立刻失控；
- **过度抽象**：花了 20 分钟画抽象工厂、单例、观察者空壳类，真正核心业务逻辑没写完，连基本用例都跑不通。

## 二、可复用的四层精简 OOD 骨架

在 45 分钟内，保持以下四个层次边界清晰即可兼顾开发速度与扩展性：

1. **Facade / Service 协调层**：暴露简洁外部 API，负责串联流程，不包含具体业务规则判断；
2. **Strategy / Specification 规则层**：把最容易变化的部分（筛选条件、计价规则、车位分配策略）定义为单一职责接口；
3. **Domain Entity 领域模型层**：用类型明确的对象承载数据与自身状态不变量（如订单金额不得为负）；
4. **Repository / Clock 外部依赖层**：通过构造函数注入时间源与存储接口，确保边界测试无需 `sleep()`。

## 三、实战示范：支持任意布尔组合的可扩展文件检索引擎

下面是北美 OOD 最高频母题（Linux `find` 过滤器）的规范实现——注意它如何通过 **Specification + Composite 模式**，只用不到 60 行代码就自然支持未来任意新属性与嵌套逻辑组合：

```python
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Iterable, List


@dataclass(frozen=True)
class FileEntry:
    name: str
    size_bytes: int
    extension: str
    is_dir: bool = False


class FileFilter(ABC):
    @abstractmethod
    def matches(self, entry: FileEntry) -> bool:
        pass

    def __and__(self, other: "FileFilter") -> "FileFilter":
        return AndFilter(self, other)

    def __or__(self, other: "FileFilter") -> "FileFilter":
        return OrFilter(self, other)

    def __invert__(self) -> "FileFilter":
        return NotFilter(self)


class MinSizeFilter(FileFilter):
    def __init__(self, min_bytes: int) -> None:
        self._min_bytes = min_bytes

    def matches(self, entry: FileEntry) -> bool:
        return not entry.is_dir and entry.size_bytes >= self._min_bytes


class ExtensionFilter(FileFilter):
    def __init__(self, ext: str) -> None:
        self._ext = ext.lower().lstrip(".")

    def matches(self, entry: FileEntry) -> bool:
        return not entry.is_dir and entry.extension.lower().lstrip(".") == self._ext


class AndFilter(FileFilter):
    def __init__(self, left: FileFilter, right: FileFilter) -> None:
        self._left = left
        self._right = right

    def matches(self, entry: FileEntry) -> bool:
        return self._left.matches(entry) and self._right.matches(entry)


class OrFilter(FileFilter):
    def __init__(self, left: FileFilter, right: FileFilter) -> None:
        self._left = left
        self._right = right

    def matches(self, entry: FileEntry) -> bool:
        return self._left.matches(entry) or self._right.matches(entry)


class NotFilter(FileFilter):
    def __init__(self, inner: FileFilter) -> None:
        self._inner = inner

    def matches(self, entry: FileEntry) -> bool:
        return not self._inner.matches(entry)


class FileSearchService:
    def search(self, entries: Iterable[FileEntry], predicate: FileFilter) -> List[FileEntry]:
        return [item for item in entries if predicate.matches(item)]
```

## 四、OOD 面试 4 步沟通节奏

1. **前 5 分钟收拢核心用例**：确认本次要支持哪些核心操作、不需要做哪些（例如是否持久化、是否多线程并发）。
2. **用 5 分钟口头对齐类图与变化点**：明确告诉面试官“我把计价/过滤策略抽成接口，因为这是业务最可能新增需求的地方”。
3. **25 分钟写出干净可运行代码**：先写接口与领域对象，再写核心组合与入口类。
4. **最后 10 分钟写 3 个单元测试 + 接住 Follow-up**：演示新增一个 `NamePrefixFilter` 完全不需要修改 `FileSearchService` 一行代码，验证开闭原则（Open-Closed Principle）。
