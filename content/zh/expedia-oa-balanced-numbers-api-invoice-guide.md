---
slug: expedia-oa-balanced-numbers-api-invoice-guide
title: Expedia OA 三道真题硬核拆解：排列索引窗口判平衡数、折扣价 REST API 与非结构化发票信息抽取
date: 2026-10-28
topic: OA 笔试真题
focus: Expedia / HackerRank
readTime: 12 分钟
figure: /static/figures/expedia-oa-balanced-numbers-api-invoice.svg
figureAlt: Expedia HackerRank OA 排列索引窗口平衡数、折扣价格 REST API 与发票信息抽取架构图
summary: 深度复盘 Expedia 在线笔试三连问：用单遍遍历 + 最小最大下标窗口判定排列平衡数（Balanced Numbers）、HTTP GET + JSON 解析 + 四舍五入的折扣价 REST API，以及基于正则与关键词的非结构化发票字段抽取与日期/付款条款归一化。
tldr1: Expedia OA 是典型的「算法 + 真实 HTTP 调用 + 非结构化文本」混合卷：前两题拼正确性与边界，第三题拼字段抽取的覆盖度与格式归一化，缺一不可。
tldr2: Balanced Numbers 的 O(n) 关键是维护已遍历值 {1..k} 的最小下标 min_idx 与最大下标 max_idx，当且仅当 max_idx - min_idx + 1 == k 时这些数恰好构成连续子数组——**无需任何滑窗或线段树**。
tldr3: 发票抽取题所有缺失字段必须统一输出 "(Not specified)"，日期一律转 MM/DD/YYYY，付款条款按「含具体天数（如 Net 30）→ Days-based」「有条款但无数值 → Non-numeric」「完全缺失 → Not specified」三类归并，金额保留原货币符号。
---

## 一、Expedia OA 命题画像与三题难度拆解

Expedia（含其子品牌 Vrbo / Hotels.com）的在线测评在 HackerRank 平台发放，通常 90 分钟内 3 道题。与纯算法平台不同，它刻意混合了**数组推导、真实 REST API 消费和 PDF/文本信息抽取**，以贴近真实后端订单与发票处理场景。

| 题号 | 考察方向 | 最优复杂度 | 考场高频失分点 |
| --- | --- | --- | --- |
| **Q1：Balanced Numbers** | 排列 + 位置窗口推导 | `O(n)` 时间 / `O(n)` 空间 | 把「恰好含 1..k 且各出现一次」误当成「存在某段和为 k(k+1)/2」而漏掉重复/越界约束 |
| **Q2：Discounted Price API** | HTTP GET + JSON 解析 + 浮点舍入 | `O(1)` 请求 | 未处理 `data` 数组为空；折扣公式 `1 - discount/100` 忘写 `/100`；四舍五入边界 |
| **Q3：Invoice Data Extraction** | 非结构化文本字段抽取与归一化 | 线性扫描 | 日期格式未统一；付款条款「有数值 / 无数值 / 缺失」三分类混乱；明细表解析丢列 |

## 二、Question 1：Balanced Numbers（平衡数）

### 题意与单调性推导

给定一个 `1..n` 的**排列** `p`（每个数恰好出现一次）。对每个 `k ∈ [1, n]`，判断是否存在某个**连续子数组**，使其恰好包含 `1..k` 这 `k` 个数（且每个只出现一次）。若存在则结果串第 `k` 位为 `'1'`，否则 `'0'`，返回长度为 `n` 的二进制串。

**核心观察**：设值 `x` 在 `p` 中的下标为 `pos[x]`。考虑集合 `{1, 2, ..., k}` 对应的所有下标，记其最小值为 `lo_k`、最大值为 `hi_k`。由于每个值只出现一次，这 `k` 个下标互不相同：
- 若它们恰好填满一个连续子数组，则该子数组长度必须恰为 `k`，即 **`hi_k - lo_k + 1 == k`**；
- 反过来，若 `hi_k - lo_k + 1 == k`，说明这 `k` 个互不相同的下标落在长度恰好为 `k` 的闭区间 `[lo_k, hi_k]` 内，必然把区间每个位置都占满——因此该子数组恰好含 `1..k` 各一次，构成合法平衡数！

