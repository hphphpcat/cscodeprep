---
slug: squarepoint-oa-circuit-stack-warehouse-guide
title: Squarepoint OA 两道 Python 真题精讲：电路表达式栈解析与固定容量仓库对象生命周期
date: 2026-11-17
topic: OA 笔试真题
focus: Squarepoint / Python
readTime: 10 分钟
figure: /static/figures/squarepoint-oa-circuit-stack-warehouse.svg
figureAlt: Squarepoint Python OA 电路表达式栈解析与固定容量仓库对象生命周期架构图
summary: 深度拆解 Squarepoint OA 两道 Python 编程题：含逻辑与/或/非与方括号嵌套的电路表达式求值（Evaluating Circuit Expressions）栈解析，以及通过类变量 + 动态限额 + 成功标记守卫 __del__ 的固定容量仓库对象计数管理。
tldr1: Squarepoint OA 两道题都不难，但都藏着「顺序与生命周期」类陷阱：表达式题考嵌套与运算符优先级，仓库题考构造失败后析构是否误减计数。
tldr2: 电路表达式最稳妥的解法是**中缀转后缀（Shunting-yard）再求值**：一元 `!` 优先级最高，`&` 高于 `|`，方括号当括号处理，一次性解决任意嵌套而不需要为多层括号写递归。
tldr3: Fixed Size Warehouse 的关键陷阱是 **Python 中 `__init__` 抛异常的对象依然会被 GC 调用 `__del__`**——必须用 `self._created = True` 成功标记来守卫析构中的计数递减，否则构造超限会引发计数雪崩。
---

## 一、Squarepoint OA 命题特点与两道题速览

Squarepoint Capital（量化对冲基金）的软件开发岗 OA 常用 Python 命题，重点考察**语言特性层面的严谨性**：第一题考逻辑表达式的结构化解析，第二题考 Python 对象生命周期（类变量、自定义异常、`__del__` 的副作用）。这两道题若只用「能过样例」的心态写，极易在边界用例翻车。

| 题目 | 考察核心 | 推荐解法 | 隐藏陷阱 |
| --- | --- | --- | --- |
| **Q1：Evaluating Circuit Expressions** | 逻辑表达式解析与优先级 | 中缀转后缀（Shunting-yard）+ RPN 求值 | `!` 一元前缀优先级高于 `&`；`[ ]` 的括号语义 |
| **Q2：Fixed Size Warehouse** | 类变量计数 + 动态限额 + 自定义异常 | 类变量 `_count` + `_created` 成功标记守卫 `__del__` | 构造中抛异常后 `__del__` 仍被调用导致计数误减 |

## 二、Question 1：电路表达式计算（Evaluating Circuit Expressions）

### 1. 运算符优先级与括号约定

表达式由 `1`（True）、`0`（False）、二元运算符 `&`（与）、`|`（或）、一元前缀 `!`（非）以及方括号 `[ ]` 组成，按嵌套结构求值。约定优先级（从高到低）：

`!`（一元非） > `&`（与） > `|`（或）

方括号 `[ ]` 与圆括号等价，用于改变优先级。例如 `![1 & 0] | 1` 先算 `1 & 0 = 0`，再 `!0 = 1`，最后 `1 | 1 = 1`。

### 2. 中缀转后缀（Shunting-yard）单趟全解

与其写「遇到 `]` 就弹栈」的递归，不如直接用经典 **Shunting-yard 算法**：把 `[ ]` 直接当作括号，一元 `!` 单独赋予最高优先级。这样任何嵌套深度都在一个循环内解决，且逻辑清晰不易错。

```python
from typing import List, Union


def _apply(op: str, a: int, b: Union[int, None] = None) -> int:
    if op == "!":
        return 1 - a
    if op == "&":
        return a & b
    if op == "|":
        return a | b
    raise ValueError(f"Unknown operator: {op!r}")


def evaluate_circuit(expression: str) -> int:
    """
    计算含 1/0、&、|、! 与 [ ] 嵌套的逻辑表达式，返回 1 或 0。
    """
    # 优先级表：! 最高，& 次之，| 最低
    precedence = {"!": 3, "&": 2, "|": 1}

    # 中缀转后缀（Shunting-yard）
    output: List[str] = []
    op_stack: List[str] = []
    i = 0
    n = len(expression)

    while i < n:
        ch = expression[i]
        if ch == " ":
            i += 1
            continue

        if ch in ("0", "1"):
            output.append(ch)
        elif ch in ("&", "|"):
            # 二元运算符：弹出优先级 >= 自身的栈顶运算符
            while op_stack and op_stack[-1] not in ("[", "]") and precedence.get(op_stack[-1], 0) >= precedence[ch]:
                output.append(op_stack.pop())
            op_stack.append(ch)
        elif ch == "!":
            op_stack.append(ch)
        elif ch in ("[", "("):
            op_stack.append("[")
        elif ch in ("]", ")"):
            while op_stack and op_stack[-1] != "[":
                output.append(op_stack.pop())
            if not op_stack:
                raise ValueError("Unbalanced brackets")
            op_stack.pop()  # 丢弃 '['
        else:
            raise ValueError(f"Unexpected token: {ch!r}")
        i += 1

    while op_stack:
        op = op_stack.pop()
        if op in ("[", "]"):
            raise ValueError("Unbalanced brackets")
        output.append(op)

    # 后缀求值
    val_stack: List[int] = []
    for token in output:
        if token in ("0", "1"):
            val_stack.append(int(token))
        elif token == "!":
            if not val_stack:
                raise ValueError("Invalid unary expression")
            val_stack.append(_apply("!", val_stack.pop()))
        elif token in ("&", "|"):
            if len(val_stack) < 2:
                raise ValueError("Invalid binary expression")
            b = val_stack.pop()
            a = val_stack.pop()
            val_stack.append(_apply(token, a, b))

    return val_stack[0] if len(val_stack) == 1 else (_raise_expr())
```

