---
slug: nvidia-ignite-oa-memory-page-bitmask-guide
title: NVIDIA Ignite HackerRank OA 真题解析：4KB 虚拟内存页判定与 32 位无溢出位掩码构造
date: 2026-11-09
topic: OA 笔试真题
focus: NVIDIA / HackerRank
readTime: 8 分钟
figure: /static/figures/nvidia-ignite-bitmask-oa.svg
figureAlt: NVIDIA Ignite OA 32 位内存页号切分与无溢出位掩码构造示意图
summary: 针对 NVIDIA Ignite 与系统软件方向 HackerRank OA，深入拆解两道高频底层位运算真题——判断两个 32 位地址是否同属一个 4KB 内存页，以及构造闭区间 [lo, hi] 的十六进制 32 位掩码，重点剖析 C/C++ 有符号算术右移与 32 位左移未定义行为（UB）陷阱。
tldr1: 4KB 内存页等于 4096（2^12）字节，最低 12 位为页内偏移（Page Offset），高 20 位为虚拟页号（VPN），判定同页只需验证 `((addr1 ^ addr2) >> 12) == 0`。
tldr2: 构造 `[lo, hi]` 全 1 掩码时，若在 C/C++ 中直接写 `(1U << (hi - lo + 1)) - 1`，当 `lo = 0, hi = 31` 时 `1U << 32` 触发 C 标准未定义行为（x86 下常变成 `0`），必须提升到 `uint64_t`（`1ULL`）运算。
tldr3: NVIDIA HackerRank OA 除两道编程题外通常附带 OS、虚拟内存、指针与测试相关的多选题，总时长约 90 分钟，提交前务必构造 `0x0fff` vs `0x1000` 及 `0xffffffff` 极限用例。
---

## 一、NVIDIA Ignite OA 测评特点：代码极短，但专抓底层细节

与互联网大厂偏爱动态规划或图论不同，**NVIDIA（含 Ignite 早期项目、SWE Intern 与系统/驱动软件方向）** 在 HackerRank 在线测评中非常看重候选人对二进制表示、内存寻址与无符号整数边界的掌控力。

这类题往往十来行代码就能写完，但如果在 C/C++/Java 中忽略了**有符号数算术右移补符号位**或**移位宽度等于类型位宽的未定义行为**，就会在 HackerRank 隐藏极端测试点上莫名丢掉 30%–50% 的分数。

| 维度 | NVIDIA Ignite OA 实战信息 |
| --- | --- |
| **测评平台** | HackerRank（部分批次开启摄像头监考，收到链接后一般需在 48 小时内启动） |
| **题型构成** | 2 道位运算/系统级编程题 + 若干 CS 基础选择题（OS、虚拟内存、位操作、代码阅读） |
| **考试时长** | 约 90 分钟 |
| **高频失分点** | `int` 最高位 `1` 右移扩展、`(1 << 32)` 溢出、十六进制前缀大小写与前导零格式 |

## 二、真题一：判断两地址是否位于同一 4KB 内存页（Address on Same Page）

### 题目要求与虚拟寻址原理

给定两个 32 位无符号内存地址 `addr1` 与 `addr2`（范围 `0 <= addr1, addr2 <= 2^32 - 1`），若它们位于同一个 **4KB（4096 字节）内存页**内则返回 `1`，否则返回 `0`。

在页式虚拟内存系统中，页大小 `Page Size = 4096 = 2^12` 字节：
- **Bits `[11 : 0]`（低 12 位）**：页内偏移量（Page Offset），决定字节在该 4KB 页内的具体位置；
- **Bits `[31 : 12]`（高 20 位）**：页号（Page Frame / Virtual Page Number）。

只要两个地址的高 20 位完全一致，无论低 12 位相差多少，它们都落在同一个 4KB 页内。注意不能用 `abs(addr1 - addr2) < 4096` 判断！例如 `0x00000fff`（第 0 页末尾）与 `0x00001000`（第 1 页开头）仅相差 1 字节，却横跨两个不同内存页。

### C++ 与 Python 标准满分实现

```cpp
#include <cstdint>

int same_page(uint32_t addr1, uint32_t addr2) {
    // Unsigned right shift guarantees zero-fill on the top bits.
    // Equivalent bit-trick: return ((addr1 ^ addr2) >> 12) == 0 ? 1 : 0;
    return (addr1 >> 12) == (addr2 >> 12) ? 1 : 0;
}
```

```python
def same_page(addr1: int, addr2: int) -> int:
    # Mask to 32-bit unsigned first to stay defensive against negative inputs
    a = addr1 & 0xFFFFFFFF
    b = addr2 & 0xFFFFFFFF
    return 1 if (a >> 12) == (b >> 12) else 0
```

