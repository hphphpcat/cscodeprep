#!/usr/bin/env node
/**
 * CSCodePrep (https://cscodeprep.com) — Bilingual White-Hat Static Site Builder
 * Architecture:
 *   - Root (/) : Simplified Chinese default site (北美技术面试辅导 / OA辅导 / VO模拟面试 / 系统设计辅导 / 简历润色)
 *   - /en/     : Pure English site (North America SWE, MLE & Quant Interview Coaching & Rubric Lab)
 *   - /coaching, /mentors, /contact, /companies/*, /guides/* (and /en/* equivalents)
 *   - sitemap.xml, sitemap.rss, llms.txt, llms-full.txt
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const DOMAIN = "https://cscodeprep.com";
const BRAND = "CSCodePrep";
const EMAIL = "shy991207@gmail.com";

const EN_CONTENT_DIR = path.join(ROOT, "content", "en");
const ZH_CONTENT_DIR = path.join(ROOT, "content", "zh");
const COMPANIES_DATA = require("./companies-data");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escXml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function parseDoc(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) throw new Error("Frontmatter missing");
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
  }
  return { meta, body: m[2].trim() };
}

function renderInline(text) {
  const slots = [];
  const masked = String(text || "").replace(/`([^`]+)`/g, (_, code) => {
    const id = slots.length;
    slots.push(`<code>${escHtml(code)}</code>`);
    return `@@INLINE_${id}@@`;
  });
  let out = escHtml(masked);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
  return out.replace(/@@INLINE_(\d+)@@/g, (_, idx) => slots[Number(idx)]);
}

function renderMarkdown(md) {
  const lines = md.split(/\r?\n/);
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      const cls = lang ? ` class="language-${escHtml(lang)}"` : "";
      html.push(`<pre><code${cls}>${escHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }

    if (!line.trim() || line.trim() === "---") {
      i++;
      continue;
    }

    if (line.startsWith("### ")) {
      html.push(`<h3>${renderInline(line.slice(4).trim())}</h3>`);
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      html.push(`<h2>${renderInline(line.slice(3).trim())}</h2>`);
      i++;
      continue;
    }

    if (line.startsWith("> ")) {
      const q = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        q.push(lines[i].slice(2).trim());
        i++;
      }
      html.push(`<blockquote><p>${renderInline(q.join(" "))}</p></blockquote>`);
      continue;
    }

    if (line.startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(lines[i].trim());
        i++;
      }
      const cells = (r) => r.slice(1, -1).split("|").map((c) => c.trim());
      if (rows.length >= 2) {
        const heads = cells(rows[0]);
        const bodyRows = rows.slice(2).map(cells);
        html.push(
          `<div class="table-wrap"><table><thead><tr>${heads
            .map((h) => `<th>${renderInline(h)}</th>`)
            .join("")}</tr></thead><tbody>${bodyRows
            .map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`)
            .join("")}</tbody></table></div>`
        );
      }
      continue;
    }

    if (/^\s*-\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*-\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*-\s+/, "").trim());
        i++;
      }
      html.push(`<ul>${items.map((it) => `<li>${renderInline(it)}</li>`).join("")}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        let itemText = lines[i].replace(/^\d+\.\s+/, "").trim();
        i++;
        while (i < lines.length && /^\s{2,}-\s+/.test(lines[i])) {
          itemText += " — " + lines[i].replace(/^\s+-\s+/, "").trim();
          i++;
        }
        items.push(itemText);
      }
      html.push(`<ol>${items.map((it) => `<li>${renderInline(it)}</li>`).join("")}</ol>`);
      continue;
    }

    const p = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith("##") &&
      !lines[i].startsWith(">") &&
      !lines[i].startsWith("|") &&
      !lines[i].startsWith("```") &&
      !/^\s*-\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i]) &&
      lines[i].trim() !== "---"
    ) {
      p.push(lines[i].trim());
      i++;
    }
    html.push(`<p>${renderInline(p.join(" "))}</p>`);
  }
  return html.join("\n");
}

function loadGuides(dir) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md"));
  return files
    .map((f) => {
      const raw = fs.readFileSync(path.join(dir, f), "utf8");
      const { meta, body } = parseDoc(raw);
      return {
        slug: meta.slug || f.replace(/\.md$/, ""),
        meta,
        body,
        htmlBody: renderMarkdown(body),
      };
    })
    .sort((a, b) => String(b.meta.date || "").localeCompare(String(a.meta.date || "")));
}

function extractFaqs(meta) {
  const faqs = [];
  for (let i = 1; i <= 5; i++) {
    const q = meta[`faq${i}Q`];
    const a = meta[`faq${i}A`];
    if (q && a) faqs.push([q, a]);
  }
  return faqs;
}

function renderHead({ lang, title, desc, canonical, altZh, altEn, xDefault, ogType = "website", schemaObj }) {
  const isZh = lang === "zh-CN";
  const fontUrl = isZh
    ? "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&family=Noto+Sans+SC:wght@400;500;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
    : "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap";

  const hreflangLinks = [];
  if (altZh) hreflangLinks.push(`<link rel="alternate" hreflang="zh-CN" href="${DOMAIN}${altZh}" />`);
  if (altEn) hreflangLinks.push(`<link rel="alternate" hreflang="en" href="${DOMAIN}${altEn}" />`);
  if (xDefault) hreflangLinks.push(`<link rel="alternate" hreflang="x-default" href="${DOMAIN}${xDefault}" />`);

  return `<!DOCTYPE html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escHtml(title)}</title>
    <meta name="description" content="${escHtml(desc)}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="icon" type="image/svg+xml" href="/static/brand-icon.svg" />
    <link rel="canonical" href="${DOMAIN}${canonical}" />
    ${hreflangLinks.join("\n    ")}
    <link rel="alternate" type="application/rss+xml" title="CSCodePrep 北美技术面试辅导与 OA/VO 真题库 RSS" href="${DOMAIN}/sitemap.rss" />
    <meta property="og:locale" content="${isZh ? "zh_CN" : "en_US"}" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:title" content="${escHtml(title)}" />
    <meta property="og:description" content="${escHtml(desc)}" />
    <meta property="og:url" content="${DOMAIN}${canonical}" />
    <meta property="og:site_name" content="${BRAND}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escHtml(title)}" />
    <meta name="twitter:description" content="${escHtml(desc)}" />
    ${schemaObj ? `<script type="application/ld+json">${JSON.stringify(schemaObj)}</script>` : ""}
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="${fontUrl}" rel="stylesheet" />
    <link rel="stylesheet" href="/static/theme.css" />
  </head>`;
}

function renderHeader({ isZh, active, switchHref }) {
  const home = isZh ? "/" : "/en/";
  const sub = isZh ? "北美求职辅导 · OA辅导 · VO模拟面试" : "North America SWE & MLE Interview Lab";
  const items = isZh
    ? [
        ["home", "/", "首页"],
        ["coaching", "/coaching", "辅导方案"],
        ["companies", "/companies/", "大厂考纲"],
        ["guides", "/guides/", "OA/VO面经库"],
        ["mentors", "/mentors", "硅谷导师"],
      ]
    : [
        ["home", "/en/", "Home"],
        ["coaching", "/en/coaching", "Coaching"],
        ["companies", "/en/companies/", "Company Hubs"],
        ["guides", "/en/guides/", "Guides"],
        ["mentors", "/en/mentors", "Mentors"],
      ];
  const ctaHref = isZh ? "/contact" : "/en/contact";
  const ctaLabel = isZh ? "免费评估与预约" : "Book 1-on-1 Prep";
  const switchLabel = isZh ? "EN" : "中文";

  return `<a class="sr-skip" href="#content">${isZh ? "跳到主要内容" : "Skip to main content"}</a>
    <header class="site-header">
      <div class="header-inner">
        <a class="brand-link" href="${home}" aria-label="${BRAND} Home">
          <img src="/static/brand-icon.svg" alt="${BRAND} logo" width="34" height="34" />
          <span class="brand-text">
            <span class="brand-title">${BRAND}</span>
            <span class="brand-sub">${sub}</span>
          </span>
        </a>
        <button class="nav-toggle" type="button" data-nav-toggle aria-expanded="false" aria-label="Toggle menu">☰</button>
        <nav class="site-nav" data-nav-drawer aria-label="Primary navigation">
          <ul>
            ${items
              .map(
                ([key, href, label]) =>
                  `<li><a href="${href}"${active === key ? ' aria-current="page"' : ""}>${label}</a></li>`
              )
              .join("\n            ")}
            <li><a href="${ctaHref}" class="nav-cta"${active === "contact" ? ' aria-current="page"' : ""}>${ctaLabel}</a></li>
            <li><a href="${switchHref}" class="lang-btn" hreflang="${isZh ? "en" : "zh-CN"}">${switchLabel}</a></li>
          </ul>
        </nav>
      </div>
    </header>`;
}

function renderFooter({ isZh, switchHref }) {
  if (isZh) {
    return `<footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <a class="brand-link" href="/" style="margin-bottom: 0.75rem;">
              <img src="/static/brand-icon.svg" alt="" width="30" height="30" />
              <span class="brand-title" style="color: #fff;">${BRAND}</span>
            </a>
            <p style="margin: 0; max-width: 390px; font-size: 0.88rem;">
              硅谷与纽约在职 Senior/Staff 工程师团队，专注北美及海外 SDE面试、MLE面试、量化求职辅导：提供 OA辅导（CodeSignal / HackerRank）、VO模拟面试、算法辅导、系统设计辅导、BQ辅导与工业级简历润色。
            </p>
          </div>
          <div>
            <h4>核心导航</h4>
            <ul class="footer-links">
              <li><a href="/">网站首页</a></li>
              <li><a href="/coaching">1v1 辅导方案与简历润色</a></li>
              <li><a href="/companies/">北美大厂面试考纲中心</a></li>
              <li><a href="/guides/">OA / VO 真题与面经分享</a></li>
              <li><a href="/mentors">硅谷 Senior+ 导师团队</a></li>
            </ul>
          </div>
          <div>
            <h4>免费语音评估与预约</h4>
            <ul class="footer-links">
              <li>官方邮箱：<a href="mailto:${EMAIL}">${EMAIL}</a></li>
              <li>微信顾问：<a href="/contact#wechat">扫码预约 30 分钟免费评估</a></li>
              <li>覆盖地区：北美 PST / EST · 英国欧洲 · 新加坡澳洲</li>
              <li>语言版本：<a href="${switchHref}">English Version</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <span>© 2026 ${BRAND} (cscodeprep.com). All rights reserved.</span>
          <span>北美技术面试辅导 · OA辅导 · VO模拟面试 · 系统设计辅导</span>
        </div>
      </div>
    </footer>
    <script src="/static/app.js"></script>
  </body>
</html>`;
  }

  return `<footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <a class="brand-link" href="/en/" style="margin-bottom: 0.75rem;">
              <img src="/static/brand-icon.svg" alt="" width="30" height="30" />
              <span class="brand-title" style="color: #fff;">${BRAND}</span>
            </a>
            <p style="margin: 0; max-width: 380px; font-size: 0.88rem;">
              Silicon Valley &amp; NYC Senior+ engineers delivering 1-on-1 North America SWE, MLE, and Quant technical interview coaching, OA diagnostics, VO mock interviews, and engineering resume reviews.
            </p>
          </div>
          <div>
            <h4>Navigation</h4>
            <ul class="footer-links">
              <li><a href="/en/">Home</a></li>
              <li><a href="/en/coaching">1-on-1 Coaching &amp; Resume Prep</a></li>
              <li><a href="/en/companies/">Company Interview Hubs</a></li>
              <li><a href="/en/guides/">OA / VO Engineering Guides</a></li>
              <li><a href="/en/mentors">Silicon Valley Mentors</a></li>
            </ul>
          </div>
          <div>
            <h4>Free 30-Min Consultation</h4>
            <ul class="footer-links">
              <li>Email: <a href="mailto:${EMAIL}">${EMAIL}</a></li>
              <li>WeChat Advisor: <a href="/en/contact#wechat">Scan QR to Schedule</a></li>
              <li>Coverage: US PST / EST · UK/EU · APAC</li>
              <li>Language: <a href="${switchHref}">简体中文首页</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <span>© 2026 ${BRAND} (cscodeprep.com). All rights reserved.</span>
          <span>1-on-1 North America SWE, MLE &amp; Quant Technical Interview Coaching</span>
        </div>
      </div>
    </footer>
    <script src="/static/app.js"></script>
  </body>
</html>`;
}

function renderGuidePage(doc, isZh, allGuides) {
  const slug = doc.slug;
  const canonical = isZh ? `/guides/${slug}` : `/en/guides/${slug}`;
  const altZh = isZh ? canonical : (doc.meta.zhSlug ? `/guides/${doc.meta.zhSlug}` : `/guides/`);
  const altEn = isZh ? (doc.meta.enSlug ? `/en/guides/${doc.meta.enSlug}` : `/en/guides/`) : canonical;
  const xDefault = isZh ? canonical : (doc.meta.zhSlug ? `/guides/${doc.meta.zhSlug}` : canonical);
  const switchHref = isZh
    ? (doc.meta.enSlug ? `/en/guides/${doc.meta.enSlug}` : `/en/guides/`)
    : (doc.meta.zhSlug ? `/guides/${doc.meta.zhSlug}` : `/guides/`);

  const faqs = extractFaqs(doc.meta);
  const related = allGuides.filter((g) => g.slug !== slug).slice(0, 4);
  const tldrs = [doc.meta.tldr1, doc.meta.tldr2, doc.meta.tldr3].filter(Boolean);

  const schemaNodes = [
    {
      "@type": "TechArticle",
      headline: doc.meta.title,
      description: doc.meta.summary,
      datePublished: doc.meta.date,
      dateModified: doc.meta.date,
      inLanguage: isZh ? "zh-CN" : "en",
      mainEntityOfPage: `${DOMAIN}${canonical}`,
      author: { "@type": "Organization", name: BRAND, url: `${DOMAIN}/` },
      publisher: { "@type": "Organization", name: BRAND, url: `${DOMAIN}/` },
    },
  ];
  if (faqs.length) {
    schemaNodes.push({
      "@type": "FAQPage",
      mainEntity: faqs.map(([q, a]) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      })),
    });
  }

  const head = renderHead({
    lang: isZh ? "zh-CN" : "en",
    title: `${doc.meta.title} | ${BRAND}`,
    desc: doc.meta.summary,
    canonical,
    altZh,
    altEn,
    xDefault,
    ogType: "article",
    schemaObj: { "@context": "https://schema.org", "@graph": schemaNodes },
  });

  const figHtml = doc.meta.figure
    ? `<figure class="figure-box"><img src="${escHtml(doc.meta.figure)}" alt="${escHtml(doc.meta.figureAlt || doc.meta.title)}" /><figcaption>${escHtml(doc.meta.figureAlt || doc.meta.title)}</figcaption></figure>`
    : "";

  const tldrHtml = tldrs.length
    ? `<div class="tldr-box"><h2>${isZh ? "核心考点与通关速览" : "Key Engineering Takeaways"}</h2><ul>${tldrs.map((t) => `<li>${renderInline(t)}</li>`).join("")}</ul></div>`
    : "";

  const faqHtml = faqs.length
    ? `<section style="margin-top: 2.2rem;"><h2>${isZh ? "高频备考疑问" : "Frequently Asked Questions"}</h2><div class="faq-list">${faqs
        .map(([q, a]) => `<div class="faq-item"><h3>${escHtml(q)}</h3><p>${escHtml(a)}</p></div>`)
        .join("")}</div></section>`
    : "";

  const body = `${head}
  <body>
    ${renderHeader({ isZh, active: "guides", switchHref })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="${isZh ? "/" : "/en/"}">${isZh ? "首页" : "Home"}</a> / <a href="${isZh ? "/guides/" : "/en/guides/"}">${isZh ? "OA/VO面经与真题库" : "Engineering Guides"}</a> / <span>${escHtml(doc.meta.focus || doc.meta.topic)}</span></div>
          <h1>${escHtml(doc.meta.title)}</h1>
          <p>${escHtml(doc.meta.summary)}</p>
        </div>
      </section>

      <section class="article-shell">
        <div class="container article-grid">
          <article class="article-main prose">
            <div style="font-size:0.84rem;color:var(--ink-muted);margin-bottom:1.25rem;">
              <span>${escHtml(doc.meta.topic || "")}</span> · <span>${escHtml(doc.meta.date || "")}</span> · <span>${escHtml(doc.meta.readTime || "")}</span>
            </div>
            ${tldrHtml}
            ${figHtml}
            ${doc.htmlBody}
            ${faqHtml}
          </article>

          <aside>
            <div class="sidebar-card sticky">
              <span class="card-kicker">${isZh ? "硅谷 SENIOR+ 导师 1v1" : "1-ON-1 INTERVIEW COACHING"}</span>
              <h3 style="margin:0 0 0.5rem;">${isZh ? "预约该厂同方向 1v1 模拟面试" : "Practice This Loop 1-on-1"}</h3>
              <p style="font-size:0.88rem;color:var(--ink-body);margin:0 0 0.85rem;">
                ${isZh ? "支持 30 分钟免费语音备考规划评估，匹配在职 Senior/Staff 工程师一对一打磨 OA 计时策略、CoderPad 实操与系统设计 Rubric。" : "Book a free 30-min planning call or calibrate your live coding, OOD, and System Design trade-offs with a Senior+ FAANG or Quant mentor."}
              </p>
              <div class="qr-box">
                <img src="/static/wechat-qrcode.jpg" alt="${isZh ? "微信咨询二维码" : "WeChat consultation QR"}" width="84" height="84" loading="lazy" />
                <div style="font-size:0.82rem;color:var(--ink-body);">
                  <strong>${isZh ? "微信扫码免费评估" : "WeChat Advisor"}</strong><br/>
                  <a href="mailto:${EMAIL}" style="color:var(--teal-700);font-weight:600;">${EMAIL}</a>
                </div>
              </div>
              <div style="margin-top:1rem;">
                <a class="btn btn-primary" style="width:100%;" href="${isZh ? "/contact" : "/en/contact"}">${isZh ? "预约 1v1 辅导与 Mock" : "Book Mock Session"}</a>
              </div>
            </div>

            <div class="sidebar-card">
              <span class="card-kicker">${isZh ? "相关大厂面经拆解" : "RELATED GUIDES"}</span>
              <div style="display:grid;gap:0.75rem;margin-top:0.5rem;">
                ${related
                  .map(
                    (r) =>
                      `<a href="${isZh ? `/guides/${r.slug}` : `/en/guides/${r.slug}`}" style="font-size:0.88rem;font-weight:600;color:var(--ink);line-height:1.4;">→ ${escHtml(r.meta.title)}</a>`
                  )
                  .join("")}
              </div>
            </div>
          </aside>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh, switchHref })}`;

  const outPath = isZh
    ? path.join(ROOT, "guides", `${slug}.html`)
    : path.join(ROOT, "en", "guides", `${slug}.html`);
  ensureDir(path.dirname(outPath));
  fs.writeFileSync(outPath, body, "utf8");
}

function renderGuidesIndex(isZh, guides) {
  const canonical = isZh ? "/guides/" : "/en/guides/";
  const switchHref = isZh ? "/en/guides/" : "/guides/";
  const title = isZh
    ? `北美大厂 OA真题 / VO面经分享与系统设计题库（${guides.length} 篇深度精讲）| ${BRAND}`
    : `North America SWE & MLE OA/VO Engineering Guides (${guides.length} Playbooks) | ${BRAND}`;
  const desc = isZh
    ? "汇总 Amazon、Google、Meta、TikTok、OpenAI、Anthropic、Stripe、Snowflake、Citadel、Jane Street、HRT 等北美科技与量化大厂最新 CodeSignal / HackerRank OA 真题解析、CoderPad VO 面经分享与高并发系统设计攻略。"
    : "Field-tested 2026/2027 engineering playbooks for Amazon, TikTok, Uber, Palantir, Citadel, OpenAI, and Anthropic OAs and Virtual Onsite interviews.";

  const head = renderHead({
    lang: isZh ? "zh-CN" : "en",
    title,
    desc,
    canonical,
    altZh: "/guides/",
    altEn: "/en/guides/",
    xDefault: "/guides/",
    schemaObj: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: title,
      url: `${DOMAIN}${canonical}`,
      description: desc,
    },
  });

  const html = `${head}
  <body>
    ${renderHeader({ isZh, active: "guides", switchHref })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="${isZh ? "/" : "/en/"}">${isZh ? "首页" : "Home"}</a> / <span>${isZh ? "OA/VO面经库" : "Engineering Guides"}</span></div>
          <h1>${isZh ? "北美科技大厂与量化机构 OA 真题 / VO 面经深度拆解" : "North America OA & Virtual Onsite Engineering Playbooks"}</h1>
          <p>${escHtml(desc)}</p>
        </div>
      </section>

      <section class="section">
        <div class="container grid-3">
          ${guides
            .map(
              (g) => `<article class="card">
            <div>
              <span class="card-kicker">${escHtml(g.meta.focus || g.meta.topic)}</span>
              <h3><a href="${isZh ? `/guides/${g.slug}` : `/en/guides/${g.slug}`}">${escHtml(g.meta.title)}</a></h3>
              <p>${escHtml(g.meta.summary)}</p>
            </div>
            <div class="card-foot">
              <span>${escHtml(g.meta.date || "")} · ${escHtml(g.meta.readTime || "")}</span>
              <a class="link-accent" href="${isZh ? `/guides/${g.slug}` : `/en/guides/${g.slug}`}">${isZh ? "阅读全文 →" : "Read →"}</a>
            </div>
          </article>`
            )
            .join("\n          ")}
        </div>
      </section>
    </main>
    ${renderFooter({ isZh, switchHref })}`;

  const outPath = isZh ? path.join(ROOT, "guides", "index.html") : path.join(ROOT, "en", "guides", "index.html");
  ensureDir(path.dirname(outPath));
  fs.writeFileSync(outPath, html, "utf8");
}

function renderCompanyHubs(isZh, enGuides, zhGuides) {
  const idxCanonical = isZh ? "/companies/" : "/en/companies/";
  const idxSwitch = isZh ? "/en/companies/" : "/companies/";
  const idxTitle = isZh
    ? `北美大厂 SDE面试 / MLE面试 考纲中心（Amazon / Google / Meta / TikTok / Citadel 等）| ${BRAND}`
    : `Target Company Interview Hubs (Amazon, Google, TikTok, Uber, OpenAI, Citadel) | ${BRAND}`;
  const idxDesc = isZh
    ? "系统梳理 Amazon（亚麻）、Google、Meta、TikTok、Uber、Palantir、OpenAI/Anthropic、Stripe/Databricks/Snowflake 与 Citadel 量化机构 2026/2027 笔试（HackerRank / CodeSignal）及 VO 面试评分标准。"
    : "Structured 2026/2027 interview rubrics, round-by-round stages, and engineering playbooks across 8 top North America tech & quant employers.";

  const idxHtml = `${renderHead({
    lang: isZh ? "zh-CN" : "en",
    title: idxTitle,
    desc: idxDesc,
    canonical: idxCanonical,
    altZh: "/companies/",
    altEn: "/en/companies/",
    xDefault: "/companies/",
    schemaObj: { "@context": "https://schema.org", "@type": "CollectionPage", name: idxTitle, url: `${DOMAIN}${idxCanonical}` },
  })}
  <body>
    ${renderHeader({ isZh, active: "companies", switchHref: idxSwitch })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="${isZh ? "/" : "/en/"}">${isZh ? "首页" : "Home"}</a> / <span>${isZh ? "大厂考纲中心" : "Company Hubs"}</span></div>
          <h1>${isZh ? "北美科技大厂与顶流量化机构 2026/2027 面试考纲中心" : "2026/2027 Target Company Interview Rubric Hubs"}</h1>
          <p>${escHtml(idxDesc)}</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          ${COMPANIES_DATA.map((c) => {
            const d = isZh ? c.zh : c.en;
            const href = isZh ? `/companies/${c.slug}/` : `/en/companies/${c.slug}/`;
            return `<article class="card">
              <div>
                <span class="card-kicker">${escHtml(c.code)} · ${escHtml(d.levelTag)}</span>
                <h3><a href="${href}">${escHtml(d.cardTitle)}</a></h3>
                <p>${escHtml(d.cardDesc)}</p>
                <div class="pill-list">${d.pills.map((p) => `<span class="pill">${escHtml(p)}</span>`).join("")}</div>
              </div>
              <div class="card-foot">
                <span>${escHtml(d.guideCountLabel)}</span>
                <a class="link-accent" href="${href}">${isZh ? "查看考纲 →" : "View Hub →"}</a>
              </div>
            </article>`;
          }).join("\n          ")}
        </div>
      </section>
    </main>
    ${renderFooter({ isZh, switchHref: idxSwitch })}`;

  const idxOut = isZh ? path.join(ROOT, "companies", "index.html") : path.join(ROOT, "en", "companies", "index.html");
  ensureDir(path.dirname(idxOut));
  fs.writeFileSync(idxOut, idxHtml, "utf8");

  for (const c of COMPANIES_DATA) {
    const d = isZh ? c.zh : c.en;
    const canonical = isZh ? `/companies/${c.slug}/` : `/en/companies/${c.slug}/`;
    const switchHref = isZh ? `/en/companies/${c.slug}/` : `/companies/${c.slug}/`;
    const matchedGuides = (isZh ? c.zhGuideSlugs : c.enGuideSlugs)
      .map((s) => (isZh ? zhGuides : enGuides).find((g) => g.slug === s))
      .filter(Boolean);

    const faqSchema = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: d.faqs.map(([q, a]) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      })),
    };

    const pageHtml = `${renderHead({
      lang: isZh ? "zh-CN" : "en",
      title: `${d.metaTitle} | ${BRAND}`,
      desc: d.metaDesc,
      canonical,
      altZh: `/companies/${c.slug}/`,
      altEn: `/en/companies/${c.slug}/`,
      xDefault: `/companies/${c.slug}/`,
      schemaObj: faqSchema,
    })}
    <body>
      ${renderHeader({ isZh, active: "companies", switchHref })}
      <main id="content">
        <section class="page-banner">
          <div class="container">
            <div class="breadcrumb"><a href="${isZh ? "/" : "/en/"}">${isZh ? "首页" : "Home"}</a> / <a href="${isZh ? "/companies/" : "/en/companies/"}">${isZh ? "大厂考纲" : "Company Hubs"}</a> / <span>${escHtml(c.code)}</span></div>
            <h1>${escHtml(d.h1)}</h1>
            <p>${escHtml(d.lead)}</p>
          </div>
        </section>

        <section class="section">
          <div class="container">
            <div class="section-head">
              <div>
                <p class="section-label">${escHtml(c.code)} LOOP MATRIX</p>
                <h2>${escHtml(d.tableHeading)}</h2>
                <p class="section-sub">${escHtml(d.tableSub)}</p>
              </div>
              <a class="btn btn-primary" href="${isZh ? "/contact" : "/en/contact"}">${isZh ? "预约 1v1 模拟面试" : "Book Targeted Mock"}</a>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>${isZh ? "考核阶段" : "Stage"}</th>
                    <th>${isZh ? "时长与形式" : "Format & Timing"}</th>
                    <th>${isZh ? "核心评分重点" : "Core Rubric Focus"}</th>
                    <th>${isZh ? "常见失分点" : "Common Pitfall"}</th>
                  </tr>
                </thead>
                <tbody>
                  ${d.stages
                    .map(
                      (row) =>
                        `<tr><td><strong>${escHtml(row[0])}</strong></td><td>${escHtml(row[1])}</td><td>${renderInline(row[2])}</td><td>${renderInline(row[3])}</td></tr>`
                    )
                    .join("\n                  ")}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section class="section section-alt">
          <div class="container">
            <div class="section-head">
              <div>
                <p class="section-label">CALIBRATION RUBRICS</p>
                <h2>${isZh ? "关键高分评分标准（Strong Hire 要点）" : "High-Signal Grading Takeaways"}</h2>
              </div>
            </div>
            <div class="grid-3">
              ${d.rubricCards
                .map(
                  ([kicker, heading, text]) => `<article class="card">
                <div>
                  <span class="card-kicker">${escHtml(kicker)}</span>
                  <h3>${escHtml(heading)}</h3>
                  <p>${renderInline(text)}</p>
                </div>
              </article>`
                )
                .join("\n              ")}
            </div>
          </div>
        </section>

        <section class="section">
          <div class="container">
            <div class="section-head">
              <div>
                <p class="section-label">PLAYBOOKS &amp; GUIDES</p>
                <h2>${isZh ? "配套深度 OA 真题与 VO 面经文章" : "Related Engineering Guides"}</h2>
              </div>
            </div>
            <div class="grid-2">
              ${matchedGuides
                .map(
                  (g) => `<article class="card">
                <div>
                  <span class="card-kicker">${escHtml(g.meta.focus || g.meta.topic)}</span>
                  <h3><a href="${isZh ? `/guides/${g.slug}` : `/en/guides/${g.slug}`}">${escHtml(g.meta.title)}</a></h3>
                  <p>${escHtml(g.meta.summary)}</p>
                </div>
                <div class="card-foot">
                  <span>${escHtml(g.meta.date)}</span>
                  <a class="link-accent" href="${isZh ? `/guides/${g.slug}` : `/en/guides/${g.slug}`}">${isZh ? "阅读全文 →" : "Read Guide →"}</a>
                </div>
              </article>`
                )
                .join("\n              ")}
            </div>
          </div>
        </section>

        <section class="section section-alt">
          <div class="container">
            <div class="section-head">
              <div>
                <p class="section-label">FAQ</p>
                <h2>${isZh ? "高频备考疑问" : "Frequently Asked Questions"}</h2>
              </div>
            </div>
            <div class="faq-list">
              ${d.faqs.map(([q, a]) => `<div class="faq-item"><h3>${escHtml(q)}</h3><p>${escHtml(a)}</p></div>`).join("\n              ")}
            </div>
          </div>
        </section>
      </main>
      ${renderFooter({ isZh, switchHref })}`;

    const out = isZh
      ? path.join(ROOT, "companies", c.slug, "index.html")
      : path.join(ROOT, "en", "companies", c.slug, "index.html");
    ensureDir(path.dirname(out));
    fs.writeFileSync(out, pageHtml, "utf8");
  }
}

function renderCorePages(enGuides, zhGuides) {
  // 1. Default Root Chinese Home (/) — absorbing high-value keywords from csvoprep safely
  const homeZhSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${DOMAIN}/#org`,
        name: BRAND,
        url: `${DOMAIN}/`,
        logo: `${DOMAIN}/static/brand-icon.svg`,
        email: EMAIL,
        description: "硅谷与纽约在职大厂 Senior/Staff 工程师团队，专注北美求职辅导、SDE面试、MLE面试、OA辅导（CodeSignal/HackerRank）、VO模拟面试、系统设计辅导、BQ辅导与工业级简历润色。",
      },
      {
        "@type": "WebSite",
        "@id": `${DOMAIN}/#site`,
        url: `${DOMAIN}/`,
        name: `${BRAND} · 北美技术面试辅导与大厂面经实验室`,
        inLanguage: "zh-CN",
        publisher: { "@id": `${DOMAIN}/#org` },
      },
      {
        "@type": "Service",
        name: "北美技术面试辅导、OA辅导、VO模拟面试、系统设计辅导与简历润色",
        serviceType: ["北美求职辅导", "OA辅导", "VO模拟面试", "算法辅导", "系统设计辅导", "BQ辅导", "简历润色", "SDE培训", "MLE培训"],
        provider: { "@id": `${DOMAIN}/#org` },
        areaServed: ["US", "CA", "GB", "SG", "AU"],
        url: `${DOMAIN}/coaching`,
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "CSCodePrep 的北美面试辅导覆盖哪些 OA 平台与 VO 面试轮次？",
            acceptedAnswer: {
              "@type": "Answer",
              text: "全面覆盖 HackerRank、CodeSignal GCA、Codility、Karat 与 CoderPad 在线测评（OA辅导），以及技术电面（Phone Screen）和 4–5 轮 Virtual Onsite（算法辅导、OOD 面向对象设计、高并发系统设计辅导、MLE 机器学习系统及 Amazon LP / BQ 行为面试辅导），并提供针对海外技术岗的工业级简历润色（CV修改）。",
            },
          },
          {
            "@type": "Question",
            name: "导师团队是什么背景？是否支持 Senior / Staff 高阶岗位的模拟面试？",
            acceptedAnswer: {
              "@type": "Answer",
              text: "导师全部来自硅谷湾区、西雅图与纽约一线科技大厂及顶流量化机构（Google、Meta、Amazon、Uber、Stripe、OpenAI、Citadel 等）在职 Senior / Staff 工程师及 ACM 竞赛背景导师，支持 NG/Intern 校招至 L5/L6 Senior/Staff 高定级架构与 BQ 深挖冲刺。",
            },
          },
          {
            "@type": "Question",
            name: "正式报名辅导前可以先沟通评估吗？",
            acceptedAnswer: {
              "@type": "Answer",
              text: `支持预约 30 分钟免费语音备考评估。直接微信扫码或发邮件至 ${EMAIL} 注明目标公司、岗位方向（SDE / MLE / Quant）与面试时间，顾问会为你梳理针对性刷题与冲刺路线。`,
            },
          },
        ],
      },
    ],
  };

  const zhKeywordTags = [
    ["SDE面试辅导", "/coaching"],
    ["MLE面试培训", "/coaching"],
    ["OA辅导 (CodeSignal / HackerRank)", "/companies/tiktok-codesignal-oa/"],
    ["CoderPad 模拟面试", "/companies/citadel-quant-swe/"],
    ["系统设计辅导 (L4–L6)", "/guides/distributed-rate-limiter-production-design"],
    ["算法辅导 & OOD 设计", "/guides/ood-interview-extensible-design-framework"],
    ["BQ辅导 & Amazon LP", "/companies/amazon-oa-vo/"],
    ["工业级简历润色 (CV修改)", "/coaching#resume"],
    ["Amazon / 亚麻面试", "/companies/amazon-oa-vo/"],
    ["Google / Meta 面试", "/companies/google-swe-loop/"],
    ["TikTok OA 真题", "/guides/tiktok-oa-codesignal-four-questions-guide"],
    ["Uber 系统设计", "/companies/uber-interview-process/"],
    ["Stripe / Databricks / Airbnb VO", "/companies/stripe-databricks-vo/"],
    ["Snowflake 面试", "/guides/snowflake-vo-kvstore-tree-quota-guide"],
    ["OpenAI / Anthropic VO", "/companies/anthropic-openai-vo/"],
    ["Citadel / Jane Street / HRT 量化 OA", "/companies/citadel-quant-swe/"],
    ["Bloomberg OOD 架构", "/guides/bloomberg-market-data-ood-architecture"],
    ["Pinterest MLE 笔试", "/guides/pinterest-oa-local-maxima-gradient-descent-kmeans-guide"],
  ];

  const homeZhHtml = `${renderHead({
    lang: "zh-CN",
    title: "北美技术面试辅导 | OA辅导 | VO模拟面试 | 系统设计 & 简历润色 - CSCodePrep",
    desc: "来自硅谷与纽约大厂在职 Senior+ 工程师团队，专注北美求职辅导、SDE面试、MLE面试与量化开发：提供 CodeSignal/HackerRank OA辅导、CoderPad VO模拟面试、算法与系统设计辅导、BQ辅导及工业级简历润色，支持30分钟免费语音咨询。",
    canonical: "/",
    altZh: "/",
    altEn: "/en/",
    xDefault: "/",
    schemaObj: homeZhSchema,
  })}
  <body>
    ${renderHeader({ isZh: true, active: "home", switchHref: "/en/" })}
    <main id="content">
      <section class="hero-band">
        <div class="container hero-grid">
          <div>
            <span class="eyebrow">硅谷 &amp; 纽约在职 Senior+ 导师 · 支持 30 分钟免费语音咨询</span>
            <h1>北美科技大厂 <span>技术面试辅导</span>、OA辅导 与 1v1 VO模拟面试</h1>
            <p class="hero-lead">
              汇聚 FAANG、前沿 AI 实验室、独角兽与顶流量化机构一线工程师及 ACM 算法竞赛导师：从工业级<strong>简历润色（CV修改）</strong>、<strong>CodeSignal / HackerRank OA辅导</strong>，到 <strong>CoderPad 编码、OOD、高并发系统设计辅导与 BQ 行为面</strong> 全链路定制冲刺，稳拿高薪与 Senior+ 高定级 Offer。
            </p>
            <div class="btn-row">
              <a class="btn btn-primary" href="/contact">预约 30 分钟免费评估</a>
              <a class="btn btn-outline" href="/companies/">查看 8 大厂面试考纲</a>
              <a class="btn btn-outline" href="/guides/">浏览 ${zhGuides.length} 篇真题面经</a>
            </div>
            <div class="kpi-strip">
              <div class="kpi-item">
                <strong>Senior / Staff 导师</strong>
                <span>100% 北美一线大厂与量化在职实战背景</span>
              </div>
              <div class="kpi-item">
                <strong>${zhGuides.length} 篇硬核面经</strong>
                <span>覆盖 2026/2027 最新 OA 真题与 VO 架构</span>
              </div>
              <div class="kpi-item">
                <strong>全链路求职陪跑</strong>
                <span>简历精修 → OA 冲刺 → Mock 面试 → 谈薪定级</span>
              </div>
            </div>
          </div>

          <aside class="track-card" aria-label="面试备考训练模块">
            <div class="track-head">
              <span>CSCODEPREP // 硅谷面试官评分校准</span>
              <span>2026/2027</span>
            </div>
            <div class="track-tabs" role="tablist">
              <button class="track-tab active" type="button" role="tab" aria-selected="true" data-track-tab="oa">OA 笔试辅导</button>
              <button class="track-tab" type="button" role="tab" aria-selected="false" data-track-tab="vo">VO 模拟面试</button>
              <button class="track-tab" type="button" role="tab" aria-selected="false" data-track-tab="sd">系统设计 &amp; BQ</button>
            </div>
            <div class="track-body" id="track-console-body" role="tabpanel"></div>
          </aside>
        </div>
      </section>

      <div class="company-ribbon" aria-label="热门目标大厂与测评平台">
        <div class="container ribbon-flex">
          <span class="ribbon-title">覆盖北美名企 &amp; 平台</span>
          <div class="ribbon-links">
            <a href="/companies/amazon-oa-vo/">Amazon (亚麻)</a>
            <a href="/companies/google-swe-loop/">Google &amp; Meta</a>
            <a href="/companies/tiktok-codesignal-oa/">TikTok</a>
            <a href="/companies/uber-interview-process/">Uber</a>
            <a href="/companies/anthropic-openai-vo/">OpenAI &amp; Anthropic</a>
            <a href="/companies/stripe-databricks-vo/">Stripe · Databricks · Airbnb</a>
            <a href="/companies/citadel-quant-swe/">Citadel · HRT · Jane Street</a>
            <a href="/companies/palantir-interview-process/">Palantir</a>
            <a href="/guides/snowflake-vo-kvstore-tree-quota-guide">Snowflake</a>
            <a href="/guides/bloomberg-market-data-ood-architecture">Bloomberg</a>
            <a href="/guides/pinterest-oa-local-maxima-gradient-descent-kmeans-guide">Pinterest</a>
          </div>
        </div>
      </div>

      <section class="section">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-label">END-TO-END COACHING</p>
              <h2>五大核心北美求职与技术面试辅导体系</h2>
              <p class="section-sub">拒绝流水线套模板，围绕目标公司当年最新题风与 Hiring Committee 评分 Rubric 一对一量身定制。</p>
            </div>
            <a class="btn btn-outline" href="/coaching">查看完整方案细节 →</a>
          </div>
          <div class="grid-3">
            <article class="card">
              <div>
                <span class="card-kicker">01 · OA COACHING</span>
                <h3>OA 辅导（CodeSignal / HackerRank 满分冲刺）</h3>
                <p>由 ACM 竞赛与大厂导师带你拆解 70 分钟四题抢分策略、最优时间复杂度收敛与隐藏 Edge Case 排查清单，彻底告别 TLE 与精度溢出。</p>
              </div>
              <div class="card-foot"><span>C++ / Python / Java / Go</span><a class="link-accent" href="/coaching#oa">了解 OA 辅导 →</a></div>
            </article>
            <article class="card">
              <div>
                <span class="card-kicker">02 · VO MOCK &amp; CODING</span>
                <h3>VO 模拟面试（电面 &amp; Onsite 全真演练）</h3>
                <p>在职面试官 1v1 还原 Meta 禁运行双题、Google 低提示推导、Amazon 可扩展 OOD 与 Stripe 多阶段对账编程，逐项打磨代码可读性与英文沟通策略。</p>
              </div>
              <div class="card-foot"><span>含 4 维书面评分报告</span><a class="link-accent" href="/coaching#vo">预约 Mock 面试 →</a></div>
            </article>
            <article class="card">
              <div>
                <span class="card-kicker">03 · SYSTEM DESIGN &amp; SENIOR+</span>
                <h3>系统设计辅导与 Senior / Staff 高定级突破</h3>
                <p>专攻 L4–L6 / Staff 定级生死轮：深入 QPS 容量估算、分布式一致性、实时推荐特征管道（MLE面试）、LLM 推理网关与故障降级方案。</p>
              </div>
              <div class="card-foot"><span>SDE / Backend / MLE / Infra</span><a class="link-accent" href="/coaching#sd">冲刺高阶定级 →</a></div>
            </article>
            <article class="card">
              <div>
                <span class="card-kicker">04 · RESUME &amp; CV POLISH</span>
                <h3>工业级简历润色（CV 修改 · 拒绝 Toy Project）</h3>
                <p>从 Hiring Manager 与大厂技术视角重构项目经历：深挖高并发/低延迟/分布式指标，精准对齐北美招聘 JD，大幅提升简历过筛与内推响应率。</p>
              </div>
              <div class="card-foot"><span>100% 原创工业级深挖</span><a class="link-accent" href="/coaching#resume">预约简历精修 →</a></div>
            </article>
            <article class="card">
              <div>
                <span class="card-kicker">05 · BQ &amp; OFFER NEGOTIATION</span>
                <h3>BQ 行为面试辅导 &amp; 薪资 Offer 谈判策略</h3>
                <p>梳理 6 个互不重叠的量化 STAR 故事扛住 Amazon Bar Raiser 三层追问；拿齐多个 Offer 后指导 Comp 包谈判技巧，实现薪资与职级跃升。</p>
              </div>
              <div class="card-foot"><span>Amazon LP / HM / Comp 谈薪</span><a class="link-accent" href="/coaching#bq">定制求职陪跑 →</a></div>
            </article>
            <article class="card">
              <div>
                <span class="card-kicker">06 · FREE 30-MIN CONSULTATION</span>
                <h3>30 分钟免费语音咨询与个性化刷题路线</h3>
                <p>不确定当前水平离目标大厂还差哪一步？直接与资深顾问语音评估知识短板，制定最高效的北美求职时间线与针对性刷题计划。</p>
              </div>
              <div class="card-foot"><span>透明导师背景 · 严格隐私保护</span><a class="link-accent" href="/contact">立即扫码预约 →</a></div>
            </article>
          </div>
        </div>
      </section>

      <section class="section section-alt">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-label">COMPANY RUBRIC HUBS</p>
              <h2>北美八大核心科技与量化大厂面试考纲中心</h2>
              <p class="section-sub">从笔试平台划线、各轮次时间分配到一票否决挂点，一页吃透目标公司招聘关卡。</p>
            </div>
            <a class="btn btn-outline" href="/companies/">查看全部 8 个大厂考纲 →</a>
          </div>
          <div class="grid-2">
            ${COMPANIES_DATA.map((c) => {
              const d = c.zh;
              return `<article class="card">
              <div>
                <span class="card-kicker">${escHtml(c.code)} · ${escHtml(d.levelTag)}</span>
                <h3><a href="/companies/${c.slug}/">${escHtml(d.cardTitle)}</a></h3>
                <p>${escHtml(d.cardDesc)}</p>
                <div class="pill-list">${d.pills.map((p) => `<span class="pill">${escHtml(p)}</span>`).join("")}</div>
              </div>
              <div class="card-foot">
                <span>${escHtml(d.guideCountLabel)}</span>
                <a class="link-accent" href="/companies/${c.slug}/">进入考纲专题 →</a>
              </div>
            </article>`;
            }).join("\n            ")}
          </div>
        </div>
      </section>

      <section class="section">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-label">LATEST OA &amp; VO BREAKDOWNS</p>
              <h2>最新北美大厂 OA 真题解析、VO 面经分享与系统设计</h2>
            </div>
            <a class="btn btn-outline" href="/guides/">浏览全部 ${zhGuides.length} 篇深度面经 →</a>
          </div>
          <div class="grid-3">
            ${zhGuides
              .slice(0, 9)
              .map(
                (g) => `<article class="card">
              <div>
                <span class="card-kicker">${escHtml(g.meta.focus || g.meta.topic)}</span>
                <h3><a href="/guides/${g.slug}">${escHtml(g.meta.title)}</a></h3>
                <p>${escHtml(g.meta.summary)}</p>
              </div>
              <div class="card-foot">
                <span>${escHtml(g.meta.date)}</span>
                <a class="link-accent" href="/guides/${g.slug}">阅读真题拆解 →</a>
              </div>
            </article>`
              )
              .join("\n            ")}
          </div>
        </div>
      </section>

      <section class="section section-alt" aria-labelledby="coverage-keywords">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-label">NORTH AMERICA CAREER COVERAGE</p>
              <h2 id="coverage-keywords">专注海外与北美科技求职全方向索引</h2>
              <p class="section-sub">覆盖美国（硅谷/西雅图/纽约/奥斯汀）、加拿大、英国欧洲、新加坡与澳洲主流科技岗位技术辅导需求。</p>
            </div>
          </div>
          <div class="pill-list" style="gap: 0.55rem; margin-bottom: 1.8rem;">
            ${zhKeywordTags
              .map(
                ([label, href]) =>
                  `<a class="pill" style="padding:0.42rem 0.85rem;font-size:0.85rem;background:#fff;" href="${href}">${escHtml(label)}</a>`
              )
              .join("\n            ")}
          </div>
          <div class="faq-list">
            ${homeZhSchema["@graph"][3].mainEntity
              .map(
                (item) =>
                  `<div class="faq-item"><h3>${escHtml(item.name)}</h3><p>${escHtml(item.acceptedAnswer.text)}</p></div>`
              )
              .join("\n            ")}
          </div>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: true, switchHref: "/en/" })}`;

  fs.writeFileSync(path.join(ROOT, "index.html"), homeZhHtml, "utf8");

  // 2. English Home (/en/)
  const homeEnSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${DOMAIN}/#org`,
        name: BRAND,
        url: `${DOMAIN}/en/`,
        logo: `${DOMAIN}/static/brand-icon.svg`,
        email: EMAIL,
        description: "Silicon Valley & NYC Senior+ engineers delivering 1-on-1 North America SWE, MLE, and Quant technical interview coaching, OA diagnostics, VO mock loops, and engineering resume reviews.",
      },
      {
        "@type": "WebSite",
        url: `${DOMAIN}/en/`,
        name: BRAND,
        inLanguage: "en",
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "Which OA platforms and Virtual Onsite rounds does CSCodePrep coach?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "We provide 1-on-1 coaching and timed diagnostics for CodeSignal GCA, HackerRank, Codility, Karat, and CoderPad OAs, full Virtual Onsite loops (Algorithms, OOD, Concurrency, Distributed System Design, MLE Systems, Behavioral/LP), and industrial-grade SWE/MLE resume reviews.",
            },
          },
          {
            "@type": "Question",
            name: "Do you offer a free initial consultation and Senior/Staff level prep?",
            acceptedAnswer: {
              "@type": "Answer",
              text: `Yes. Every candidate can book a complimentary 30-minute voice consultation via WeChat or ${EMAIL}, and our active Senior/Staff mentors support L3/New Grad through L5/L6 Staff architecture & offer negotiation.`,
            },
          },
        ],
      },
    ],
  };

  const homeEnHtml = `${renderHead({
    lang: "en",
    title: "CSCodePrep — Silicon Valley SWE & MLE Interview Coaching, OA Prep, VO Mocks & Resume Review",
    desc: "1-on-1 North America SWE, MLE & Quant interview coaching by active Senior+ FAANG & Quant engineers: CodeSignal & HackerRank OA prep, CoderPad VO mock interviews, System Design, and resume optimization.",
    canonical: "/en/",
    altZh: "/",
    altEn: "/en/",
    xDefault: "/",
    schemaObj: homeEnSchema,
  })}
  <body>
    ${renderHeader({ isZh: false, active: "home", switchHref: "/" })}
    <main id="content">
      <section class="hero-band">
        <div class="container hero-grid">
          <div>
            <span class="eyebrow">Silicon Valley &amp; NYC Senior+ Mentors · Free 30-Min Consultation</span>
            <h1>1-on-1 <span>OA, Virtual Onsite &amp; System Design</span> Interview Coaching</h1>
            <p class="hero-lead">
              Train directly with active FAANG, Frontier AI Lab, and Quant Senior/Staff engineers. From industrial-grade engineering resume reviews and CodeSignal/HackerRank OA diagnostics to realistic CoderPad mocks, OOD, and L5/L6 System Design.
            </p>
            <div class="btn-row">
              <a class="btn btn-primary" href="/en/contact">Book Free 30-Min Consultation</a>
              <a class="btn btn-outline" href="/en/companies/">Explore 8 Company Hubs</a>
            </div>
            <div class="kpi-strip">
              <div class="kpi-item">
                <strong>Senior+ Mentors</strong>
                <span>Active FAANG, AI Lab &amp; Quant interviewers</span>
              </div>
              <div class="kpi-item">
                <strong>Rubric-Calibrated</strong>
                <span>4-axis written diagnostics after every mock</span>
              </div>
              <div class="kpi-item">
                <strong>End-to-End Prep</strong>
                <span>Resume → OA → VO Loop → Offer Negotiation</span>
              </div>
            </div>
          </div>

          <aside class="track-card" aria-label="Interactive Interview Prep Tracks">
            <div class="track-head">
              <span>CSCODEPREP // RUBRIC CALIBRATION</span>
              <span>2026/2027</span>
            </div>
            <div class="track-tabs" role="tablist">
              <button class="track-tab active" type="button" role="tab" aria-selected="true" data-track-tab="oa">OA Pacing</button>
              <button class="track-tab" type="button" role="tab" aria-selected="false" data-track-tab="vo">VO Mock</button>
              <button class="track-tab" type="button" role="tab" aria-selected="false" data-track-tab="sd">System Design</button>
            </div>
            <div class="track-body" id="track-console-body" role="tabpanel"></div>
          </aside>
        </div>
      </section>

      <div class="company-ribbon">
        <div class="container ribbon-flex">
          <span class="ribbon-title">TARGET LOOP HUBS</span>
          <div class="ribbon-links">
            ${COMPANIES_DATA.map((c) => `<a href="/en/companies/${c.slug}/">${escHtml(c.code)}</a>`).join("")}
          </div>
        </div>
      </div>

      <section class="section">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-label">COMPANY RUBRIC HUBS</p>
              <h2>Round-by-Round Playbooks for Top Tech &amp; Quant Loops</h2>
            </div>
            <a class="btn btn-outline" href="/en/companies/">All 8 Company Hubs →</a>
          </div>
          <div class="grid-2">
            ${COMPANIES_DATA.slice(0, 4)
              .map((c) => {
                const d = c.en;
                return `<article class="card">
              <div>
                <span class="card-kicker">${escHtml(c.code)} · ${escHtml(d.levelTag)}</span>
                <h3><a href="/en/companies/${c.slug}/">${escHtml(d.cardTitle)}</a></h3>
                <p>${escHtml(d.cardDesc)}</p>
                <div class="pill-list">${d.pills.map((p) => `<span class="pill">${escHtml(p)}</span>`).join("")}</div>
              </div>
              <div class="card-foot">
                <span>${escHtml(d.guideCountLabel)}</span>
                <a class="link-accent" href="/en/companies/${c.slug}/">Explore Hub →</a>
              </div>
            </article>`;
              })
              .join("\n            ")}
          </div>
        </div>
      </section>

      <section class="section section-alt">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-label">ENGINEERING GUIDES</p>
              <h2>Deep-Dive OA, Coding &amp; Distributed Systems Breakdowns</h2>
            </div>
            <a class="btn btn-outline" href="/en/guides/">All ${enGuides.length} English Guides →</a>
          </div>
          <div class="grid-3">
            ${enGuides
              .map(
                (g) => `<article class="card">
              <div>
                <span class="card-kicker">${escHtml(g.meta.focus || g.meta.topic)}</span>
                <h3><a href="/en/guides/${g.slug}">${escHtml(g.meta.title)}</a></h3>
                <p>${escHtml(g.meta.summary)}</p>
              </div>
              <div class="card-foot">
                <span>${escHtml(g.meta.date)}</span>
                <a class="link-accent" href="/en/guides/${g.slug}">Read →</a>
              </div>
            </article>`
              )
              .join("\n            ")}
          </div>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: false, switchHref: "/" })}`;

  ensureDir(path.join(ROOT, "en"));
  fs.writeFileSync(path.join(ROOT, "en", "index.html"), homeEnHtml, "utf8");

  // 3. Coaching Pages (/coaching & /en/coaching)
  const coachingZh = `${renderHead({
    lang: "zh-CN",
    title: `1v1 北美技术面试辅导方案：OA辅导、VO模拟面试、系统设计 & 简历润色 | ${BRAND}`,
    desc: "覆盖北美 SDE面试、MLE面试与量化开发的 1v1 定制辅导方案：CodeSignal/HackerRank OA辅导、CoderPad 模拟面试、L4–L6 系统设计辅导、BQ辅导与工业级简历润色（CV修改）。",
    canonical: "/coaching",
    altZh: "/coaching",
    altEn: "/en/coaching",
    xDefault: "/coaching",
  })}
  <body>
    ${renderHeader({ isZh: true, active: "coaching", switchHref: "/en/coaching" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/">首页</a> / <span>辅导方案与服务</span></div>
          <h1>北美 1v1 技术面试辅导、VO 模拟面试与全链路求职陪跑</h1>
          <p>支持单次专项突破（OA辅导 / Mock面试 / 简历润色）或全周期定制冲刺，由硅谷与纽约 Senior+ 在职导师一对一交付。</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          <article class="card" id="oa">
            <div>
              <span class="card-kicker">PROGRAM 01 · OA COACHING</span>
              <h3>OA 笔试辅导（CodeSignal / HackerRank / Karat 专项）</h3>
              <p>针对大厂与量化机构当季高频题型提供限时实战训练、竞赛级最优解建模与隐藏边界 Test Case 排查方法，养成高可读性与零失误提交习惯。</p>
            </div>
            <div class="card-foot"><span>覆盖 C++ / Java / Python / Go</span><a class="link-accent" href="/contact">预约免费评估 →</a></div>
          </article>
          <article class="card" id="vo">
            <div>
              <span class="card-kicker">PROGRAM 02 · VO MOCK INTERVIEW</span>
              <h3>VO 模拟面试与算法 / OOD 一对一辅导</h3>
              <p>严格对标 Google、Meta、Amazon、Stripe、Citadel 等真实 CoderPad / 白板流程：打磨面试官思维识别、Think-Aloud 英文表达、Follow-up 追问应对与手推 Dry Run。</p>
            </div>
            <div class="card-foot"><span>每次均附 4 维度书面复盘与录音建议</span><a class="link-accent" href="/contact">预约 Mock 演练 →</a></div>
          </article>
          <article class="card" id="sd">
            <div>
              <span class="card-kicker">PROGRAM 03 · SYSTEM DESIGN &amp; MLE</span>
              <h3>高并发系统设计辅导与 Senior / Staff 定级冲刺</h3>
              <p>面向 L4–L6 / Staff SDE 与 MLE 岗位：覆盖 QPS 存储定量估算、H3 空间分片、订单簿低延迟架构、Flink 实时特征管道与多租户大模型推理系统设计。</p>
            </div>
            <div class="card-foot"><span>专攻高阶岗位定级核心轮</span><a class="link-accent" href="/contact">咨询架构导师 →</a></div>
          </article>
          <article class="card" id="resume">
            <div>
              <span class="card-kicker">PROGRAM 04 · INDUSTRIAL RESUME &amp; BQ</span>
              <h3>工业级简历润色（CV修改）、BQ 辅导与 Offer 谈薪</h3>
              <p>摒弃千篇一律的 Toy Project，由大厂 Hiring Manager 视角深挖真实工业技术栈与量化业务指标；同步打磨 Amazon 16 条 LP 故事矩阵与多 Offer 薪资谈判策略。</p>
            </div>
            <div class="card-foot"><span>100% 原创定制 · 全周期陪跑</span><a class="link-accent" href="/contact">提交简历评估 →</a></div>
          </article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: true, switchHref: "/en/coaching" })}`;
  fs.writeFileSync(path.join(ROOT, "coaching.html"), coachingZh, "utf8");

  const coachingEn = `${renderHead({
    lang: "en",
    title: `1-on-1 SWE & MLE Interview Coaching, VO Mocks & Resume Review | ${BRAND}`,
    desc: "Structured 1-on-1 interview prep programs by Silicon Valley Senior+ engineers: OA diagnostics, CoderPad VO mocks, L4–L6 System Design, engineering resume optimization, and offer negotiation.",
    canonical: "/en/coaching",
    altZh: "/coaching",
    altEn: "/en/coaching",
    xDefault: "/coaching",
  })}
  <body>
    ${renderHeader({ isZh: false, active: "coaching", switchHref: "/coaching" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/en/">Home</a> / <span>Coaching</span></div>
          <h1>1-on-1 Engineering Interview Coaching &amp; Resume Programs</h1>
          <p>Flexible single-session mocks or end-to-end personalized prep led by active Senior/Staff engineers in Silicon Valley, Seattle, and NYC.</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 01 · OA DIAGNOSTICS</span>
              <h3>Timed OA Pacing &amp; Edge-Case Calibration</h3>
              <p>70-minute CodeSignal GCA, HackerRank, and Codility mock drills with ACM &amp; FAANG mentors to eliminate hidden overflow and TLE bottlenecks.</p>
            </div>
            <div class="card-foot"><span>Python / C++ / Java / Go</span><a class="link-accent" href="/en/contact">Book Free Consult →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 02 · LIVE CODING &amp; OOD</span>
              <h3>Phone Screen &amp; Virtual Onsite Mock Loops</h3>
              <p>Realistic 45–60m mocks matching Meta (no-run CoderPad), Google (low-hint derivation), Amazon (extensible OOD), or Stripe (multi-stage reconciliation) rubrics.</p>
            </div>
            <div class="card-foot"><span>Includes 4-Axis Written Rubric Report</span><a class="link-accent" href="/en/contact">Book Mock →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 03 · SYSTEM DESIGN &amp; SENIOR+</span>
              <h3>L4–L6 Distributed Architecture &amp; ML Systems</h3>
              <p>Deep-dive sessions covering capacity sizing, geo-sharding, real-time Flink feature pipelines, LLM inference gateways, and Staff-level trade-off defense.</p>
            </div>
            <div class="card-foot"><span>SWE / Backend / MLE / Infra</span><a class="link-accent" href="/en/contact">Book Session →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 04 · RESUME, LP &amp; NEGOTIATION</span>
              <h3>Industrial-Grade Resume Review, Behavioral &amp; Comp Strategy</h3>
              <p>Replace toy projects with production-grade engineering impact, build a 6-story Amazon Bar Raiser LP matrix, and maximize competing Senior+ compensation packages.</p>
            </div>
            <div class="card-foot"><span>HM Perspective · End-to-End</span><a class="link-accent" href="/en/contact">Start Review →</a></div>
          </article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: false, switchHref: "/coaching" })}`;
  fs.writeFileSync(path.join(ROOT, "en", "coaching.html"), coachingEn, "utf8");

  // 4. Mentors Pages (/mentors & /en/mentors)
  const mentorsZh = `${renderHead({
    lang: "zh-CN",
    title: `硅谷与纽约大厂 Senior+ 导师团队背景（ACM 竞赛 / PhD / 面试官）| ${BRAND}`,
    desc: "了解 CSCodePrep 北美在职技术导师团队：汇聚 Google、Meta、Amazon、OpenAI、Citadel 等 Senior/Staff 工程师、ACM 算法竞赛选手与计算机博士导师。",
    canonical: "/mentors",
    altZh: "/mentors",
    altEn: "/en/mentors",
    xDefault: "/mentors",
  })}
  <body>
    ${renderHeader({ isZh: true, active: "mentors", switchHref: "/en/mentors" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/">首页</a> / <span>硅谷导师团队</span></div>
          <h1>硅谷与纽约一线大厂 Senior+ 在职导师团队</h1>
          <p>坚持学术与工业界背景双严选：汇聚 FAANG 资深面试官、顶流量化低延迟架构师、计算机名校 PhD 与 ACM 算法竞赛背景导师。</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          <article class="card"><div><span class="card-kicker">DISTRIBUTED SYSTEMS · 硅谷湾区</span><h3>Staff SWE · 搜索与高并发云基础设施导师</h3><p>北美 Top CS 硕士，9 年硅谷一线大厂分布式存储与大规模检索系统研发经验，累计参与 300+ 场技术面试评估，擅长辅导 Google L4–L6、Uber L5A 与 Stripe/Databricks 实战架构轮。</p></div><div class="card-foot"><span>Go / Java / C++</span><a class="link-accent" href="/contact">预约该方向导师 →</a></div></article>
          <article class="card"><div><span class="card-kicker">QUANT &amp; ACM · 纽约华尔街</span><h3>量化交易系统 Tech Lead · ACM 区域赛金牌背景</h3><p>就职于纽约头部做市商/对冲基金，专注微秒级订单簿引擎、现代 C++ 内存布局优化与高难度算法归约，主攻 Citadel、Jane Street、HRT、Optiver 与 IMC 的 OA 及 CoderPad 辅导。</p></div><div class="card-foot"><span>C++17/20 / Python / 算法竞赛</span><a class="link-accent" href="/contact">预约该方向导师 →</a></div></article>
          <article class="card"><div><span class="card-kicker">MLE &amp; GENAI · 西雅图 / 旧金山</span><h3>Senior Staff MLE · 推荐系统与大模型推理导师</h3><p>北美名校机器学习 PhD，深耕短视频实时特征流（Flink/Kafka）、搜广推召回精排与多租户 LLM/RAG 推理优化，擅长辅导 TikTok、Meta、OpenAI 与 Anthropic 的 MLE 及 AI Infra 面试。</p></div><div class="card-foot"><span>Python / PyTorch / 分布式 ML</span><a class="link-accent" href="/contact">预约该方向导师 →</a></div></article>
          <article class="card"><div><span class="card-kicker">BAR RAISER &amp; RESUME · 西雅图</span><h3>前 Amazon 资深面试官 · 简历精修与 LP 行为面专家</h3><p>深谙北美大厂招聘漏斗、Hiring Manager 筛简历逻辑与亚麻 Bar Raiser 终审一票否决机制，帮助候选人重构工业级简历亮点、打磨高说服力 STAR 故事并指导多 Offer 谈薪策略。</p></div><div class="card-foot"><span>简历润色 / Amazon LP / 谈薪规划</span><a class="link-accent" href="/contact">预约免费评估 →</a></div></article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: true, switchHref: "/en/mentors" })}`;
  fs.writeFileSync(path.join(ROOT, "mentors.html"), mentorsZh, "utf8");

  const mentorsEn = `${renderHead({
    lang: "en",
    title: `Silicon Valley & NYC Senior+ Engineering Mentors | ${BRAND}`,
    desc: "Meet CSCodePrep mentors: active Senior/Staff SWEs, ML PhDs, ACM competitive programmers, and experienced interviewers from FAANG, AI labs, and Quant firms.",
    canonical: "/en/mentors",
    altZh: "/mentors",
    altEn: "/en/mentors",
    xDefault: "/mentors",
  })}
  <body>
    ${renderHeader({ isZh: false, active: "mentors", switchHref: "/mentors" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/en/">Home</a> / <span>Mentors</span></div>
          <h1>Silicon Valley &amp; NYC Senior+ Engineering Mentors</h1>
          <p>Work 1-on-1 with active L5–L7 practitioners, CS PhDs, and ACM competitive programmers experienced in top North America hiring rubrics.</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          <article class="card"><div><span class="card-kicker">DISTRIBUTED SYSTEMS · SILICON VALLEY</span><h3>Staff SWE · Search &amp; Cloud Infrastructure Mentor</h3><p>9+ years building planet-scale indexing and consensus systems with 300+ technical interviews conducted. Calibrates Google L4–L6, Uber L5A, and Stripe/Databricks loops.</p></div><div class="card-foot"><span>Go / Java / C++</span><a class="link-accent" href="/en/contact">Match Mentor →</a></div></article>
          <article class="card"><div><span class="card-kicker">QUANT &amp; ACM · NEW YORK</span><h3>Low-Latency Trading Systems Lead · ACM Medalist</h3><p>Specializes in NBBO order-book microstructure, cache-aware modern C++, and hard algorithmic reductions for Citadel, Jane Street, HRT, Optiver, and IMC screens.</p></div><div class="card-foot"><span>C++17/20 / Python</span><a class="link-accent" href="/en/contact">Match Mentor →</a></div></article>
          <article class="card"><div><span class="card-kicker">ML SYSTEMS &amp; LLM · BAY AREA / SEATTLE</span><h3>Senior Staff MLE &amp; AI Infrastructure Mentor (CS PhD)</h3><p>Focuses on real-time Flink feature pipelines, train-serve skew elimination, recommendation ranking, and multi-tenant LLM serving for TikTok, Meta, OpenAI, and Anthropic.</p></div><div class="card-foot"><span>Python / PyTorch / ML Infra</span><a class="link-accent" href="/en/contact">Match Mentor →</a></div></article>
          <article class="card"><div><span class="card-kicker">HIRING MANAGER &amp; LP · SEATTLE</span><h3>Ex-Amazon Bar Raiser · Resume &amp; Offer Negotiation Advisor</h3><p>Transforms academic/toy-project resumes into industrial engineering narratives, drills 3-layer Leadership Principle probes, and coaches Senior+ compensation negotiation.</p></div><div class="card-foot"><span>Resume / LP / Comp Strategy</span><a class="link-accent" href="/en/contact">Book Free Consult →</a></div></article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: false, switchHref: "/mentors" })}`;
  fs.writeFileSync(path.join(ROOT, "en", "mentors.html"), mentorsEn, "utf8");

  // 5. Contact Pages (/contact & /en/contact)
  const contactZh = `${renderHead({
    lang: "zh-CN",
    title: `预约 30 分钟免费语音咨询与 1v1 面试辅导排期 | ${BRAND}`,
    desc: `微信扫码或发邮件至 ${EMAIL} 联系 CSCodePrep 顾问，免费预约 30 分钟北美求职备考评估、OA辅导、VO模拟面试与工业级简历润色。`,
    canonical: "/contact",
    altZh: "/contact",
    altEn: "/en/contact",
    xDefault: "/contact",
    schemaObj: {
      "@context": "https://schema.org",
      "@type": "ContactPage",
      name: `联系 ${BRAND} 预约北美面试辅导`,
      url: `${DOMAIN}/contact`,
      mainEntity: { "@type": "Organization", name: BRAND, email: EMAIL },
    },
  })}
  <body>
    ${renderHeader({ isZh: true, active: "contact", switchHref: "/en/contact" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/">首页</a> / <span>免费评估与预约</span></div>
          <h1>预约 30 分钟免费语音评估 &amp; 1v1 导师排期</h1>
          <p>微信扫码添加求职顾问或发送邮件，告知你的目标公司、岗位职级（NG / L4 / L5 / Senior+）与面试时间，严格加密保护所有个人隐私资料。</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          <article class="card" id="wechat">
            <div>
              <span class="card-kicker">CHANNEL 01 · 微信一对一顾问（最快响应）</span>
              <h3>微信扫码预约免费备考咨询</h3>
              <div class="qr-box">
                <img src="/static/wechat-qrcode.jpg" alt="CSCodePrep 北美技术面试辅导微信顾问二维码" width="128" height="128" />
                <p style="margin:0;">手机微信扫码添加顾问，备注<strong>「目标公司 + SDE/MLE/量化 + 阶段（简历/OA/VO）」</strong>即可快速安排导师沟通与排期。</p>
              </div>
            </div>
            <div class="card-foot"><span>支持北美 PST/EST · 欧洲 · 亚太全时区</span><a class="link-accent" href="/coaching">先看辅导方案 →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">CHANNEL 02 · 官方邮箱投递</span>
              <h3>邮件预约与简历初步诊断</h3>
              <p>可附上你的英文简历（可选）、目标岗位 JD 链接、主力编程语言（C++ / Python / Java / Go）以及期待提升的环节，导师将提前完成针对性准备。</p>
            </div>
            <div class="card-foot">
              <strong><a href="mailto:${EMAIL}">${EMAIL}</a></strong>
              <button class="btn btn-outline" style="padding:0.42rem 0.85rem;font-size:0.83rem;" type="button" data-copy-val="${EMAIL}">一键复制邮箱</button>
            </div>
          </article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: true, switchHref: "/en/contact" })}`;
  fs.writeFileSync(path.join(ROOT, "contact.html"), contactZh, "utf8");

  const contactEn = `${renderHead({
    lang: "en",
    title: `Book Free 30-Min Consultation & 1-on-1 Interview Coaching | ${BRAND}`,
    desc: `Schedule a complimentary 30-minute North America SWE/MLE prep consultation, VO mock loop, or resume review via WeChat QR or ${EMAIL}.`,
    canonical: "/en/contact",
    altZh: "/contact",
    altEn: "/en/contact",
    xDefault: "/contact",
    schemaObj: {
      "@context": "https://schema.org",
      "@type": "ContactPage",
      name: `Contact ${BRAND}`,
      url: `${DOMAIN}/en/contact`,
      mainEntity: { "@type": "Organization", name: BRAND, email: EMAIL },
    },
  })}
  <body>
    ${renderHeader({ isZh: false, active: "contact", switchHref: "/contact" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/en/">Home</a> / <span>Contact</span></div>
          <h1>Book a Free 30-Min Consultation or 1-on-1 Mock Session</h1>
          <p>Connect directly via WeChat or email with your target company, role level, preferred language, and interview timeline. Strict NDA-level privacy guaranteed.</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          <article class="card" id="wechat">
            <div>
              <span class="card-kicker">CHANNEL 01 · WECHAT ADVISOR</span>
              <h3>Scan WeChat QR for Fast Scheduling</h3>
              <div class="qr-box">
                <img src="/static/wechat-qrcode.jpg" alt="CSCodePrep WeChat Advisor QR Code" width="128" height="128" />
                <p style="margin:0;">Scan with WeChat and include <strong>"Target Company + Role Level + Stage (Resume/OA/VO)"</strong> to schedule your consultation.</p>
              </div>
            </div>
            <div class="card-foot"><span>US PST / EST · UK/EU · APAC</span><a class="link-accent" href="/en/coaching">View Programs →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">CHANNEL 02 · EMAIL DISPATCH</span>
              <h3>Official Coaching &amp; Resume Review Email</h3>
              <p>Send your target job link, resume (optional), preferred coding language (C++ / Java / Python / Go), and upcoming OA or Onsite timeline.</p>
            </div>
            <div class="card-foot">
              <strong><a href="mailto:${EMAIL}">${EMAIL}</a></strong>
              <button class="btn btn-outline" style="padding:0.42rem 0.85rem;font-size:0.83rem;" type="button" data-copy-val="${EMAIL}">Copy Email</button>
            </div>
          </article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: false, switchHref: "/contact" })}`;
  fs.writeFileSync(path.join(ROOT, "en", "contact.html"), contactEn, "utf8");
}

function writeFeedsAndGeo(enGuides, zhGuides) {
  const today = "2026-12-09";
  const urls = [
    { loc: `${DOMAIN}/`, lastmod: today, priority: "1.0", changefreq: "weekly" },
    { loc: `${DOMAIN}/coaching`, lastmod: today, priority: "0.95", changefreq: "weekly" },
    { loc: `${DOMAIN}/companies/`, lastmod: today, priority: "0.95", changefreq: "weekly" },
    { loc: `${DOMAIN}/guides/`, lastmod: today, priority: "0.95", changefreq: "weekly" },
    { loc: `${DOMAIN}/mentors`, lastmod: today, priority: "0.85", changefreq: "monthly" },
    { loc: `${DOMAIN}/contact`, lastmod: today, priority: "0.85", changefreq: "monthly" },
    { loc: `${DOMAIN}/en/`, lastmod: today, priority: "0.9", changefreq: "weekly" },
    { loc: `${DOMAIN}/en/coaching`, lastmod: today, priority: "0.85", changefreq: "weekly" },
    { loc: `${DOMAIN}/en/companies/`, lastmod: today, priority: "0.9", changefreq: "weekly" },
    { loc: `${DOMAIN}/en/guides/`, lastmod: today, priority: "0.9", changefreq: "weekly" },
    { loc: `${DOMAIN}/en/mentors`, lastmod: today, priority: "0.8", changefreq: "monthly" },
    { loc: `${DOMAIN}/en/contact`, lastmod: today, priority: "0.8", changefreq: "monthly" },
  ];

  for (const c of COMPANIES_DATA) {
    urls.push({ loc: `${DOMAIN}/companies/${c.slug}/`, lastmod: today, priority: "0.9", changefreq: "weekly" });
    urls.push({ loc: `${DOMAIN}/en/companies/${c.slug}/`, lastmod: today, priority: "0.85", changefreq: "weekly" });
  }
  for (const g of zhGuides) {
    urls.push({ loc: `${DOMAIN}/guides/${g.slug}`, lastmod: g.meta.date || today, priority: "0.85", changefreq: "monthly" });
  }
  for (const g of enGuides) {
    urls.push({ loc: `${DOMAIN}/en/guides/${g.slug}`, lastmod: g.meta.date || today, priority: "0.85", changefreq: "monthly" });
  }

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escXml(u.loc)}</loc>
    <lastmod>${escXml(u.lastmod)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>\n`;
  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sitemapXml, "utf8");

  const rssItems = zhGuides.slice(0, 15).concat(enGuides).map((g) => {
    const isZh = zhGuides.includes(g);
    const link = `${DOMAIN}${isZh ? `/guides/${g.slug}` : `/en/guides/${g.slug}`}`;
    return `    <item>
      <title>${escXml(g.meta.title)}</title>
      <link>${escXml(link)}</link>
      <guid isPermaLink="true">${escXml(link)}</guid>
      <pubDate>${new Date(`${g.meta.date || today}T12:00:00Z`).toUTCString()}</pubDate>
      <description>${escXml(g.meta.summary)}</description>
    </item>`;
  });

  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${BRAND} — 北美技术面试辅导、OA辅导与大厂 VO 真题库</title>
    <link>${DOMAIN}/</link>
    <atom:link href="${DOMAIN}/sitemap.rss" rel="self" type="application/rss+xml" />
    <description>硅谷与纽约 Senior+ 工程师原创拆解：CodeSignal/HackerRank OA 真题、VO 面经分享、OOD 与分布式系统设计。</description>
    <language>zh-cn</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${rssItems.join("\n")}
  </channel>
</rss>\n`;
  fs.writeFileSync(path.join(ROOT, "sitemap.rss"), rssXml, "utf8");

  const llmsTxt = `# ${BRAND} (${DOMAIN})
> 硅谷与纽约 Senior+ 工程师团队：专注北美科技岗位（SDE / MLE / Quant）1v1 技术面试辅导、OA辅导（CodeSignal / HackerRank）、VO模拟面试、高并发系统设计辅导、BQ辅导与工业级简历润色（支持 30 分钟免费语音咨询）。

## 核心入口 (Chinese Default)
- [首页](${DOMAIN}/): 北美技术面试辅导、OA辅导、VO模拟面试与八大厂考纲总览。
- [辅导方案与简历润色](${DOMAIN}/coaching): OA 笔试辅导、VO 模拟面试、L4–L6 系统设计辅导、工业级简历润色与 Offer 谈薪。
- [大厂面试考纲中心](${DOMAIN}/companies/): Amazon、TikTok、Uber、Palantir、Citadel、Google/Meta、OpenAI/Anthropic、Stripe/Databricks 考纲拆解。
- [硅谷 Senior+ 导师团队](${DOMAIN}/mentors): 分布式架构、华尔街量化 C++/ACM、MLE 推荐与大模型、前亚麻 Bar Raiser 导师背景。
- [免费评估与预约](${DOMAIN}/contact): 微信扫码或邮件联系 ${EMAIL}。

## English Portal (/en/)
- [English Home](${DOMAIN}/en/): 1-on-1 Silicon Valley SWE, MLE & Quant interview coaching, OA diagnostics, VO mocks, and resume reviews.
- [English Company Hubs](${DOMAIN}/en/companies/): 8 target company interview process playbooks.

## 中文大厂 OA/VO 真题与系统设计指南 (${zhGuides.length})
${zhGuides.map((g) => `- [${g.meta.title}](${DOMAIN}/guides/${g.slug}): ${g.meta.summary}`).join("\n")}

## English Engineering Guides (${enGuides.length})
${enGuides.map((g) => `- [${g.meta.title}](${DOMAIN}/en/guides/${g.slug}): ${g.meta.summary}`).join("\n")}
`;
  fs.writeFileSync(path.join(ROOT, "llms.txt"), llmsTxt, "utf8");

  const llmsFull = [
    `# ${BRAND} — Full Bilingual Engineering & Interview Coaching Corpus`,
    `Source: ${DOMAIN}`,
    `Contact: ${EMAIL}`,
    "",
    ...zhGuides.map((g) => `## ${g.meta.title}\nURL: ${DOMAIN}/guides/${g.slug}\nDate: ${g.meta.date}\n\n${g.body}\n`),
    ...enGuides.map((g) => `## ${g.meta.title}\nURL: ${DOMAIN}/en/guides/${g.slug}\nDate: ${g.meta.date}\n\n${g.body}\n`),
  ].join("\n---\n");
  fs.writeFileSync(path.join(ROOT, "llms-full.txt"), llmsFull, "utf8");

  return urls.length;
}

function main() {
  // Clean old /zh output and /guides, /companies before rebuilding swapped structure
  fs.rmSync(path.join(ROOT, "zh"), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, "en"), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, "guides"), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, "companies"), { recursive: true, force: true });

  const enGuides = loadGuides(EN_CONTENT_DIR);
  const zhGuides = loadGuides(ZH_CONTENT_DIR);

  for (const g of zhGuides) renderGuidePage(g, true, zhGuides);
  for (const g of enGuides) renderGuidePage(g, false, enGuides);

  renderGuidesIndex(true, zhGuides);
  renderGuidesIndex(false, enGuides);

  renderCompanyHubs(true, enGuides, zhGuides);
  renderCompanyHubs(false, enGuides, zhGuides);

  renderCorePages(enGuides, zhGuides);
  const totalUrls = writeFeedsAndGeo(enGuides, zhGuides);

  console.log(`Built CSCodePrep (ZH root + /en/ subsite): ${zhGuides.length} ZH guides, ${enGuides.length} EN guides, ${totalUrls} total sitemap URLs.`);
}

main();
