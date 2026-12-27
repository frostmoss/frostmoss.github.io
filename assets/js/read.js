(function () {
  // Apply saved theme & font scale from homepage sidebar preferences
  try {
    const prefs = JSON.parse(localStorage.getItem("frostmoss_prefs_v2") || "null");
    if (prefs) {
      if (prefs.theme) document.documentElement.setAttribute("data-theme", prefs.theme);
      if (prefs.fontScale) document.documentElement.setAttribute("data-font-scale", prefs.fontScale);
    }
  } catch {
    // ignore
  }

  const data = window.FROSTMOSS_DATA;
  const root = document.getElementById("read-root");
  if (!data || !root) return;

  const esc = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  const articles = data.articles || [];
  let idx = articles.findIndex((a) => a.id === id);
  if (idx === -1) idx = 0;
  const item = articles[idx];

  if (!item) {
    root.innerHTML = `<p>未找到对应内容。<a href="index.html">返回首页</a></p>`;
    return;
  }

  const catLabel = (data.categoryLabels && data.categoryLabels[item.category]) || item.category;
  const isShelfReview = item.inJournal === false;
  const parentHref = isShelfReview
    ? "index.html#shelf"
    : `index.html#archive-${encodeURIComponent(item.category)}`;
  const parentLabel = isShelfReview ? "书影音与二次元" : catLabel;

  document.title = `${item.title} · All about Frostmoss`;

  let bodyHtml = "";
  if (item.category === "ai" && Array.isArray(item.turns)) {
    bodyHtml = `
      <div class="article-body no-indent">
        ${item.intro ? `<p class="epigraph">${esc(item.intro)}</p>` : ""}
        <div class="dialogue-transcript">
          ${item.turns
            .map(
              (turn, i) => `
            <div class="turn-block ${turn.role === "user" ? "role-user" : "role-ai"}">
              <div class="turn-speaker">
                <span>${esc(turn.speaker)}</span>
                <span class="turn-index">#${String(i + 1).padStart(2, "0")}</span>
              </div>
              <div class="turn-text">
                ${turn.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
              </div>
            </div>`
            )
            .join("")}
        </div>
        ${item.signoff ? `<p class="article-signoff">${esc(item.signoff)}</p>` : ""}
      </div>
    `;
  } else {
    bodyHtml = `
      <div class="article-body ${item.noIndent ? "no-indent" : ""}">
        ${item.html || ""}
      </div>
    `;
  }

  const peerList = isShelfReview
    ? articles.filter((a) => a.inJournal === false)
    : articles.filter((a) => a.inJournal !== false);
  const peerIdx = peerList.findIndex((a) => a.id === item.id);
  const prev = peerIdx > 0 ? peerList[peerIdx - 1] : null;
  const next = peerIdx >= 0 && peerIdx < peerList.length - 1 ? peerList[peerIdx + 1] : null;

  root.innerHTML = `
    <nav class="breadcrumbs" aria-label="上级目录">
      <a href="index.html">All about Frostmoss</a>
      <span>/</span>
      <a href="${parentHref}">${esc(parentLabel)}</a>
      <span>/</span>
      <span>${esc(item.title)}</span>
    </nav>

    <header class="article-header">
      <p class="article-kicker">${esc(catLabel)}${item.modelLabel ? ` · ${esc(item.modelLabel)}` : ""}</p>
      <h1 class="article-title">${esc(item.title)}</h1>
      <div class="article-meta">
        <span>${esc(item.date)}</span>
        ${item.location ? `<span>${esc(item.location)}</span>` : ""}
        ${item.readTime ? `<span>${esc(item.readTime)}</span>` : ""}
      </div>
      ${
        item.tags && item.tags.length
          ? `<div class="article-tags">${item.tags.map((t) => `<span class="article-tag"># ${esc(t)}</span>`).join("")}</div>`
          : ""
      }
    </header>

    ${bodyHtml}

    <nav class="article-nav" aria-label="上下篇">
      ${
        prev
          ? `<a class="article-nav-link prev" href="read.html?id=${encodeURIComponent(prev.id)}">
              <span>← 上一篇</span>
              <strong>${esc(prev.title)}</strong>
            </a>`
          : `<span></span>`
      }
      ${
        next
          ? `<a class="article-nav-link next" href="read.html?id=${encodeURIComponent(next.id)}">
              <span>下一篇 →</span>
              <strong>${esc(next.title)}</strong>
            </a>`
          : `<span></span>`
      }
    </nav>
  `;
})();
