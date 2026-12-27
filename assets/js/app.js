(function () {
  const data = window.FROSTMOSS_DATA;
  if (!data) return;

  const PREF_KEY = "frostmoss_prefs_v2";
  const SHELF_KEY = "frostmoss_imported_shelf_v2";

  const esc = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const safeUrl = (url) => {
    const s = String(url || "").trim();
    if (/^(https?:\/\/|assets\/)/i.test(s)) return s;
    return "";
  };

  // ==================== Preferences (Theme / Font / Cover) ====================
  const defaultPrefs = {
    theme: "ether",
    fontScale: "normal",
    showCover: true,
    coverHeight: "standard",
  };

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREF_KEY) || "null");
      return Object.assign({}, defaultPrefs, saved || {});
    } catch {
      return Object.assign({}, defaultPrefs);
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }

  const prefs = loadPrefs();
  const rootEl = document.documentElement;
  const heroEl = document.getElementById("hero-banner");

  function applyPrefs() {
    rootEl.setAttribute("data-theme", prefs.theme);
    rootEl.setAttribute("data-font-scale", prefs.fontScale);

    if (heroEl) {
      heroEl.classList.toggle("is-hidden", !prefs.showCover);
      heroEl.classList.toggle("compact", prefs.coverHeight === "compact");
    }

    document.querySelectorAll("[data-theme-btn]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.themeBtn === prefs.theme));
    });
    document.querySelectorAll("[data-font-btn]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.fontBtn === prefs.fontScale));
    });
    document.querySelectorAll("[data-cover-height]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.coverHeight === prefs.coverHeight));
    });
    const coverToggle = document.getElementById("toggle-cover");
    if (coverToggle) {
      coverToggle.setAttribute("aria-checked", String(Boolean(prefs.showCover)));
    }
  }

  document.querySelectorAll("[data-theme-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      prefs.theme = btn.dataset.themeBtn;
      savePrefs(prefs);
      applyPrefs();
    });
  });

  document.querySelectorAll("[data-font-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      prefs.fontScale = btn.dataset.fontBtn;
      savePrefs(prefs);
      applyPrefs();
    });
  });

  document.querySelectorAll("[data-cover-height]").forEach((btn) => {
    btn.addEventListener("click", () => {
      prefs.coverHeight = btn.dataset.coverHeight;
      savePrefs(prefs);
      applyPrefs();
    });
  });

  const coverToggleBtn = document.getElementById("toggle-cover");
  if (coverToggleBtn) {
    coverToggleBtn.addEventListener("click", () => {
      prefs.showCover = !prefs.showCover;
      savePrefs(prefs);
      applyPrefs();
    });
  }

  applyPrefs();

  // ==================== Mobile Sidebar Drawer ====================
  const sidebar = document.getElementById("sidebar");
  const drawerBackdrop = document.getElementById("drawer-backdrop");
  const openDrawerBtn = document.getElementById("open-drawer");
  const closeDrawerBtn = document.getElementById("close-drawer");

  function setDrawer(open) {
    if (!sidebar || !drawerBackdrop) return;
    sidebar.classList.toggle("open", open);
    drawerBackdrop.classList.toggle("open", open);
  }

  if (openDrawerBtn) openDrawerBtn.addEventListener("click", () => setDrawer(true));
  if (closeDrawerBtn) closeDrawerBtn.addEventListener("click", () => setDrawer(false));
  if (drawerBackdrop) drawerBackdrop.addEventListener("click", () => setDrawer(false));

  // ==================== Hydrate Profile in Sidebar ====================
  const p = data.profile;
  const profileTitleEl = document.getElementById("side-profile-title");
  const profileSubEl = document.getElementById("side-profile-sub");
  const profileBioEl = document.getElementById("side-profile-bio");
  const githubLinkEl = document.getElementById("side-github-link");
  if (profileTitleEl) profileTitleEl.textContent = p.title;
  if (profileSubEl) {
    profileSubEl.textContent = p.subtitle || "";
    profileSubEl.style.display = p.subtitle ? "" : "none";
  }
  if (profileBioEl) profileBioEl.textContent = p.bio;
  if (githubLinkEl && safeUrl(p.githubUrl)) githubLinkEl.href = p.githubUrl;

  // ==================== View Switcher (Left Sidebar) ====================
  const viewBtns = document.querySelectorAll("[data-view]");
  const secArchive = document.getElementById("archive");
  const secTraining = document.getElementById("training");
  const secLife = document.getElementById("life");
  const secShelf = document.getElementById("shelf");

  function setView(view) {
    const valid = ["all", "archive", "training", "life", "shelf"];
    const next = valid.includes(view) ? view : "all";
    viewBtns.forEach((btn) => {
      btn.setAttribute("aria-current", String(btn.dataset.view === next));
    });
    if (secArchive) secArchive.classList.toggle("is-hidden", next !== "all" && next !== "archive");
    if (secTraining) secTraining.classList.toggle("is-hidden", next !== "all" && next !== "training");
    if (secLife) secLife.classList.toggle("is-hidden", next !== "all" && next !== "life");
    if (secShelf) secShelf.classList.toggle("is-hidden", next !== "all" && next !== "shelf");
    setDrawer(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  viewBtns.forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  // ==================== Personal Journal (No Books/Movies Overlap) ====================
  const journalArticles = (data.articles || []).filter((a) => a.inJournal !== false);
  const archiveList = document.getElementById("archive-list");
  const archiveFilters = document.querySelectorAll("#archive-filters .filter-tab");
  const categoryLabels = data.categoryLabels || {};

  const countArchiveEl = document.getElementById("count-archive");
  const countTrainingEl = document.getElementById("count-training");
  const countLifeEl = document.getElementById("count-life");
  const countShelfEl = document.getElementById("count-shelf");
  let currentArchiveFilter = "all";
  let currentLifeFilter = "all";
  let adminMode = false;

  function getJournalArticles() {
    return (data.articles || []).filter((a) => a.inJournal !== false);
  }

  function refreshCounts() {
    if (countArchiveEl) countArchiveEl.textContent = String(getJournalArticles().length);
    if (countTrainingEl && window.FROSTMOSS_TRAINING && Array.isArray(window.FROSTMOSS_TRAINING.activities)) {
      countTrainingEl.textContent = String(window.FROSTMOSS_TRAINING.activities.length);
    }
    if (countLifeEl) countLifeEl.textContent = String((data.lifeLogs || []).length);
    if (countShelfEl) countShelfEl.textContent = String(activeShelfState.items.length);
  }

  function renderArchive(filter) {
    currentArchiveFilter = filter;
    if (!archiveList) return;
    const journalArticles = getJournalArticles();
    const list =
      filter === "all"
        ? journalArticles
        : journalArticles.filter((a) => a.category === filter);

    if (!list.length) {
      archiveList.innerHTML = `<div class="empty-state">这一分类下暂时还没有公开札记。</div>`;
      return;
    }

    archiveList.innerHTML = list
      .map(
        (item) => `
      <a class="archive-row" href="read.html?id=${encodeURIComponent(item.id)}">
        <span class="archive-cat">${esc(categoryLabels[item.category] || item.category)}</span>
        <div class="archive-main">
          <h3 class="archive-title">${esc(item.title)}</h3>
          <p class="archive-excerpt">${esc(item.excerpt)}</p>
        </div>
        <span class="archive-date">${esc(item.date)}</span>
        ${
          adminMode
            ? `<button class="admin-del-btn" type="button" data-del-kind="article" data-del-id="${esc(item.id)}">删除</button>`
            : `<span class="archive-arrow" aria-hidden="true">→</span>`
        }
      </a>`
      )
      .join("");

    archiveList.querySelectorAll("[data-del-kind='article']").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (window.FROSTMOSS_ADMIN) {
          window.FROSTMOSS_ADMIN.deleteItem("article", btn.dataset.delId);
        }
      });
    });
  }

  function setArchiveFilter(filter) {
    const valid = ["all", "study", "essays", "ai"];
    const next = valid.includes(filter) ? filter : "all";
    archiveFilters.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.filter === next));
    });
    renderArchive(next);
  }

  archiveFilters.forEach((btn) => {
    btn.addEventListener("click", () => setArchiveFilter(btn.dataset.filter));
  });

  if (window.location.hash && window.location.hash.startsWith("#archive-")) {
    const cat = window.location.hash.replace("#archive-", "");
    setArchiveFilter(cat);
  } else {
    renderArchive("all");
  }

  // ==================== Life Log & Clean Lightbox ====================
  const lifeGrid = document.getElementById("life-grid");
  const lifeFilters = document.querySelectorAll("#life-filters .filter-tab");
  const lightboxDialog = document.getElementById("lightbox-dialog");
  const lightboxContent = document.getElementById("lightbox-content");

  function renderLifeLogs(type) {
    currentLifeFilter = type;
    if (!lifeGrid) return;
    const list =
      type === "all"
        ? data.lifeLogs || []
        : (data.lifeLogs || []).filter((l) => l.type === type);

    lifeGrid.innerHTML = list
      .map((item) => {
        const isVideo = item.type === "video";
        const badge = isVideo ? "VIDEO" : "PHOTO";
        const mediaHtml = item.image
          ? `<img src="${esc(item.image)}" alt="${esc(item.title)}" loading="lazy" />`
          : `<div class="life-poster ${esc(item.tone || "tone-track")}">
              <div class="life-poster-big">${esc(item.posterText || item.title)}</div>
              <div class="life-poster-sub">${esc(item.posterSub || item.location)}</div>
            </div>`;
        return `
        <button class="life-card" type="button" data-life-id="${esc(item.id)}">
          <div class="life-media">
            <span class="media-badge">${badge}</span>
            ${
              adminMode
                ? `<span class="admin-del-btn card-del" role="button" tabindex="0" data-del-kind="life" data-del-id="${esc(item.id)}">删除</span>`
                : ""
            }
            ${isVideo && !adminMode ? `<span class="play-indicator" aria-hidden="true">▶</span>` : ""}
            ${mediaHtml}
          </div>
          <div class="life-body">
            <div class="life-meta">
              <span>${esc(item.date)}</span>
              <span>${esc(item.location)}</span>
            </div>
            <h3>${esc(item.title)}</h3>
            <p>${esc(item.caption)}</p>
          </div>
        </button>`;
      })
      .join("");

    lifeGrid.querySelectorAll("[data-del-kind='life']").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (window.FROSTMOSS_ADMIN) {
          window.FROSTMOSS_ADMIN.deleteItem("life", btn.dataset.delId);
        }
      });
    });

    lifeGrid.querySelectorAll("[data-life-id]").forEach((card) => {
      card.addEventListener("click", () => {
        const found = (data.lifeLogs || []).find((x) => x.id === card.dataset.lifeId);
        if (found) openLightbox(found);
      });
    });
  }

  function openLightbox(item) {
    if (!lightboxDialog || !lightboxContent) return;
    let stageHtml = "";
    if (item.type === "video" && safeUrl(item.videoUrl)) {
      const posterAttr = item.image ? ` poster="${esc(item.image)}"` : "";
      stageHtml = `<video src="${esc(item.videoUrl)}"${posterAttr} controls playsinline preload="metadata"></video>`;
    } else if (item.type === "video" && safeUrl(item.embedUrl)) {
      stageHtml = `<iframe src="${esc(item.embedUrl)}" title="${esc(item.title)}" style="width:100%;aspect-ratio:16/9;border:0;display:block;" scrolling="no" frameborder="0" allowfullscreen></iframe>`;
    } else if (item.image) {
      stageHtml = `<img src="${esc(item.image)}" alt="${esc(item.title)}" />`;
    } else {
      stageHtml = `
        <div class="lightbox-poster life-poster ${esc(item.tone || "tone-track")}">
          <div class="life-poster-big">${esc(item.posterText || item.title)}</div>
          <div class="life-poster-sub">${esc(item.location)} · ${esc(item.date)}</div>
        </div>`;
    }

    lightboxContent.innerHTML = `
      <p class="modal-kicker">${item.type === "video" ? "VIDEO" : "PHOTO"} · ${esc(item.date)}</p>
      <h2 id="lightbox-title">${esc(item.title)}</h2>
      <div class="lightbox-stage">${stageHtml}</div>
      <p>${esc(item.caption)}</p>
      ${
        item.relatedArticleId
          ? `<p style="margin-top:12px;"><a class="shelf-link" href="read.html?id=${encodeURIComponent(item.relatedArticleId)}">阅读关联随笔 →</a></p>`
          : ""
      }
      ${
        safeUrl(item.externalUrl)
          ? `<p style="margin-top:10px;"><a class="shelf-link" href="${esc(item.externalUrl)}" target="_blank" rel="noopener noreferrer">在原站打开视频 ↗</a></p>`
          : ""
      }
    `;
    if (typeof lightboxDialog.showModal === "function") {
      lightboxDialog.showModal();
    } else {
      lightboxDialog.setAttribute("open", "");
    }
  }

  lifeFilters.forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.life;
      lifeFilters.forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.life === type))
      );
      renderLifeLogs(type);
    });
  });

  renderLifeLogs("all");

  // ==================== Cultural Shelf + Bangumi / Douban Import ====================
  const shelfGrid = document.getElementById("shelf-grid");
  const shelfFilters = document.querySelectorAll("#shelf-filters .filter-tab");
  const shelfSourceText = document.getElementById("shelf-source-text");
  const shelfTypeLabels = {
    book: "书籍",
    movie: "电影",
    anime: "番剧 / Galgame",
  };

  let currentShelfFilter = "all";

  function loadActiveShelf() {
    try {
      const raw = localStorage.getItem(SHELF_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return { items: parsed, sourceLabel: "已从本地导入缓存加载" };
        }
      }
    } catch {
      // ignore
    }

    if (Array.isArray(window.FROSTMOSS_IMPORTED_SHELF) && window.FROSTMOSS_IMPORTED_SHELF.length > 0) {
      return { items: window.FROSTMOSS_IMPORTED_SHELF, sourceLabel: "已加载 imported-shelf.js 同步条目" };
    }

    return { items: data.shelf || [], sourceLabel: "默认精选清单（支持同步 Bangumi / 豆瓣）" };
  }

  let activeShelfState = loadActiveShelf();

  function saveImportedShelf(items, label) {
    activeShelfState = { items, sourceLabel: label };
    try {
      localStorage.setItem(SHELF_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
    renderShelf(currentShelfFilter);
  }

  function renderShelf(type) {
    currentShelfFilter = type;
    if (countShelfEl) countShelfEl.textContent = String(activeShelfState.items.length);
    if (shelfSourceText) {
      shelfSourceText.textContent = `${activeShelfState.sourceLabel} · 共 ${activeShelfState.items.length} 条`;
    }
    if (!shelfGrid) return;

    const list = activeShelfState.items
      .map((item, rawIdx) => ({ item, rawIdx }))
      .filter(({ item }) => type === "all" || item.type === type);

    if (!list.length) {
      shelfGrid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">当前分类下暂无条目。</div>`;
      return;
    }

    shelfGrid.innerHTML = list
      .map(({ item, rawIdx }) => {
        const coverUrl = safeUrl(item.cover);
        const extUrl = safeUrl(item.externalUrl);
        const hasImg = Boolean(coverUrl);
        const coverStyle = hasImg
          ? ""
          : `style="background: ${esc(item.gradient || "linear-gradient(135deg, #0d3b52 0%, #21738f 100%)")}"`;

        return `
      <article class="shelf-card">
        <div class="shelf-cover ${hasImg ? "has-img" : ""}" ${coverStyle}>
          ${
            hasImg
              ? `<img class="shelf-cover-img" src="${esc(coverUrl)}" alt="${esc(item.title)}" referrerpolicy="no-referrer" loading="lazy" />`
              : ""
          }
          <div class="shelf-cover-top">
            <span>${esc(shelfTypeLabels[item.type] || item.type)}</span>
            <span>${esc(item.rating || "未评分")}</span>
          </div>
          <div class="shelf-cover-title">${esc(item.title)}</div>
        </div>
        <div class="shelf-body">
          <div class="shelf-sub">
            <span>${esc(item.creator || item.source || "")}</span>
            <span class="shelf-badge">${esc(item.status || "已收藏")}</span>
          </div>
          <p class="shelf-note">${esc(item.note || "")}</p>
          <div class="shelf-actions">
            ${
              item.articleId
                ? `<a class="shelf-link" href="read.html?id=${encodeURIComponent(item.articleId)}">${esc(item.articleLabel || "阅读长评")} →</a>`
                : ""
            }
            ${
              extUrl
                ? `<a class="shelf-link" href="${esc(extUrl)}" target="_blank" rel="noopener noreferrer">${esc(item.source || "条目详情")} ↗</a>`
                : ""
            }
            ${
              adminMode
                ? `<button class="admin-del-btn shelf-del" type="button" data-del-kind="shelf" data-del-id="${rawIdx}">删除</button>`
                : ""
            }
          </div>
        </div>
      </article>`;
      })
      .join("");

    shelfGrid.querySelectorAll("[data-del-kind='shelf']").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (window.FROSTMOSS_ADMIN) {
          window.FROSTMOSS_ADMIN.deleteItem("shelf", btn.dataset.delId);
        }
      });
    });
  }

  shelfFilters.forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.shelf;
      shelfFilters.forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.shelf === type))
      );
      renderShelf(type);
    });
  });

  renderShelf("all");

  // ==================== Import Modal (Bangumi API v0 + Douban CSV/JSON) ====================
  const importDialog = document.getElementById("import-dialog");
  const openImportBtn = document.getElementById("open-import");
  const importTabs = document.querySelectorAll("[data-import-tab]");
  const paneBgm = document.getElementById("import-pane-bgm");
  const paneDouban = document.getElementById("import-pane-douban");
  const bgmUserInput = document.getElementById("bgm-username");
  const bgmLimitInput = document.getElementById("bgm-limit");
  const bgmFetchBtn = document.getElementById("bgm-fetch-btn");
  const doubanFileInput = document.getElementById("douban-file-input");
  const doubanImportBtn = document.getElementById("douban-import-btn");
  const importStatus = document.getElementById("import-status");
  const downloadImportedBtn = document.getElementById("download-imported-btn");
  const resetShelfBtn = document.getElementById("reset-shelf-btn");

  if (bgmUserInput && p.bangumiUsername) {
    bgmUserInput.value = p.bangumiUsername;
  }

  function setStatus(msg, isError) {
    if (!importStatus) return;
    importStatus.textContent = msg;
    importStatus.classList.toggle("is-error", Boolean(isError));
  }

  if (openImportBtn && importDialog) {
    openImportBtn.addEventListener("click", () => {
      setStatus("");
      if (typeof importDialog.showModal === "function") {
        importDialog.showModal();
      } else {
        importDialog.setAttribute("open", "");
      }
    });
  }

  importTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.importTab;
      importTabs.forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      if (paneBgm) paneBgm.classList.toggle("is-hidden", target !== "bgm");
      if (paneDouban) paneDouban.classList.toggle("is-hidden", target !== "douban");
      setStatus("");
    });
  });

  const BGM_TYPE_MAP = { 1: "book", 2: "anime", 4: "anime", 6: "movie" };
  const BGM_STATUS_MAP = { 1: "想看", 2: "看过", 3: "在看", 4: "搁置", 5: "抛弃" };
  const GRADIENTS = {
    book: "linear-gradient(135deg, #1b3a4b 0%, #2b5c6e 100%)",
    movie: "linear-gradient(135deg, #0d3b52 0%, #21738f 100%)",
    anime: "linear-gradient(135deg, #0b4a69 0%, #2b8fb3 100%)",
  };

  if (bgmFetchBtn) {
    bgmFetchBtn.addEventListener("click", async () => {
      const username = (bgmUserInput && bgmUserInput.value.trim()) || "";
      if (!username) {
        setStatus("请输入你的 Bangumi 用户名或 UID。", true);
        return;
      }
      const checkedTypes = Array.from(
        document.querySelectorAll('input[name="bgm-type"]:checked')
      ).map((el) => Number(el.value));
      if (!checkedTypes.length) {
        setStatus("请至少勾选一种 Bangumi 条目类型。", true);
        return;
      }
      const limit = Math.max(1, Math.min(50, Number(bgmLimitInput && bgmLimitInput.value) || 20));

      bgmFetchBtn.disabled = true;
      setStatus(`正在拉取 Bangumi 用户「${username}」的收藏……`, false);

      try {
        const collected = [];
        for (const sType of checkedTypes) {
          const url = `https://api.bgm.tv/v0/users/${encodeURIComponent(username)}/collections?subject_type=${sType}&limit=${limit}&offset=0`;
          const resp = await fetch(url, { headers: { Accept: "application/json" } });
          if (!resp.ok) {
            throw new Error(`Bangumi API 返回 HTTP ${resp.status}`);
          }
          const json = await resp.json();
          for (const row of json.data || []) {
            const subj = row.subject || {};
            const subjId = row.subject_id || subj.id;
            const mediaType = BGM_TYPE_MAP[row.subject_type || sType] || "anime";
            let status = BGM_STATUS_MAP[row.type] || "已收藏";
            if (mediaType === "book") status = status.replace("看", "读");
            else if ((row.subject_type || sType) === 4) status = status.replace("看", "玩");
            const imgs = subj.images || {};
            const cover = imgs.common || imgs.medium || imgs.large || "";
            const title = (subj.name_cn || subj.name || "未命名条目").trim();
            const comment = (row.comment || "").trim();
            const summary = (subj.short_summary || subj.summary || "").trim();
            collected.push({
              type: mediaType,
              title,
              creator: (subj.date || "Bangumi").trim(),
              rating: row.rate ? `${row.rate} / 10` : "未评分",
              status,
              cover,
              gradient: GRADIENTS[mediaType] || GRADIENTS.anime,
              note: comment || (summary.length > 90 ? `${summary.slice(0, 90)}…` : summary) || "来自 Bangumi 收藏记录。",
              externalUrl: subjId ? `https://bgm.tv/subject/${subjId}` : "",
              source: "Bangumi",
            });
          }
        }
        if (!collected.length) {
          setStatus("未获取到公开收藏条目，请确认用户名是否正确或收藏是否设为公开。", true);
        } else {
          saveImportedShelf(collected, `已从 Bangumi（${username}）同步`);
          setStatus(`同步成功！共导入 ${collected.length} 条记录。可点击下方按钮下载 imported-shelf.js 永久保存。`, false);
        }
      } catch (err) {
        setStatus(`拉取失败：${err.message || err}（如浏览器受跨域限制，可使用本地同步脚本 scripts/sync_media.py）`, true);
      } finally {
        bgmFetchBtn.disabled = false;
      }
    });
  }

  // RFC-4180 CSV parser (handles quoted commas, newlines, UTF-8 BOM)
  function parseCSV(text) {
    const clean = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    if (rows.length < 2) return [];
    const headers = rows[0].map((h) => h.trim());
    return rows
      .slice(1)
      .filter((r) => r.some((cell) => cell.trim() !== ""))
      .map((r) => {
        const obj = {};
        headers.forEach((h, idx) => {
          obj[h] = (r[idx] || "").trim();
        });
        return obj;
      });
  }

  function pickField(obj, keys) {
    const lowerMap = {};
    Object.keys(obj).forEach((k) => {
      lowerMap[k.trim().toLowerCase()] = obj[k];
    });
    for (const k of keys) {
      if (obj[k] !== undefined && String(obj[k]).trim() !== "") return String(obj[k]).trim();
      const lk = k.toLowerCase();
      if (lowerMap[lk] !== undefined && String(lowerMap[lk]).trim() !== "") return String(lowerMap[lk]).trim();
    }
    return "";
  }

  function normalizeDoubanType(raw) {
    const s = String(raw || "").toLowerCase();
    if (/book|书|读/.test(s)) return "book";
    if (/game|anime|动画|番|游戏|二次元/.test(s)) return "anime";
    return "movie";
  }

  function normalizeDoubanRating(raw) {
    const s = String(raw || "").trim();
    if (!s) return "未评分";
    const num = Number(s);
    if (!Number.isNaN(num) && num > 0) {
      return num <= 5 ? `${(num * 2).toFixed(1)} / 10` : `${num} / 10`;
    }
    return s;
  }

  if (doubanImportBtn && doubanFileInput) {
    doubanImportBtn.addEventListener("click", async () => {
      const file = doubanFileInput.files && doubanFileInput.files[0];
      if (!file) {
        setStatus("请先选择一个豆瓣导出的 CSV 或 JSON 文件。", true);
        return;
      }
      try {
        const text = await file.text();
        let rows = [];
        if (file.name.toLowerCase().endsWith(".json")) {
          const parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
          rows = Array.isArray(parsed) ? parsed : parsed.data || parsed.items || [];
        } else {
          rows = parseCSV(text);
        }
        const items = rows
          .map((row) => {
            const title = pickField(row, ["标题", "书名", "片名", "名称", "title", "name"]);
            if (!title) return null;
            const mediaType = normalizeDoubanType(
              pickField(row, ["类型", "分类", "category", "type", "subject_type"])
            );
            return {
              type: mediaType,
              title,
              creator: pickField(row, ["作者", "导演", "创作者", "简介", "creator", "author", "date"]) || "豆瓣",
              rating: normalizeDoubanRating(
                pickField(row, ["我的评分", "评分", "个人评分", "rating", "score", "star"])
              ),
              status: pickField(row, ["状态", "标记", "收藏状态", "status"]) || (mediaType === "book" ? "已读" : "已看"),
              cover: pickField(row, ["封面", "封面链接", "图片", "cover", "image", "pic"]),
              gradient: GRADIENTS[mediaType] || GRADIENTS.movie,
              note: pickField(row, ["短评", "评论", "评价", "备注", "comment", "note"]) || "来自豆瓣导出记录。",
              externalUrl: pickField(row, ["链接", "条目链接", "地址", "url", "link"]),
              source: "豆瓣",
            };
          })
          .filter(Boolean);

        if (!items.length) {
          setStatus("未能从文件中解析出有效条目，请检查表头格式（参见 README）。", true);
          return;
        }
        saveImportedShelf(items, `已从豆瓣文件（${file.name}）导入`);
        setStatus(`导入成功！共解析 ${items.length} 条记录。可点击下方按钮下载 imported-shelf.js 永久保存。`, false);
      } catch (err) {
        setStatus(`文件解析失败：${err.message || err}`, true);
      }
    });
  }

  if (downloadImportedBtn) {
    downloadImportedBtn.addEventListener("click", () => {
      const payload = `// Generated by All about Frostmoss\nwindow.FROSTMOSS_IMPORTED_SHELF = ${JSON.stringify(activeShelfState.items, null, 2)};\n`;
      const blob = new Blob([payload], { type: "application/javascript;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "imported-shelf.js";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus("已下载 imported-shelf.js，替换 data/imported-shelf.js 并推送到 GitHub 即可永久生效。", false);
    });
  }

  if (resetShelfBtn) {
    resetShelfBtn.addEventListener("click", () => {
      try {
        localStorage.removeItem(SHELF_KEY);
      } catch {
        // ignore
      }
      activeShelfState =
        Array.isArray(window.FROSTMOSS_IMPORTED_SHELF) && window.FROSTMOSS_IMPORTED_SHELF.length > 0
          ? { items: window.FROSTMOSS_IMPORTED_SHELF, sourceLabel: "已加载 imported-shelf.js 同步条目" }
          : { items: data.shelf || [], sourceLabel: "默认精选清单（支持同步 Bangumi / 豆瓣）" };
      renderShelf(currentShelfFilter);
      setStatus("已恢复默认显示。", false);
    });
  }

  // ==================== About Dialog ====================
  const aboutDialog = document.getElementById("about-dialog");
  const aboutContent = document.getElementById("about-content");
  if (aboutContent && data.about) {
    const ab = data.about;
    const holder = document.createElement("div");
    holder.innerHTML = `
      <p class="modal-kicker">${esc(ab.kicker)}</p>
      <h2 id="about-title">${esc(ab.heading)}</h2>
      ${ab.paragraphs.map((text) => `<p>${esc(text)}</p>`).join("")}
      <div class="about-stats">
        ${ab.stats
          .map(
            (s) => `
          <div class="about-stat">
            <strong>${esc(s.value)}</strong>
            <span>${esc(s.label)}</span>
          </div>`
          )
          .join("")}
      </div>
    `;
    aboutContent.appendChild(holder);
  }

  const openAboutBtn = document.getElementById("open-about-side");
  if (openAboutBtn && aboutDialog) {
    openAboutBtn.addEventListener("click", () => {
      setDrawer(false);
      if (typeof aboutDialog.showModal === "function") {
        aboutDialog.showModal();
      } else {
        aboutDialog.setAttribute("open", "");
      }
    });
  }

  // ==================== Close Handlers ====================
  document.querySelectorAll("dialog.modal-dialog").forEach((dlg) => {
    dlg.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const video = dlg.querySelector("video");
        if (video) video.pause();
        dlg.close();
      });
    });
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) {
        const video = dlg.querySelector("video");
        if (video) video.pause();
        dlg.close();
      }
    });
      dlg.addEventListener("close", () => {
      const video = dlg.querySelector("video");
      if (video) video.pause();
    });
  });

  // Expose state hooks for assets/js/admin.js & training.js
  window.FROSTMOSS_APP = {
    getData: () => data,
    getJournalArticles,
    getActiveShelf: () => activeShelfState,
    setActiveShelf: (items, label) => saveImportedShelf(items, label),
    refreshCounts,
    rerenderAll: () => {
      renderArchive(currentArchiveFilter);
      renderLifeLogs(currentLifeFilter);
      renderShelf(currentShelfFilter);
      refreshCounts();
    },
    isAdminMode: () => adminMode,
    setAdminMode: (flag) => {
      adminMode = Boolean(flag);
      document.body.classList.toggle("is-admin", adminMode);
      window.FROSTMOSS_APP.rerenderAll();
    },
  };
  refreshCounts();
})();