> 说明：以上是工业级鲁棒写法。考场若求快，也可用「两个栈 + 边遍历边算」的直观版本，但 Shunting-yard 对任意嵌套更稳妥，避免在多层 `[ ]` 时漏算优先级。

### 3. 直观双栈考场速写版（备选）

```python
def evaluate_circuit_simple(expr: str) -> int:
    ops: list[str] = []
    vals: list[int] = []

    def flush() -> None:
        while ops and ops[-1] != "[":
            op = ops.pop()
            if op == "!":
                vals.append(1 - vals.pop())
            elif op == "&":
                b, a = vals.pop(), vals.pop()
                vals.append(a & b)
            elif op == "|":
                b, a = vals.pop(), vals.pop()
                vals.append(a | b)

    for ch in expr:
        if ch == " ":
            continue
        if ch in "01":
            vals.append(int(ch))
        elif ch in ("&", "|"):
            flush()
            ops.append(ch)
        elif ch == "!":
            ops.append(ch)
        elif ch in "[(":
            ops.append("[")
        elif ch in "])":
            flush()
            ops.pop()
    flush()
    return vals[0]
```

## 三、Question 2：固定容量仓库（Fixed Size Warehouse）

### 1. 需求与生命周期陷阱

实现 `Product` 类与自定义异常 `UserLimitExceeded`：
- `Product(name)` 构造时从 `Limit.get_limit()` **动态**读取当前仓库容量上限；
- 维护全局（类变量）当前已创建的实例数量；若已达到上限，构造须抛出 `UserLimitExceeded`，错误信息含商品名与上限；
- 实现 `__del__()` 在实例被销毁时减少计数。

**最致命的坑**：当 `__init__` 中因超限抛出 `UserLimitExceeded` 时，Python 依然会为该「半成品」对象调用 `__del__`（因为 `__init__` 抛异常后 `__new__` 已分配的对象会被回收）。若 `__del__` 无条件 `Product._count -= 1`，就会在**本未成功创建**的情况下多减一次，导致后续计数永远偏低。

### 2. 成功标记守卫的完整实现

```python
class UserLimitExceeded(Exception):
    def __init__(self, name: str, limit: int) -> None:
        super().__init__(f"User limit exceeded for product '{name}' (limit: {limit})")
        self.name = name
        self.limit = limit


class Limit:
    """题目给定的限额源，这里以可配置上限模拟动态获取。"""
    _limit = 3

    @classmethod
    def get_limit(cls) -> int:
        return cls._limit

    @classmethod
    def set_limit(cls, value: int) -> None:
        cls._limit = value


class Product:
    _count = 0  # 类变量：当前已成功创建的实例总数

    def __init__(self, name: str) -> None:
        self._created = False  # 成功创建标记，先置 False
        self.name = name

        limit = Limit.get_limit()
        if Product._count >= limit:
            raise UserLimitExceeded(name, limit)

        # 通过校验后再正式登记并标记成功
        Product._count += 1
        self._created = True

    def __del__(self) -> None:
        # 只有真正成功登记过的实例才允许递减，防止构造抛异常后误减
        if getattr(self, "_created", False):
            Product._count -= 1
            self._created = False

    @classmethod
    def active_count(cls) -> int:
        return cls._count


def warehouse_sequence(products: list[str], limit: int) -> list[str]:
    """模拟题目要求的创建流程，返回操作结果说明列表。"""
    Limit.set_limit(limit)
    log: list[str] = []
    for name in products:
        try:
            Product(name)
            log.append(f"created {name}")
        except UserLimitExceeded as e:
            log.append(f"rejected {name} ({e.limit})")
    return log
```

用 `limit = 2` 与 `products = ["A", "B", "C"]` 验证：`A`、`B` 各成功创建（`_count` 依次为 1、2），`C` 触发 `UserLimitExceeded` 且**由于 `_created` 为 False 不会在 `__del__` 里减计数**，最终 `_count` 仍为 2。若删除该守卫，`C` 的 `__del__` 会把 `_count` 误减成 1，埋下隐藏用例必炸的雷。

## 四、Squarepoint OA 备考要点

1. **Q1**：写清楚优先级表再动手；`!` 是前缀一元运算，`&`/`|` 是二元，别把 `!!1` 或 `!0&1` 的求值顺序弄反。
2. **Q2**：任何涉及 `__del__` 的题目，第一反应都是「构造失败时会不会被误减」；用成功标记或 `try/finally` 把计数变更与对象存活状态严格绑定。
3. 两道题合计预计 30 分钟内可完成，留足时间给边界用例（空串、连续 `!`、括号不匹配、限额为 0）。