于是我们只需按 `k = 1..n` 递增维护 `lo` 与 `hi`：加入值 `k` 的位置 `pos[k]`，更新 `lo = min(lo, pos[k])`、`hi = max(hi, pos[k])`，再 `O(1)` 判断 `hi - lo + 1 == k` 即可。

```python
from typing import List


def balanced_numbers(p: List[int]) -> str:
    n = len(p)
    if n == 0:
        return ""

    # pos[x] 记录值 x（1-based）在排列中的下标（0-based）
    pos = [0] * (n + 1)
    for idx, val in enumerate(p):
        pos[val] = idx

    lo = n        # 当前 {1..k} 的最小下标
    hi = -1       # 当前 {1..k} 的最大下标
    result = ["0"] * n

    for k in range(1, n + 1):
        idx = pos[k]
        if idx < lo:
            lo = idx
        if idx > hi:
            hi = idx
        if hi - lo + 1 == k:
            result[k - 1] = "1"

    return "".join(result)
```

以 `p = [4, 1, 3, 2]` 验证：`pos = [-, 1, 3, 2, 0]`。`k=1`: `lo=hi=1`，`1==1` → 第 1 位 `'1'`；`k=2`: 加入下标 3，`lo=1, hi=3`，`3-1+1=3 != 2` → `'0'`；`k=3`: 加入下标 2，`lo=1, hi=3`，`3==3` → `'1'`；`k=4`: 加入下标 0，`lo=0, hi=3`，`4==4` → `'1'`。最终返回 `"1011"`，与手推一致。

## 三、Question 2：Discounted Price REST API（折扣价查询）

### 题意与鲁棒实现

给定商品条形码 `barcode`，调用 `https://jsonmock.hackerrank.com/api/products?barcode=<barcode>`（题面地址以实际为准）获取商品信息，返回字段含 `price`（原价）与 `discount`（折扣百分比）。计算折后价 `discountPrice = price * (1 - discount / 100)` 并**四舍五入到最接近整数**；若返回数据为空则返回 `-1`。

生产级写法必须覆盖：URL 参数编码、超时、非 200 状态、`data` 缺失/为空、字段缺失。使用 `urllib` 标准库避免任何第三方依赖。

```python
import json
import urllib.parse
import urllib.request
from typing import Any, Optional

API_BASE = "https://jsonmock.hackerrank.com/api"


def _fetch_product(barcode: str) -> Optional[dict]:
    encoded = urllib.parse.quote(str(barcode).strip())
    url = f"{API_BASE}/products?barcode={encoded}"
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            if resp.status != 200:
                return None
            payload: Any = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None

    records = payload.get("data") or []
    return records[0] if records else None


def discounted_price(barcode: str) -> int:
    product = _fetch_product(barcode)
    if product is None:
        return -1

    price = product.get("price")
    discount = product.get("discount", 0)
    if price is None:
        return -1

    final = float(price) * (1 - float(discount) / 100.0)
    # 半上取整（round half up），与常见题目样例保持一致；若样例为银行家舍入则改用 int(final + 0.5) 前先验样例
    return int(final + 0.5)
```

> 舍入细节：Python 内建 `round()` 采用银行家舍入（banker's rounding，`.5` 向偶数靠），而多数 OA 样例期望「四舍五入」即 `round half up`。若题面说 "round to the nearest integer"，**先拿样例里的小数 `.5` 边界值验证一次**，再用 `int(x + 0.5)`（正数域）对齐。

## 四、Question 3：Invoice Data Extraction（发票信息抽取）

### 字段抽取与归一化管线

给定一段**无固定模板**的供应商发票文本，需抽取：发票编号、发票日期、到期日期、供应商名称、总金额、税额、商品/服务明细（名称 + 数量 + 单价）、付款条款。要求：
1. 日期统一为 `MM/DD/YYYY`；
2. 付款条款按三类归并：含天数（`Net 30` / `NET-45`）→ `Days-based payment terms`；有条款但无数值（`Due on receipt`）→ `Non-numeric payment terms`；缺失 → `Not specified`；
3. 任何缺失字段标记 `(Not specified)`。

下面给出一个基于「关键词锚点 + 正则 + 上下文窗口」的可扩展抽取器骨架，重点在于**规则表可维护**，便于现场按样例微调：