> 关键防坑：如果用 Java（没有原生 `uint32`）编写且参数类型是 `int`，地址 `0x80000000` 是负数，必须使用无符号右移运算符 `>>> 12` 而不是 `>> 12`，虽然两边同时算术右移在相等比较时巧合相等，但在涉及页号提取的场景养成 `>>>` / `uint32_t` 习惯能彻底避免符号扩展 Bug。

## 三、真题二：生成闭区间位掩码（Generate Bit Mask）

### 题目要求与 `lo = 0, hi = 31` 致命陷阱

给定两个整数 `hi` 与 `lo`（满足 `0 <= lo <= hi <= 31`），构造一个 32 位位掩码，将第 `lo` 位到第 `hi` 位（含两端，`0`-indexed 从最低有效位计起）全部置为 `1`，其余位置为 `0`，并以带 `"0x"` 前缀的小写十六进制字符串返回（例如 `lo = 0, hi = 2` 时二进制为 `111`，返回 `"0x7"`）。

**为什么很多 C/C++ 选手只过了 85% 用例？**
最直观的公式是：先生成 `width = hi - lo + 1` 个连续的 `1`，即 `(1 << width) - 1`，再左移 `lo` 位。然而在 C/C++ 标准中，**对 32 位整数左移大于或等于 32 位属于未定义行为（Undefined Behavior）**。在 x86 指令集下，`SHL EAX, CL` 会把移位量对 32 取模：当 `lo = 0, hi = 31` 时，`width = 32`，`(1U << 32) - 1` 实际执行成 `(1U << 0) - 1 = 0`，直接把全 `1` 掩码算成 `0x0`！

### 64 位无溢出构造法（C++ & Python）

把中间位移提升到 `uint64_t`（`1ULL`），由于 `width <= 32 < 64`，`1ULL << 32` 完全合法且精确等于 `0x100000000ULL`，减 `1` 后得到 `0xffffffff`：

```cpp
#include <cstdint>
#include <sstream>
#include <string>

std::string set_mask(int hi, int lo) {
    int width = hi - lo + 1;
    uint64_t ones = (1ULL << width) - 1ULL;
    uint32_t mask = static_cast<uint32_t>(ones << lo);

    std::ostringstream oss;
    oss << "0x" << std::hex << std::nouppercase << mask;
    return oss.str();
}
```

```python
def set_mask(hi: int, lo: int) -> str:
    width = hi - lo + 1
    mask = (((1 << width) - 1) << lo) & 0xFFFFFFFF
    return hex(mask)
```

### 提交前必跑的 5 组边界自测表

| 测试输入 `(hi, lo)` | 掩码二进制含义 | 期望返回值 | 检验目的 |
| --- | --- | --- | --- |
| `(2, 0)` | 最低 3 位置 `1` | `"0x7"` | 验证题面基础样例与无多余前导零 |
| `(0, 0)` | 仅最低位 Bit 0 置 `1` | `"0x1"` | 验证 `hi == lo` 单比特退化情况 |
| `(31, 31)` | 仅最高位 Bit 31 置 `1` | `"0x80000000"` | 验证符号位不会输出成负号 `"-0x80000000"` |
| `(31, 0)` | 32 位全 `1` | `"0xffffffff"` | 专门捕获 `1U << 32` 溢出变 `0` 的 Bug |
| `(15, 8)` | 次低字节全 `1` | `"0xff00"` | 验证中间区间左移对齐准确性 |

## 四、NVIDIA CS 基础选择题高频复习清单

除了上述两道位运算编程题，同场 HackerRank 往往还配有 10–15 道计算机基础单选/多选题，建议考前花 30 分钟快速过一遍以下四个高频点：
1. **页表与 TLB 命中率计算**：给出 TLB 访问耗时（如 `2ns`）、内存访问耗时（如 `100ns`）与 TLB Hit Ratio（如 `98%`），计算有效内存访问时间 `EMAT = 0.98 × (2 + 100) + 0.02 × (2 + 100 + 100)`。
2. **大小端序（Endianness）字节布局**：`uint32_t x = 0x12345678` 在 Little-Endian 机器上最低地址字节存放的是 `0x78`。
3. **两数补码（Two's Complement）常用恒等式**：`x & (x - 1)` 清除最低位的 `1`；`x & (-x)` 提取最低位的 `1`。
4. **C/C++ 指针常量与常量指针**：`const int *p`（指向内容不可改）与 `int * const p`（指针本身指向不可改）的语法区分。
