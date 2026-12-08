#!/usr/bin/env node
/**
 * CSCodePrep (https://cscodeprep.com) — Clean White-Hat Bilingual Static Site Builder
 * Architecture:
 *   - Root (/) : English primary site (optimized for Bing & ChatGPT Search / GEO)
 *   - /zh/     : Clean white-hat Simplified Chinese engineering prep subsite
 *   - /coaching, /mentors, /contact, /companies/*, /guides/* (and /zh/* equivalents)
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
      !lines[i].trim().startsWith("```") &&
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

function renderHead({ lang, title, desc, canonical, altEn, altZh, xDefault, ogType = "website", schemaObj }) {
  const isZh = lang === "zh-CN";
  const fontUrl = isZh
    ? "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&family=Noto+Sans+SC:wght@400;500;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
    : "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap";

  const hreflangLinks = [];
  if (altEn) hreflangLinks.push(`<link rel="alternate" hreflang="en" href="${DOMAIN}${altEn}" />`);
  if (altZh) hreflangLinks.push(`<link rel="alternate" hreflang="zh-CN" href="${DOMAIN}${altZh}" />`);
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
    <link rel="alternate" type="application/rss+xml" title="CSCodePrep Engineering Interview Guides RSS" href="${DOMAIN}/sitemap.rss" />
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
  const home = isZh ? "/zh/" : "/";
  const sub = isZh ? "北美 SWE / MLE 面试辅导与考纲实验室" : "North America SWE & MLE Interview Lab";
  const items = isZh
    ? [
        ["home", "/zh/", "首页"],
        ["coaching", "/zh/coaching", "1v1 辅导方案"],
        ["companies", "/zh/companies/", "大厂考纲"],
        ["guides", "/zh/guides/", "真题与系统设计"],
        ["mentors", "/zh/mentors", "导师团队"],
      ]
    : [
        ["home", "/", "Home"],
        ["coaching", "/coaching", "Coaching"],
        ["companies", "/companies/", "Company Hubs"],
        ["guides", "/guides/", "Guides"],
        ["mentors", "/mentors", "Mentors"],
      ];
  const ctaHref = isZh ? "/zh/contact" : "/contact";
  const ctaLabel = isZh ? "预约模拟与咨询" : "Book 1-on-1 Prep";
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
            <a class="brand-link" href="/zh/" style="margin-bottom: 0.75rem;">
              <img src="/static/brand-icon.svg" alt="" width="30" height="30" />
              <span class="brand-title" style="color: #fff;">${BRAND}</span>
            </a>
            <p style="margin: 0; max-width: 380px; font-size: 0.88rem;">
              专注北美科技公司 SWE / MLE / Quant 岗位的 1v1 Mock 面试辅导、OA 考纲拆解与分布式系统设计训练营。
            </p>
          </div>
          <div>
            <h4>导航</h4>
            <ul class="footer-links">
              <li><a href="/zh/">中文首页</a></li>
              <li><a href="/zh/coaching">1v1 辅导方案</a></li>
              <li><a href="/zh/companies/">大厂面试考纲中心</a></li>
              <li><a href="/zh/guides/">工程真题与系统设计</a></li>
              <li><a href="/zh/mentors">资深工程师导师</a></li>
            </ul>
          </div>
          <div>
            <h4>预约与联系</h4>
            <ul class="footer-links">
              <li>官方邮箱：<a href="mailto:${EMAIL}">${EMAIL}</a></li>
              <li>微信顾问：<a href="/zh/contact#wechat">扫码添加排期顾问</a></li>
              <li>覆盖时区：US PST / EST · UK · APAC</li>
              <li>语言切换：<a href="${switchHref}">English Version</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <span>© 2026 ${BRAND} (cscodeprep.com). All rights reserved.</span>
          <span>North America Technical Interview Coaching &amp; Rubric Lab</span>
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
            <a class="brand-link" href="/" style="margin-bottom: 0.75rem;">
              <img src="/static/brand-icon.svg" alt="" width="30" height="30" />
              <span class="brand-title" style="color: #fff;">${BRAND}</span>
            </a>
            <p style="margin: 0; max-width: 380px; font-size: 0.88rem;">
              1-on-1 North America SWE, MLE, and Quant technical interview coaching, timed OA diagnostics, and rubric-calibrated Virtual Onsite mock loops.
            </p>
          </div>
          <div>
            <h4>Navigation</h4>
            <ul class="footer-links">
              <li><a href="/">Home</a></li>
              <li><a href="/coaching">1-on-1 Coaching Programs</a></li>
              <li><a href="/companies/">Company Interview Hubs</a></li>
              <li><a href="/guides/">Engineering &amp; Rubric Guides</a></li>
              <li><a href="/mentors">Engineering Mentors</a></li>
            </ul>
          </div>
          <div>
            <h4>Consultation</h4>
            <ul class="footer-links">
              <li>Email: <a href="mailto:${EMAIL}">${EMAIL}</a></li>
              <li>WeChat Advisor: <a href="/contact#wechat">Scan QR to Schedule</a></li>
              <li>Coverage: US PST / EST · Europe · APAC</li>
              <li>Language: <a href="${switchHref}">简体中文版</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <span>© 2026 ${BRAND} (cscodeprep.com). All rights reserved.</span>
          <span>1-on-1 SWE, MLE &amp; Quant Technical Interview Prep</span>
        </div>
      </div>
    </footer>
    <script src="/static/app.js"></script>
  </body>
</html>`;
}

function renderGuidePage(doc, isZh, allGuides) {
  const slug = doc.slug;
  const canonical = isZh ? `/zh/guides/${slug}` : `/guides/${slug}`;
  const altEn = isZh ? (doc.meta.enSlug ? `/guides/${doc.meta.enSlug}` : `/guides/`) : canonical;
  const altZh = isZh ? canonical : (doc.meta.zhSlug ? `/zh/guides/${doc.meta.zhSlug}` : `/zh/guides/`);
  const xDefault = isZh && doc.meta.enSlug ? `/guides/${doc.meta.enSlug}` : canonical;
  const switchHref = isZh ? (doc.meta.enSlug ? `/guides/${doc.meta.enSlug}` : `/guides/`) : (doc.meta.zhSlug ? `/zh/guides/${doc.meta.zhSlug}` : `/zh/guides/`);

  const faqs = extractFaqs(doc.meta);
  const related = allGuides.filter((g) => g.slug !== slug).slice(0, 3);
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
    altEn,
    altZh,
    xDefault,
    ogType: "article",
    schemaObj: { "@context": "https://schema.org", "@graph": schemaNodes },
  });

  const figHtml = doc.meta.figure
    ? `<figure class="figure-box"><img src="${escHtml(doc.meta.figure)}" alt="${escHtml(doc.meta.figureAlt || doc.meta.title)}" /><figcaption>${escHtml(doc.meta.figureAlt || doc.meta.title)}</figcaption></figure>`
    : "";

  const tldrHtml = tldrs.length
    ? `<div class="tldr-box"><h2>${isZh ? "核心要点速览" : "Key Engineering Takeaways"}</h2><ul>${tldrs.map((t) => `<li>${renderInline(t)}</li>`).join("")}</ul></div>`
    : "";

  const faqHtml = faqs.length
    ? `<section style="margin-top: 2.2rem;"><h2>${isZh ? "常见问题" : "Frequently Asked Questions"}</h2><div class="faq-list">${faqs
        .map(([q, a]) => `<div class="faq-item"><h3>${escHtml(q)}</h3><p>${escHtml(a)}</p></div>`)
        .join("")}</div></section>`
    : "";

  const body = `${head}
  <body>
    ${renderHeader({ isZh, active: "guides", switchHref })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="${isZh ? "/zh/" : "/"}">${isZh ? "首页" : "Home"}</a> / <a href="${isZh ? "/zh/guides/" : "/guides/"}">${isZh ? "真题与系统设计" : "Engineering Guides"}</a> / <span>${escHtml(doc.meta.focus || doc.meta.topic)}</span></div>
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
              <span class="card-kicker">${isZh ? "1v1 MOCK & 辅导预约" : "1-ON-1 INTERVIEW COACHING"}</span>
              <h3 style="margin:0 0 0.5rem;">${isZh ? "预约该方向资深工程师 1v1 模拟" : "Practice This Loop 1-on-1"}</h3>
              <p style="font-size:0.88rem;color:var(--ink-body);margin:0 0 0.85rem;">
                ${isZh ? "按目标公司职级匹配一线工程师，限时模拟编码、复杂度追问校准与 Rubric 逐项评分。" : "Calibrate your live coding, OOD extensibility, and System Design trade-offs with a senior FAANG or Quant mentor."}
              </p>
              <div class="qr-box">
                <img src="/static/wechat-qrcode.jpg" alt="${isZh ? "微信咨询二维码" : "WeChat consultation QR"}" width="84" height="84" loading="lazy" />
                <div style="font-size:0.82rem;color:var(--ink-body);">
                  <strong>${isZh ? "微信扫码咨询" : "WeChat Advisor"}</strong><br/>
                  <a href="mailto:${EMAIL}" style="color:var(--teal-700);font-weight:600;">${EMAIL}</a>
                </div>
              </div>
              <div style="margin-top:1rem;">
                <a class="btn btn-primary" style="width:100%;" href="${isZh ? "/zh/contact" : "/contact"}">${isZh ? "预约模拟排期" : "Book Mock Session"}</a>
              </div>
            </div>

            <div class="sidebar-card">
              <span class="card-kicker">${isZh ? "相关深度拆解" : "RELATED GUIDES"}</span>
              <div style="display:grid;gap:0.75rem;margin-top:0.5rem;">
                ${related
                  .map(
                    (r) =>
                      `<a href="${isZh ? `/zh/guides/${r.slug}` : `/guides/${r.slug}`}" style="font-size:0.88rem;font-weight:600;color:var(--ink);line-height:1.4;">→ ${escHtml(r.meta.title)}</a>`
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
    ? path.join(ROOT, "zh", "guides", `${slug}.html`)
    : path.join(ROOT, "guides", `${slug}.html`);
  ensureDir(path.dirname(outPath));
  fs.writeFileSync(outPath, body, "utf8");
}

function renderGuidesIndex(isZh, guides) {
  const canonical = isZh ? "/zh/guides/" : "/guides/";
  const switchHref = isZh ? "/guides/" : "/zh/guides/";
  const title = isZh
    ? `北美大厂 OA / VO 真题精讲与系统设计题库（${guides.length} 篇）| ${BRAND}`
    : `North America SWE & MLE OA/VO Engineering Guides (${guides.length} Playbooks) | ${BRAND}`;
  const desc = isZh
    ? "原创深度拆解 Amazon、Google、Meta、TikTok、OpenAI、Anthropic、Stripe、Citadel 等北美科技公司 OA 算法、OOD、系统设计与评分 Rubric。"
    : "Field-tested 2026/2027 engineering playbooks for Amazon, TikTok, Uber, Palantir, Citadel, OpenAI, and Anthropic OAs and Virtual Onsite interviews.";

  const head = renderHead({
    lang: isZh ? "zh-CN" : "en",
    title,
    desc,
    canonical,
    altEn: "/guides/",
    altZh: "/zh/guides/",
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
          <div class="breadcrumb"><a href="${isZh ? "/zh/" : "/"}">${isZh ? "首页" : "Home"}</a> / <span>${isZh ? "真题与系统设计" : "Engineering Guides"}</span></div>
          <h1>${isZh ? "北美科技岗位 OA / VO 真题与系统设计深度拆解" : "North America OA & Virtual Onsite Engineering Playbooks"}</h1>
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
              <h3><a href="${isZh ? `/zh/guides/${g.slug}` : `/guides/${g.slug}`}">${escHtml(g.meta.title)}</a></h3>
              <p>${escHtml(g.meta.summary)}</p>
            </div>
            <div class="card-foot">
              <span>${escHtml(g.meta.date || "")} · ${escHtml(g.meta.readTime || "")}</span>
              <a class="link-accent" href="${isZh ? `/zh/guides/${g.slug}` : `/guides/${g.slug}`}">${isZh ? "阅读全文 →" : "Read →"}</a>
            </div>
          </article>`
            )
            .join("\n          ")}
        </div>
      </section>
    </main>
    ${renderFooter({ isZh, switchHref })}`;

  const outPath = isZh ? path.join(ROOT, "zh", "guides", "index.html") : path.join(ROOT, "guides", "index.html");
  ensureDir(path.dirname(outPath));
  fs.writeFileSync(outPath, html, "utf8");
}

function renderCompanyHubs(isZh, enGuides, zhGuides) {
  const enSlugSet = new Set(enGuides.map((g) => g.slug));
  const zhSlugSet = new Set(zhGuides.map((g) => g.slug));

  // Index page
  const idxCanonical = isZh ? "/zh/companies/" : "/companies/";
  const idxSwitch = isZh ? "/companies/" : "/zh/companies/";
  const idxTitle = isZh
    ? `北美大厂 SWE / MLE 面试考纲中心（Amazon / Google / TikTok / Citadel 等）| ${BRAND}`
    : `Target Company Interview Hubs (Amazon, Google, TikTok, Uber, OpenAI, Citadel) | ${BRAND}`;
  const idxDesc = isZh
    ? "覆盖 8 大北美一线科技与量化公司 2026/2027 面试轮次结构、评分 Rubric 拆解与核心备考指南。"
    : "Structured 2026/2027 interview rubrics, round-by-round stages, and engineering playbooks across 8 top North America tech & quant employers.";

  const idxHtml = `${renderHead({
    lang: isZh ? "zh-CN" : "en",
    title: idxTitle,
    desc: idxDesc,
    canonical: idxCanonical,
    altEn: "/companies/",
    altZh: "/zh/companies/",
    xDefault: "/companies/",
    schemaObj: { "@context": "https://schema.org", "@type": "CollectionPage", name: idxTitle, url: `${DOMAIN}${idxCanonical}` },
  })}
  <body>
    ${renderHeader({ isZh, active: "companies", switchHref: idxSwitch })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="${isZh ? "/zh/" : "/"}">${isZh ? "首页" : "Home"}</a> / <span>${isZh ? "大厂考纲中心" : "Company Hubs"}</span></div>
          <h1>${isZh ? "北美大厂与量化机构 2026/2027 面试考纲中心" : "2026/2027 Target Company Interview Rubric Hubs"}</h1>
          <p>${escHtml(idxDesc)}</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          ${COMPANIES_DATA.map((c) => {
            const d = isZh ? c.zh : c.en;
            const href = isZh ? `/zh/companies/${c.slug}/` : `/companies/${c.slug}/`;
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

  const idxOut = isZh ? path.join(ROOT, "zh", "companies", "index.html") : path.join(ROOT, "companies", "index.html");
  ensureDir(path.dirname(idxOut));
  fs.writeFileSync(idxOut, idxHtml, "utf8");

  // Individual company hub pages
  for (const c of COMPANIES_DATA) {
    const d = isZh ? c.zh : c.en;
    const canonical = isZh ? `/zh/companies/${c.slug}/` : `/companies/${c.slug}/`;
    const switchHref = isZh ? `/companies/${c.slug}/` : `/zh/companies/${c.slug}/`;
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
      altEn: `/companies/${c.slug}/`,
      altZh: `/zh/companies/${c.slug}/`,
      xDefault: `/companies/${c.slug}/`,
      schemaObj: faqSchema,
    })}
    <body>
      ${renderHeader({ isZh, active: "companies", switchHref })}
      <main id="content">
        <section class="page-banner">
          <div class="container">
            <div class="breadcrumb"><a href="${isZh ? "/zh/" : "/"}">${isZh ? "首页" : "Home"}</a> / <a href="${isZh ? "/zh/companies/" : "/companies/"}">${isZh ? "大厂考纲" : "Company Hubs"}</a> / <span>${escHtml(c.code)}</span></div>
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
              <a class="btn btn-primary" href="${isZh ? "/zh/contact" : "/contact"}">${isZh ? "预约针对性 Mock 模拟" : "Book Targeted Mock"}</a>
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
                <h2>${isZh ? "关键高分评分标准" : "High-Signal Grading Takeaways"}</h2>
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
                <h2>${isZh ? "配套深度真题与系统设计文章" : "Related Engineering Guides"}</h2>
              </div>
            </div>
            <div class="grid-2">
              ${matchedGuides
                .map(
                  (g) => `<article class="card">
                <div>
                  <span class="card-kicker">${escHtml(g.meta.focus || g.meta.topic)}</span>
                  <h3><a href="${isZh ? `/zh/guides/${g.slug}` : `/guides/${g.slug}`}">${escHtml(g.meta.title)}</a></h3>
                  <p>${escHtml(g.meta.summary)}</p>
                </div>
                <div class="card-foot">
                  <span>${escHtml(g.meta.date)}</span>
                  <a class="link-accent" href="${isZh ? `/zh/guides/${g.slug}` : `/guides/${g.slug}`}">${isZh ? "阅读全文 →" : "Read Guide →"}</a>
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
      ? path.join(ROOT, "zh", "companies", c.slug, "index.html")
      : path.join(ROOT, "companies", c.slug, "index.html");
    ensureDir(path.dirname(out));
    fs.writeFileSync(out, pageHtml, "utf8");
  }
}

function renderCorePages(enGuides, zhGuides) {
  // 1. English Home (/) & Chinese Home (/zh/)
  const homeEnSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${DOMAIN}/#org`,
        name: BRAND,
        url: `${DOMAIN}/`,
        logo: `${DOMAIN}/static/brand-icon.svg`,
        email: EMAIL,
        description: "1-on-1 North America SWE, MLE, and Quant technical interview coaching, OA diagnostics, and rubric-calibrated mock loops.",
      },
      {
        "@type": "WebSite",
        "@id": `${DOMAIN}/#site`,
        url: `${DOMAIN}/`,
        name: BRAND,
        inLanguage: "en",
        publisher: { "@id": `${DOMAIN}/#org` },
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "Which OA platforms and Virtual Onsite rounds does CSCodePrep coach?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "We provide structured 1-on-1 prep and timed mock diagnostics for CodeSignal GCA, HackerRank, Codility, Karat, and CoderPad assessments, plus full Virtual Onsite loops across Algorithms, OOD, Concurrency, Distributed System Design, MLE Systems, and Behavioral/LP rubrics.",
            },
          },
          {
            "@type": "Question",
            name: "How are candidates matched with engineering mentors?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Every candidate is paired 1-on-1 with a senior engineer fluent in your target language (Python, C++, Java, Go, TypeScript) and experienced with the specific grading rubrics of FAANG, Frontier AI labs, or Quant firms.",
            },
          },
          {
            "@type": "Question",
            name: "Can I book rapid prep sessions before an upcoming OA or Onsite?",
            acceptedAnswer: {
              "@type": "Answer",
              text: `Yes. Scan the WeChat QR code on our Contact page or email ${EMAIL} with your target company, role level, and interview date across US PST/EST, Europe, or APAC timezones.`,
            },
          },
        ],
      },
    ],
  };

  const homeEnHtml = `${renderHead({
    lang: "en",
    title: "CSCodePrep — North America SWE & MLE Interview Coaching, OA & VO Rubric Prep",
    desc: "1-on-1 technical interview coaching for North America SWE, MLE, and Quant roles: timed CodeSignal & HackerRank OA diagnostics, live CoderPad mock loops, OOD, and distributed System Design.",
    canonical: "/",
    altEn: "/",
    altZh: "/zh/",
    xDefault: "/",
    schemaObj: homeEnSchema,
  })}
  <body>
    ${renderHeader({ isZh: false, active: "home", switchHref: "/zh/" })}
    <main id="content">
      <section class="hero-band">
        <div class="container hero-grid">
          <div>
            <span class="eyebrow">2026 / 2027 North America Tech Interview Lab</span>
            <h1>Master <span>OA &amp; Virtual Onsite</span> Engineering Rubrics 1-on-1</h1>
            <p class="hero-lead">
              Train directly with senior FAANG, AI Lab, and Quant engineers. Sharpen timed CodeSignal &amp; HackerRank pacing, practice low-hint CoderPad verbalization, and calibrate L4–L6 System Design &amp; OOD trade-offs.
            </p>
            <div class="btn-row">
              <a class="btn btn-primary" href="/contact">Book 1-on-1 Coaching</a>
              <a class="btn btn-outline" href="/companies/">Explore Company Hubs</a>
            </div>
            <div class="kpi-strip">
              <div class="kpi-item">
                <strong>8 Company Hubs</strong>
                <span>Amazon, Google, Meta, TikTok, Citadel &amp; AI Labs</span>
              </div>
              <div class="kpi-item">
                <strong>Rubric-Graded</strong>
                <span>4-axis written diagnostics after every mock</span>
              </div>
              <div class="kpi-item">
                <strong>Global Timezones</strong>
                <span>US PST / EST, UK / EU &amp; APAC scheduling</span>
              </div>
            </div>
          </div>

          <aside class="track-card" aria-label="Interactive Interview Prep Tracks">
            <div class="track-head">
              <span>CSCODEPREP // RUBRIC CALIBRATION</span>
              <span>v2026</span>
            </div>
            <div class="track-tabs" role="tablist">
              <button class="track-tab active" type="button" role="tab" aria-selected="true" data-track-tab="oa">OA Pacing</button>
              <button class="track-tab" type="button" role="tab" aria-selected="false" data-track-tab="vo">VO Coding</button>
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
            ${COMPANIES_DATA.map((c) => `<a href="/companies/${c.slug}/">${escHtml(c.code)}</a>`).join("")}
          </div>
        </div>
      </div>

      <section class="section">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-label">COMPANY RUBRIC HUBS</p>
              <h2>Round-by-Round Playbooks for Top Tech &amp; Quant Loops</h2>
              <p class="section-sub">Each hub breaks down assessment cutoffs, round weights, and high-signal behaviors required for Strong Hire / Inclined ratings.</p>
            </div>
            <a class="btn btn-outline" href="/companies/">All 8 Company Hubs →</a>
          </div>
          <div class="grid-2">
            ${COMPANIES_DATA.slice(0, 4)
              .map((c) => {
                const d = c.en;
                return `<article class="card">
              <div>
                <span class="card-kicker">${escHtml(c.code)} · ${escHtml(d.levelTag)}</span>
                <h3><a href="/companies/${c.slug}/">${escHtml(d.cardTitle)}</a></h3>
                <p>${escHtml(d.cardDesc)}</p>
                <div class="pill-list">${d.pills.map((p) => `<span class="pill">${escHtml(p)}</span>`).join("")}</div>
              </div>
              <div class="card-foot">
                <span>${escHtml(d.guideCountLabel)}</span>
                <a class="link-accent" href="/companies/${c.slug}/">Explore Hub →</a>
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
            <a class="btn btn-outline" href="/guides/">All ${enGuides.length} English Guides →</a>
          </div>
          <div class="grid-3">
            ${enGuides
              .slice(0, 6)
              .map(
                (g) => `<article class="card">
              <div>
                <span class="card-kicker">${escHtml(g.meta.focus || g.meta.topic)}</span>
                <h3><a href="/guides/${g.slug}">${escHtml(g.meta.title)}</a></h3>
                <p>${escHtml(g.meta.summary)}</p>
              </div>
              <div class="card-foot">
                <span>${escHtml(g.meta.date)}</span>
                <a class="link-accent" href="/guides/${g.slug}">Read →</a>
              </div>
            </article>`
              )
              .join("\n            ")}
          </div>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: false, switchHref: "/zh/" })}`;

  fs.writeFileSync(path.join(ROOT, "index.html"), homeEnHtml, "utf8");

  // Chinese Home (/zh/)
  const homeZhHtml = `${renderHead({
    lang: "zh-CN",
    title: "CSCodePrep — 北美科技岗位 1v1 技术面试辅导、Mock 模拟与大厂 OA/VO 真题库",
    desc: "面向北美与海外 SWE、MLE 及量化开发岗位的 1v1 面试辅导与 Mock 训练实验室：覆盖 CodeSignal/HackerRank 备考诊断、Coding/OOD 模拟与高并发系统设计。",
    canonical: "/zh/",
    altEn: "/",
    altZh: "/zh/",
    xDefault: "/",
    schemaObj: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: `${BRAND} 中文站`,
      url: `${DOMAIN}/zh/`,
      inLanguage: "zh-CN",
    },
  })}
  <body>
    ${renderHeader({ isZh: true, active: "home", switchHref: "/" })}
    <main id="content">
      <section class="hero-band">
        <div class="container hero-grid">
          <div>
            <span class="eyebrow">2026 / 2027 北美大厂 SWE · MLE · 量化求职实验室</span>
            <h1>1v1 <span>技术面试辅导</span> 与大厂 OA / VO 评分标准实战</h1>
            <p class="hero-lead">
              由北美一线大厂与量化机构资深工程师带你逐轮打磨：精准攻克 CodeSignal 与 HackerRank 计时陷阱、训练无编译环境手写编码与边界表达，全面对标 L4–L6 系统设计及行为面试 Rubric。
            </p>
            <div class="btn-row">
              <a class="btn btn-primary" href="/zh/contact">预约 1v1 模拟与咨询</a>
              <a class="btn btn-outline" href="/zh/companies/">浏览 8 大厂考纲</a>
            </div>
            <div class="kpi-strip">
              <div class="kpi-item">
                <strong>${zhGuides.length} 篇中文精讲</strong>
                <span>覆盖大厂高频 OA、VO 与系统设计</span>
              </div>
              <div class="kpi-item">
                <strong>4 维 Rubric 复盘</strong>
                <span>每次 Mock 后出具逐项改进清单</span>
              </div>
              <div class="kpi-item">
                <strong>全栈语言覆盖</strong>
                <span>C++ / Java / Python / Go / TS</span>
              </div>
            </div>
          </div>

          <aside class="track-card" aria-label="面试备考训练模块">
            <div class="track-head">
              <span>CSCODEPREP // 备考诊断模块</span>
              <span>v2026</span>
            </div>
            <div class="track-tabs" role="tablist">
              <button class="track-tab active" type="button" role="tab" aria-selected="true" data-track-tab="oa">OA 冲刺诊断</button>
              <button class="track-tab" type="button" role="tab" aria-selected="false" data-track-tab="vo">VO 模拟面试</button>
              <button class="track-tab" type="button" role="tab" aria-selected="false" data-track-tab="sd">系统设计</button>
            </div>
            <div class="track-body" id="track-console-body" role="tabpanel"></div>
          </aside>
        </div>
      </section>

      <div class="company-ribbon">
        <div class="container ribbon-flex">
          <span class="ribbon-title">大厂考纲直达</span>
          <div class="ribbon-links">
            ${COMPANIES_DATA.map((c) => `<a href="/zh/companies/${c.slug}/">${escHtml(c.code)}</a>`).join("")}
          </div>
        </div>
      </div>

      <section class="section">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-label">COMPANY HUBS</p>
              <h2>热门北美科技公司与量化机构考纲落地页</h2>
            </div>
            <a class="btn btn-outline" href="/zh/companies/">查看全部 8 个考纲 →</a>
          </div>
          <div class="grid-2">
            ${COMPANIES_DATA.slice(0, 4)
              .map((c) => {
                const d = c.zh;
                return `<article class="card">
              <div>
                <span class="card-kicker">${escHtml(c.code)} · ${escHtml(d.levelTag)}</span>
                <h3><a href="/zh/companies/${c.slug}/">${escHtml(d.cardTitle)}</a></h3>
                <p>${escHtml(d.cardDesc)}</p>
                <div class="pill-list">${d.pills.map((p) => `<span class="pill">${escHtml(p)}</span>`).join("")}</div>
              </div>
              <div class="card-foot">
                <span>${escHtml(d.guideCountLabel)}</span>
                <a class="link-accent" href="/zh/companies/${c.slug}/">查看考纲 →</a>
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
              <p class="section-label">FEATURED GUIDES</p>
              <h2>精选大厂 OA / VO 真题与高并发架构拆解</h2>
            </div>
            <a class="btn btn-outline" href="/zh/guides/">全部 ${zhGuides.length} 篇深度指南 →</a>
          </div>
          <div class="grid-3">
            ${zhGuides
              .slice(0, 6)
              .map(
                (g) => `<article class="card">
              <div>
                <span class="card-kicker">${escHtml(g.meta.focus || g.meta.topic)}</span>
                <h3><a href="/zh/guides/${g.slug}">${escHtml(g.meta.title)}</a></h3>
                <p>${escHtml(g.meta.summary)}</p>
              </div>
              <div class="card-foot">
                <span>${escHtml(g.meta.date)}</span>
                <a class="link-accent" href="/zh/guides/${g.slug}">阅读全文 →</a>
              </div>
            </article>`
              )
              .join("\n            ")}
          </div>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: true, switchHref: "/" })}`;

  ensureDir(path.join(ROOT, "zh"));
  fs.writeFileSync(path.join(ROOT, "zh", "index.html"), homeZhHtml, "utf8");

  // 2. Coaching Pages (/coaching & /zh/coaching)
  const coachingEn = `${renderHead({
    lang: "en",
    title: `1-on-1 SWE & MLE Interview Coaching Programs | ${BRAND}`,
    desc: "Structured 1-on-1 interview prep tracks for North America SWE, MLE & Quant candidates: OA diagnostics, live coding mocks, extensible OOD, System Design, and Behavioral calibration.",
    canonical: "/coaching",
    altEn: "/coaching",
    altZh: "/zh/coaching",
    xDefault: "/coaching",
  })}
  <body>
    ${renderHeader({ isZh: false, active: "coaching", switchHref: "/zh/coaching" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/">Home</a> / <span>Coaching</span></div>
          <h1>1-on-1 Engineering Interview Coaching Programs</h1>
          <p>Calibrated mock loops, algorithm diagnostics, and architecture reviews tailored to your target company and level.</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 01 · OA DIAGNOSTICS</span>
              <h3>Timed OA Pacing &amp; Edge-Case Calibration</h3>
              <p>70-minute CodeSignal GCA, HackerRank, and Codility mock drills. Identify why solutions hit TLE or miss hidden boundary suites and fix your Q1-Q2-Q4-Q3 execution strategy.</p>
            </div>
            <div class="card-foot"><span>Python / C++ / Java / Go</span><a class="link-accent" href="/contact">Book Session →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 02 · LIVE CODING &amp; OOD</span>
              <h3>Phone Screen &amp; Virtual Onsite Mock Loops</h3>
              <p>Realistic 45-60 minute mocks matching Meta (no-run CoderPad), Google (low-hint derivation), Amazon (extensible OOD), or Stripe (multi-stage reconciliation) rubrics.</p>
            </div>
            <div class="card-foot"><span>Includes 4-Axis Written Feedback</span><a class="link-accent" href="/contact">Book Session →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 03 · SYSTEM DESIGN &amp; MLE</span>
              <h3>L4–L6 Distributed Architecture &amp; ML Systems</h3>
              <p>Deep-dive whiteboard sessions covering capacity sizing, H3 geospatial sharding, real-time Flink feature stores, multi-tenant LLM serving, and trade-off defense.</p>
            </div>
            <div class="card-foot"><span>SWE / Backend / MLE / Infra</span><a class="link-accent" href="/contact">Book Session →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 04 · BEHAVIORAL &amp; LP</span>
              <h3>Leadership Principles &amp; Bar Raiser Story Matrix</h3>
              <p>Build 6 non-overlapping, metric-quantified STAR stories that survive 3-layer Bar Raiser and Hiring Manager probing without sounding rehearsed.</p>
            </div>
            <div class="card-foot"><span>Amazon LP / Googleyness / HM</span><a class="link-accent" href="/contact">Book Session →</a></div>
          </article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: false, switchHref: "/zh/coaching" })}`;
  fs.writeFileSync(path.join(ROOT, "coaching.html"), coachingEn, "utf8");

  const coachingZh = `${renderHead({
    lang: "zh-CN",
    title: `1v1 北美技术面试辅导与 Mock 实战方案 | ${BRAND}`,
    desc: "覆盖北美 SWE/MLE/量化岗位的 1v1 面试辅导体系：OA 计时诊断、Coding/OOD 模拟面试、L4–L6 高并发系统设计及行为面试（BQ）故事打磨。",
    canonical: "/zh/coaching",
    altEn: "/coaching",
    altZh: "/zh/coaching",
    xDefault: "/coaching",
  })}
  <body>
    ${renderHeader({ isZh: true, active: "coaching", switchHref: "/coaching" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/zh/">首页</a> / <span>1v1 辅导方案</span></div>
          <h1>1v1 技术面试辅导与全轮次 Mock 训练体系</h1>
          <p>按你的目标公司、岗级与倒计时节奏定制训练方案，直击各轮次真实评分 Rubric。</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 01 · OA 专项诊断</span>
              <h3>CodeSignal / HackerRank 计时冲刺辅导</h3>
              <p>针对 70 分钟四题与量化机考进行限时模拟与代码复盘，系统解决 Q3 矩阵模拟耗时过长、Q4 暴力超时与 64 位整数溢出问题。</p>
            </div>
            <div class="card-foot"><span>支持 C++ / Java / Python / Go</span><a class="link-accent" href="/zh/contact">预约咨询 →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 02 · 电面与 VO 模拟</span>
              <h3>Live Coding 与可扩展 OOD 实战校准</h3>
              <p>严格还原 Meta 禁用运行环境、Google 低提示推导、Amazon 可扩展 OOD 与 Stripe 多阶段对账编程等真实面试场景，逐项输出改进清单。</p>
            </div>
            <div class="card-foot"><span>含 4 维度书面评估报告</span><a class="link-accent" href="/zh/contact">预约咨询 →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 03 · 系统设计与 MLE</span>
              <h3>L4–L6 高并发架构与机器学习系统陪跑</h3>
              <p>聚焦 QPS 容量估算、分片热点治理、实时推荐特征管道、流式大模型推理网关及故障降级权衡，冲击更高定级。</p>
            </div>
            <div class="card-foot"><span>SWE / Backend / MLE / Infra</span><a class="link-accent" href="/zh/contact">预约咨询 →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">TRACK 04 · 行为面试打磨</span>
              <h3>Amazon LP 与 Hiring Manager 深挖演练</h3>
              <p>梳理 6 个互不重叠的量化 STAR 项目切片，确保在 Bar Raiser 与 HM 三层连续追问下清晰展现个人技术主导权。</p>
            </div>
            <div class="card-foot"><span>Amazon LP / HM / Googleyness</span><a class="link-accent" href="/zh/contact">预约咨询 →</a></div>
          </article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: true, switchHref: "/coaching" })}`;
  fs.writeFileSync(path.join(ROOT, "zh", "coaching.html"), coachingZh, "utf8");

  // 3. Mentors Pages (/mentors & /zh/mentors)
  const mentorsEn = `${renderHead({
    lang: "en",
    title: `Engineering Mentors & Rubric Advisors | ${BRAND}`,
    desc: "Meet CSCodePrep senior engineering mentors from North America hyperscalers, AI labs, and quantitative trading firms.",
    canonical: "/mentors",
    altEn: "/mentors",
    altZh: "/zh/mentors",
    xDefault: "/mentors",
  })}
  <body>
    ${renderHeader({ isZh: false, active: "mentors", switchHref: "/zh/mentors" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/">Home</a> / <span>Mentors</span></div>
          <h1>Senior Engineering Mentors &amp; Interview Calibrators</h1>
          <p>Work with active L5–L7 / Staff practitioners experienced across distributed systems, ML infrastructure, and low-latency trading engines.</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-3">
          <article class="card"><div><span class="card-kicker">DISTRIBUTED SYSTEMS · BAY AREA</span><h3>Staff Backend &amp; Search Infra Mentor</h3><p>8+ years in large-scale indexing, consensus, and high-throughput ingestion pipelines. Calibrates Google L4/L5, Uber L5A, and OpenAI-style architecture rounds.</p></div><div class="card-foot"><span>Go / C++ / Java</span><a class="link-accent" href="/contact">Match Mentor →</a></div></article>
          <article class="card"><div><span class="card-kicker">QUANT &amp; TRADING · NEW YORK</span><h3>Low-Latency C++ &amp; Market Data Lead</h3><p>Specializes in order-book microstructure, cache-friendly lock-free designs, and tight HackerRank/CoderPad execution for Citadel, HRT, and Jane Street loops.</p></div><div class="card-foot"><span>C++17/20 / Python</span><a class="link-accent" href="/contact">Match Mentor →</a></div></article>
          <article class="card"><div><span class="card-kicker">ML SYSTEMS · SEATTLE</span><h3>Senior MLE &amp; Recommendation Infra Lead</h3><p>Focuses on real-time Flink feature pipelines, train-serve skew elimination, LLM inference routing, and Amazon Bar Raiser Leadership Principles debriefs.</p></div><div class="card-foot"><span>Python / PyTorch / Scala</span><a class="link-accent" href="/contact">Match Mentor →</a></div></article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: false, switchHref: "/zh/mentors" })}`;
  fs.writeFileSync(path.join(ROOT, "mentors.html"), mentorsEn, "utf8");

  const mentorsZh = `${renderHead({
    lang: "zh-CN",
    title: `资深工程师导师团队与方向覆盖 | ${BRAND}`,
    desc: "了解 CSCodePrep 北美一线资深工程师导师背景：覆盖分布式后台、低延迟量化系统、MLE 推荐架构与大厂 Hiring Committee 校准视角。",
    canonical: "/zh/mentors",
    altEn: "/mentors",
    altZh: "/zh/mentors",
    xDefault: "/mentors",
  })}
  <body>
    ${renderHeader({ isZh: true, active: "mentors", switchHref: "/mentors" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/zh/">首页</a> / <span>导师团队</span></div>
          <h1>北美一线资深工程师与面试校准导师</h1>
          <p>根据你的目标公司、岗级与主力编程语言，匹配真正参与过对应赛道工程落地的实战导师。</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-3">
          <article class="card"><div><span class="card-kicker">分布式架构 · 湾区</span><h3>Staff Backend 与搜索基础设施导师</h3><p>深耕大规模倒排索引、分布式一致性与高并发网关，擅长辅导 Google L4/L5、Uber L5A 与 AI 基础设施架构面试。</p></div><div class="card-foot"><span>Go / C++ / Java</span><a class="link-accent" href="/zh/contact">预约匹配 →</a></div></article>
          <article class="card"><div><span class="card-kicker">量化系统 · 纽约</span><h3>低延迟 C++ 与行情撮合系统导师</h3><p>专注 NBBO 订单簿、内存局部性优化与高约束量化笔试，覆盖 Citadel、HRT、Jane Street 等高频面试题风。</p></div><div class="card-foot"><span>C++17/20 / Python</span><a class="link-accent" href="/zh/contact">预约匹配 →</a></div></article>
          <article class="card"><div><span class="card-kicker">机器学习系统 · 西雅图</span><h3>Senior MLE 与推荐特征架构导师</h3><p>擅长 Flink 实时特征工程、LLM 推理服务调度与 Amazon Bar Raiser LP 行为深挖结构化辅导。</p></div><div class="card-foot"><span>Python / PyTorch / Scala</span><a class="link-accent" href="/zh/contact">预约匹配 →</a></div></article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: true, switchHref: "/mentors" })}`;
  fs.writeFileSync(path.join(ROOT, "zh", "mentors.html"), mentorsZh, "utf8");

  // 4. Contact Pages (/contact & /zh/contact)
  const contactEn = `${renderHead({
    lang: "en",
    title: `Book 1-on-1 Interview Coaching & Contact Advisor | ${BRAND}`,
    desc: `Schedule a 1-on-1 North America SWE/MLE mock interview or OA diagnostic via WeChat QR or email ${EMAIL}.`,
    canonical: "/contact",
    altEn: "/contact",
    altZh: "/zh/contact",
    xDefault: "/contact",
    schemaObj: {
      "@context": "https://schema.org",
      "@type": "ContactPage",
      name: `Contact ${BRAND}`,
      url: `${DOMAIN}/contact`,
      mainEntity: { "@type": "Organization", name: BRAND, email: EMAIL },
    },
  })}
  <body>
    ${renderHeader({ isZh: false, active: "contact", switchHref: "/zh/contact" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/">Home</a> / <span>Contact</span></div>
          <h1>Book a 1-on-1 Coaching or Mock Interview Session</h1>
          <p>Connect directly via WeChat or email with your target company, role level, preferred language, and upcoming timeline.</p>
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
                <p style="margin:0;">Scan with WeChat and include <strong>"Target Company + Role Level + Timeline"</strong> so we can pair you with the right engineering mentor.</p>
              </div>
            </div>
            <div class="card-foot"><span>US PST / EST · UK · APAC</span><a class="link-accent" href="/coaching">View Programs →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">CHANNEL 02 · EMAIL DISPATCH</span>
              <h3>Official Coaching &amp; Scheduling Email</h3>
              <p>Send your target job link, resume (optional), preferred coding language (C++ / Java / Python / Go), and upcoming OA/VO dates.</p>
            </div>
            <div class="card-foot">
              <strong><a href="mailto:${EMAIL}">${EMAIL}</a></strong>
              <button class="btn btn-outline" style="padding:0.42rem 0.85rem;font-size:0.83rem;" type="button" data-copy-val="${EMAIL}">Copy Email</button>
            </div>
          </article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: false, switchHref: "/zh/contact" })}`;
  fs.writeFileSync(path.join(ROOT, "contact.html"), contactEn, "utf8");

  const contactZh = `${renderHead({
    lang: "zh-CN",
    title: `预约 1v1 技术面试模拟与咨询顾问 | ${BRAND}`,
    desc: `通过微信扫码或发送邮件至 ${EMAIL} 联系 CSCodePrep 顾问，预约北美 SWE/MLE/量化岗 1v1 模拟面试与 OA 诊断辅导。`,
    canonical: "/zh/contact",
    altEn: "/contact",
    altZh: "/zh/contact",
    xDefault: "/contact",
    schemaObj: {
      "@context": "https://schema.org",
      "@type": "ContactPage",
      name: `联系 ${BRAND}`,
      url: `${DOMAIN}/zh/contact`,
      mainEntity: { "@type": "Organization", name: BRAND, email: EMAIL },
    },
  })}
  <body>
    ${renderHeader({ isZh: true, active: "contact", switchHref: "/contact" })}
    <main id="content">
      <section class="page-banner">
        <div class="container">
          <div class="breadcrumb"><a href="/zh/">首页</a> / <span>预约与联系</span></div>
          <h1>预约 1v1 模拟面试与 OA / VO 专项辅导</h1>
          <p>直接微信扫码或发送邮件，附上你的目标公司、岗级、主力编程语言与面试日期，我们会尽快为你匹配同方向资深工程师。</p>
        </div>
      </section>
      <section class="section">
        <div class="container grid-2">
          <article class="card" id="wechat">
            <div>
              <span class="card-kicker">CHANNEL 01 · 微信顾问对接</span>
              <h3>微信扫码预约排期（推荐）</h3>
              <div class="qr-box">
                <img src="/static/wechat-qrcode.jpg" alt="CSCodePrep 微信顾问二维码" width="128" height="128" />
                <p style="margin:0;">手机微信扫码添加顾问，备注<strong>「目标公司 + 岗级 + 面试时间」</strong>即可快速确认导师档期。</p>
              </div>
            </div>
            <div class="card-foot"><span>支持北美 PST/EST · 欧洲 · 亚太</span><a class="link-accent" href="/zh/coaching">查看辅导方案 →</a></div>
          </article>
          <article class="card">
            <div>
              <span class="card-kicker">CHANNEL 02 · 官方邮箱预约</span>
              <h3>邮件提交需求与背景资料</h3>
              <p>可附上目标岗位链接（JD）、个人简历（可选）、常用编程栈与期望演练时间，方便导师提前为你准备对应难度题目。</p>
            </div>
            <div class="card-foot">
              <strong><a href="mailto:${EMAIL}">${EMAIL}</a></strong>
              <button class="btn btn-outline" style="padding:0.42rem 0.85rem;font-size:0.83rem;" type="button" data-copy-val="${EMAIL}">一键复制</button>
            </div>
          </article>
        </div>
      </section>
    </main>
    ${renderFooter({ isZh: true, switchHref: "/contact" })}`;
  fs.writeFileSync(path.join(ROOT, "zh", "contact.html"), contactZh, "utf8");
}

function writeFeedsAndGeo(enGuides, zhGuides) {
  const today = "2026-12-09";
  const urls = [
    { loc: `${DOMAIN}/`, lastmod: today, priority: "1.0", changefreq: "weekly" },
    { loc: `${DOMAIN}/coaching`, lastmod: today, priority: "0.9", changefreq: "weekly" },
    { loc: `${DOMAIN}/companies/`, lastmod: today, priority: "0.95", changefreq: "weekly" },
    { loc: `${DOMAIN}/guides/`, lastmod: today, priority: "0.95", changefreq: "weekly" },
    { loc: `${DOMAIN}/mentors`, lastmod: today, priority: "0.8", changefreq: "monthly" },
    { loc: `${DOMAIN}/contact`, lastmod: today, priority: "0.85", changefreq: "monthly" },
    { loc: `${DOMAIN}/zh/`, lastmod: today, priority: "0.9", changefreq: "weekly" },
    { loc: `${DOMAIN}/zh/coaching`, lastmod: today, priority: "0.8", changefreq: "weekly" },
    { loc: `${DOMAIN}/zh/companies/`, lastmod: today, priority: "0.85", changefreq: "weekly" },
    { loc: `${DOMAIN}/zh/guides/`, lastmod: today, priority: "0.85", changefreq: "weekly" },
    { loc: `${DOMAIN}/zh/mentors`, lastmod: today, priority: "0.75", changefreq: "monthly" },
    { loc: `${DOMAIN}/zh/contact`, lastmod: today, priority: "0.8", changefreq: "monthly" },
  ];

  for (const c of COMPANIES_DATA) {
    urls.push({ loc: `${DOMAIN}/companies/${c.slug}/`, lastmod: today, priority: "0.9", changefreq: "weekly" });
    urls.push({ loc: `${DOMAIN}/zh/companies/${c.slug}/`, lastmod: today, priority: "0.85", changefreq: "weekly" });
  }
  for (const g of enGuides) {
    urls.push({ loc: `${DOMAIN}/guides/${g.slug}`, lastmod: g.meta.date || today, priority: "0.9", changefreq: "monthly" });
  }
  for (const g of zhGuides) {
    urls.push({ loc: `${DOMAIN}/zh/guides/${g.slug}`, lastmod: g.meta.date || today, priority: "0.8", changefreq: "monthly" });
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

  const rssItems = enGuides.concat(zhGuides.slice(0, 8)).map((g) => {
    const isZh = zhGuides.includes(g);
    const link = `${DOMAIN}${isZh ? `/zh/guides/${g.slug}` : `/guides/${g.slug}`}`;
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
    <title>${BRAND} — North America SWE &amp; MLE Interview Guides</title>
    <link>${DOMAIN}/</link>
    <atom:link href="${DOMAIN}/sitemap.rss" rel="self" type="application/rss+xml" />
    <description>In-depth OA diagnostics, Virtual Onsite rubrics, OOD patterns, and distributed system design playbooks.</description>
    <language>en-us</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${rssItems.join("\n")}
  </channel>
</rss>\n`;
  fs.writeFileSync(path.join(ROOT, "sitemap.rss"), rssXml, "utf8");

  const llmsTxt = `# ${BRAND} (${DOMAIN})
> 1-on-1 North America SWE, MLE, and Quant technical interview coaching, OA rubric diagnostics, and distributed system design playbooks.

## Core Pages
- [Home](${DOMAIN}/): Overview of 1-on-1 coaching, rubric tracks, and company hubs.
- [Coaching Programs](${DOMAIN}/coaching): OA Diagnostics, VO Live Coding/OOD, System Design/MLE, and Behavioral LP prep.
- [Company Interview Hubs](${DOMAIN}/companies/): Round-by-round breakdown across Amazon, TikTok, Uber, Palantir, Citadel, Google/Meta, OpenAI/Anthropic, and Stripe/Databricks.
- [Contact & Scheduling](${DOMAIN}/contact): Book via WeChat QR or email ${EMAIL}.
- [Chinese Portal](${DOMAIN}/zh/): Simplified Chinese version of all company hubs and guides.

## English Engineering Guides (${enGuides.length})
${enGuides.map((g) => `- [${g.meta.title}](${DOMAIN}/guides/${g.slug}): ${g.meta.summary}`).join("\n")}

## Chinese Engineering Guides (${zhGuides.length})
${zhGuides.map((g) => `- [${g.meta.title}](${DOMAIN}/zh/guides/${g.slug}): ${g.meta.summary}`).join("\n")}
`;
  fs.writeFileSync(path.join(ROOT, "llms.txt"), llmsTxt, "utf8");

  const llmsFull = [
    `# ${BRAND} — Full Engineering & Interview Rubric Corpus`,
    `Source: ${DOMAIN}`,
    `Contact: ${EMAIL}`,
    "",
    ...enGuides.map((g) => `## ${g.meta.title}\nURL: ${DOMAIN}/guides/${g.slug}\nDate: ${g.meta.date}\n\n${g.body}\n`),
    ...zhGuides.map((g) => `## ${g.meta.title}\nURL: ${DOMAIN}/zh/guides/${g.slug}\nDate: ${g.meta.date}\n\n${g.body}\n`),
  ].join("\n---\n");
  fs.writeFileSync(path.join(ROOT, "llms-full.txt"), llmsFull, "utf8");

  return urls.length;
}

function main() {
  const enGuides = loadGuides(EN_CONTENT_DIR);
  const zhGuides = loadGuides(ZH_CONTENT_DIR);

  for (const g of enGuides) renderGuidePage(g, false, enGuides);
  for (const g of zhGuides) renderGuidePage(g, true, zhGuides);

  renderGuidesIndex(false, enGuides);
  renderGuidesIndex(true, zhGuides);

  renderCompanyHubs(false, enGuides, zhGuides);
  renderCompanyHubs(true, enGuides, zhGuides);

  renderCorePages(enGuides, zhGuides);
  const totalUrls = writeFeedsAndGeo(enGuides, zhGuides);

  console.log(`Built CSCodePrep successfully: ${enGuides.length} EN guides, ${zhGuides.length} ZH guides, ${totalUrls} total sitemap URLs.`);
}

main();