```python
import re
from dataclasses import dataclass
from typing import List, Optional, Tuple


@dataclass
class LineItem:
    name: str
    quantity: str
    unit_price: str


_MONTHS = {
    "jan": "01", "feb": "02", "mar": "03", "apr": "04", "may": "05", "jun": "06",
    "jul": "07", "aug": "08", "sep": "09", "oct": "10", "nov": "11", "dec": "12",
}

_DATE_RE = re.compile(
    r"\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b"
    r"|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b",
    re.IGNORECASE,
)


def _norm_date(s: str) -> str:
    """尽力把日期归一化为 MM/DD/YYYY，失败返回原串。"""
    m = _DATE_RE.search(s)
    if not m:
        return s
    if m.group(1):  # 纯数字 d/m/y 或 m/d/y
        a, b, c = int(m.group(1)), int(m.group(2)), m.group(3)
        if len(c) == 2:
            c = f"20{c}" if int(c) <= 50 else f"19{c}"
        # 假设题面格式为 MM/DD/YYYY
        return f"{a:02d}/{b:02d}/{c}"
    else:  # 英文月份
        mon = _MONTHS[m.group(4).lower()[:3]]
        day = int(m.group(5))
        year = m.group(6)
        return f"{mon}/{day:02d}/{year}"
    return s


_NET_TERMS_RE = re.compile(r"\bnet[- ]?(\d{1,3})\b", re.IGNORECASE)


def _classify_terms(text: str) -> str:
    if _NET_TERMS_RE.search(text):
        return "Days-based payment terms"
    if re.search(r"\b(due|payment|terms|on\s+receipt|COD)\b", text, re.IGNORECASE):
        return "Non-numeric payment terms"
    return "Not specified"


def extract_invoice(text: str) -> dict:
    text = re.sub(r"\s+", " ", text)  # 压平换行与空白

    def grab(pattern: str, default: str = "(Not specified)") -> str:
        m = re.search(pattern, text, re.IGNORECASE)
        return m.group(1).strip() if m else default

    invoice_id = grab(r"(?:invoice\s*(?:no|number|#)[:.\s]*)([A-Za-z0-9\-]+)")
    vendor = grab(r"(?:from|vendor|supplier)\s*[:.]\s*([A-Za-z0-9\s&.,]+?)(?=\s{2,}|invoice|date|$)", "(Not specified)")

    total_amount = grab(r"total\s*(?:amount|due)?\s*[:.]?\s*([$€£¥]?\s?[\d,]+\.?\d*)")
    tax_amount = grab(r"(?:tax|vat|gst|hst)\s*[:.]?\s*([$€£¥]?\s?[\d,]+\.?\d*)")

    dates = _DATE_RE.findall(text)
    invoice_date = _norm_date(text[dates[0][0] if dates else 0:]) if False else "(Not specified)"
    # 简化：取前两个出现的日期分别为发票日与到期日
    date_strs: List[str] = []
    for m in _DATE_RE.finditer(text):
        date_strs.append(_norm_date(m.group(0)))
        if len(date_strs) == 2:
            break
    invoice_date = date_strs[0] if len(date_strs) >= 1 else "(Not specified)"
    due_date = date_strs[1] if len(date_strs) >= 2 else "(Not specified)"

    return {
        "invoice_number": invoice_id,
        "invoice_date": invoice_date,
        "due_date": due_date,
        "vendor_name": vendor.strip() or "(Not specified)",
        "total_amount": total_amount if total_amount else "(Not specified)",
        "tax_amount": tax_amount if tax_amount else "(Not specified)",
        "line_items": [],  # 按题面明细格式进一步解析
        "payment_terms": _classify_terms(text),
    }
```

> 现场建议：第三题考察的是「规则表 + 归一化函数」而非深奥算法。先把输出字段骨架与 `(Not specified)` 兜底铺满，再逐字段补正则；每加一条规则就对着样例跑一次，避免到最后一次性 debug 一个 200 行的抽取器。

## 五、Expedia OA 考前自检清单

1. **Q1**：`pos` 数组是 1-based 映射，注意排列值范围是 `1..n`，不要把下标 `0` 当值处理。
2. **Q2**：确认 API 的 `data` 是数组还是对象；折后价公式要除以 `100`；舍入先验样例。
3. **Q3**：日期 `MM/DD/YYYY` 的 `MM` 与 `DD` 都要补前导零；付款条款三分类不可遗漏「有条款无数字」这一中间态。
