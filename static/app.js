(function () {
  const toggle = document.querySelector("[data-nav-toggle]");
  const nav = document.querySelector("[data-nav-drawer]");
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    nav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  const isZh = (document.documentElement.getAttribute("lang") || "").toLowerCase().startsWith("zh");
  document.querySelectorAll("[data-copy-val]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const val = btn.getAttribute("data-copy-val");
      if (!val) return;
      const prev = btn.textContent;
      const doneText = isZh ? "已复制" : "Copied!";
      try {
        await navigator.clipboard.writeText(val);
        btn.textContent = doneText;
      } catch (_) {
        const el = document.createElement("textarea");
        el.value = val;
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
        btn.textContent = doneText;
      }
      setTimeout(() => {
        btn.textContent = prev;
      }, 1400);
    });
  });

  const panel = document.getElementById("track-console-body");
  if (panel) {
    const enTracks = {
      oa: {
        title: "OA Diagnostics · CodeSignal, HackerRank & Quant Screens",
        desc: "Structured 1-on-1 mock assessments and time-budget calibration across 70-minute multi-problem OAs, eliminating hidden overflow and TLE edge cases.",
        bars: [
          ["Algorithmic Modeling & Complexity Target", "95%"],
          ["Corner-Case & Overflow Checklist", "93%"],
          ["Idiomatic C++ / Python / Java Speed", "90%"],
          ["Q1-Q2-Q4-Q3 Execution Pacing", "91%"]
        ]
      },
      vo: {
        title: "Virtual Onsite Coaching · Coding, OOD & Concurrency",
        desc: "Live rubric calibration with senior FAANG & Quant engineers: practice thinking aloud clearly, clean SOLID extensibility, and bug-free manual dry-runs.",
        bars: [
          ["Problem Clarification & Invariant Proof", "96%"],
          ["Follow-Up Scaling & Trade-Off Defense", "94%"],
          ["Extensible OOD & Thread-Safe Design", "92%"],
          ["Manual Test Trace & Rubric Alignment", "91%"]
        ]
      },
      sd: {
        title: "System Design & MLE Architecture · L4–L6 Readiness",
        desc: "Deep-dive mock sessions covering capacity estimation, geo-sharding, streaming feature stores, LLM serving latency, and metric-driven STAR stories.",
        bars: [
          ["Back-of-Envelope QPS & Storage Sizing", "94%"],
          ["Distributed Consistency & Failover", "95%"],
          ["Real-Time ML / RAG Serving Pipelines", "91%"],
          ["Quantified Ownership & LP Drill-Downs", "90%"]
        ]
      }
    };

    const zhTracks = {
      oa: {
        title: "OA 笔试考纲精讲 · CodeSignal / HackerRank 冲刺",
        desc: "针对 70 分钟四题与量化笔试提供 1v1 计时模拟、最优复杂度建模训练与隐藏边界自查清单，系统性解决 WA 与 TLE。",
        bars: [
          ["高频题型建模与复杂度收敛", "95%"],
          ["边界溢出与极端用例自检", "93%"],
          ["C++ / Python / Java 规范编码", "90%"],
          ["多题分时策略与心态节奏", "91%"]
        ]
      },
      vo: {
        title: "VO 虚拟终面辅导 · 算法、OOD 与并发实战",
        desc: "北美大厂资深工程师 1v1 模拟面试：打磨英文思考表达（Think Aloud）、可扩展 OOD 接口设计与无编译手推 Dry-Run 习惯。",
        bars: [
          ["需求澄清与数学不变量表达", "96%"],
          ["Follow-up 追问与复杂度权衡", "94%"],
          ["可扩展 OOD 与并发线程安全", "92%"],
          ["手推测试验证与 Rubric 对齐", "91%"]
        ]
      },
      sd: {
        title: "系统设计与 MLE 架构陪跑 · 高定级冲刺",
        desc: "覆盖容量估算、空间分片、实时特征管道、大模型推理延迟优化及量化 STAR 行为面试故事打磨，冲击 Senior/Staff 定级。",
        bars: [
          ["QPS 与存储瓶颈定量估算", "94%"],
          ["分布式一致性与容错降级", "95%"],
          ["实时推荐特征与 RAG 链路", "91%"],
          ["行为面试量化成果与深挖应对", "90%"]
        ]
      }
    };

    const map = isZh ? zhTracks : enTracks;
    function render(key) {
      const item = map[key] || map.oa;
      panel.innerHTML =
        `<h2>${item.title}</h2>` +
        `<p>${item.desc}</p>` +
        item.bars
          .map(
            ([label, pct]) =>
              `<div class="metric-row"><div class="metric-row-top"><span>${label}</span><strong>${pct}</strong></div>` +
              `<div class="metric-bar"><div class="metric-fill" style="width:${pct}"></div></div></div>`
          )
          .join("");
    }

    document.querySelectorAll("[data-track-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-track-tab]").forEach((b) => {
          b.classList.remove("active");
          b.setAttribute("aria-selected", "false");
        });
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        render(btn.getAttribute("data-track-tab"));
      });
    });

    render("oa");
  }
})();
