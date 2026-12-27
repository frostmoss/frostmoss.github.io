(function () {
  const GH_CONFIG_KEY = "frostmoss_gh_config_v1";
  const LOCAL_DRAFT_KEY = "frostmoss_local_data_v1";

  const app = window.FROSTMOSS_APP;
  if (!app) return;

  const esc = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  // ==================== UTF-8 Safe Base64 ====================
  function utf8ToBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    const clean = String(b64 || "").replace(/\s+/g, "");
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  // ==================== Toast ====================
  let toastTimer = null;
  function showToast(msg, isError) {
    const el = document.getElementById("admin-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("is-error", Boolean(isError));
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-visible"), 4200);
  }

  // ==================== GitHub Config (localStorage ONLY) ====================
  function loadGhConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(GH_CONFIG_KEY) || "null");
      if (saved && typeof saved === "object") {
        return {
          owner: String(saved.owner || "").trim(),
          repo: String(saved.repo || "").trim(),
          branch: String(saved.branch || "main").trim() || "main",
          token: String(saved.token || "").trim(),
        };
      }
    } catch {
      // ignore
    }
    return { owner: "", repo: "", branch: "main", token: "" };
  }

  function saveGhConfig(cfg) {
    try {
      localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(cfg));
    } catch {
      // ignore
    }
  }

  function isGhReady(cfg) {
    return Boolean(cfg && cfg.owner && cfg.repo && cfg.token);
  }

  // ==================== Local Draft Persistence (Preview Mode) ====================
  function saveLocalDraft() {
    try {
      localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify(app.getData()));
    } catch {
      // ignore quota errors
    }
  }

  // Restore local draft on page load only when GitHub is not configured
  (function restoreLocalDraft() {
    try {
      const cfg = loadGhConfig();
      if (isGhReady(cfg)) return;
      const raw = localStorage.getItem(LOCAL_DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.articles) && Array.isArray(parsed.lifeLogs)) {
          Object.assign(window.FROSTMOSS_DATA, parsed);
          app.rerenderAll();
        }
      }
    } catch {
      // ignore
    }
  })();

  // ==================== GitHub Contents API ====================
  function encodeRepoPath(repoPath) {
    return repoPath
      .replace(/^\/+/, "")
      .split("/")
      .map((seg) => encodeURIComponent(seg))
      .join("/");
  }

  function ghHeaders(cfg, hasBody) {
    const h = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${cfg.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (hasBody) h["Content-Type"] = "application/json";
    return h;
  }

  async function ghGetFile(cfg, repoPath) {
    const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodeRepoPath(repoPath)}?ref=${encodeURIComponent(cfg.branch)}`;
    const resp = await fetch(url, { headers: ghHeaders(cfg, false) });
    if (resp.status === 404) return null;
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`读取 ${repoPath} 失败 (HTTP ${resp.status}) ${errText.slice(0, 120)}`);
    }
    const json = await resp.json();
    return {
      sha: json.sha,
      contentText: json.content ? base64ToUtf8(json.content) : "",
    };
  }

  async function ghPutFile(cfg, repoPath, payload, message, isAlreadyBase64) {
    const existing = await ghGetFile(cfg, repoPath);
    const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodeRepoPath(repoPath)}`;
    const body = {
      message,
      branch: cfg.branch,
      content: isAlreadyBase64 ? payload : utf8ToBase64(payload),
    };
    if (existing && existing.sha) body.sha = existing.sha;

    const resp = await fetch(url, {
      method: "PUT",
      headers: ghHeaders(cfg, true),
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`写入 ${repoPath} 失败 (HTTP ${resp.status}) ${errText.slice(0, 140)}`);
    }
    return resp.json();
  }

  async function ghDeleteFile(cfg, repoPath, message) {
    const existing = await ghGetFile(cfg, repoPath);
    if (!existing || !existing.sha) return false;
    const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodeRepoPath(repoPath)}`;
    const resp = await fetch(url, {
      method: "DELETE",
      headers: ghHeaders(cfg, true),
      body: JSON.stringify({
        message,
        sha: existing.sha,
        branch: cfg.branch,
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`删除 ${repoPath} 失败 (HTTP ${resp.status}) ${errText.slice(0, 140)}`);
    }
    return true;
  }

  async function ghTestConnection(cfg) {
    const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
    const resp = await fetch(url, { headers: ghHeaders(cfg, false) });
    if (!resp.ok) {
      throw new Error(`连接失败 (HTTP ${resp.status})，请检查仓库名与 Token 权限`);
    }
    const json = await resp.json();
    const canPush = Boolean(json.permissions && json.permissions.push);
    return { fullName: json.full_name, canPush, defaultBranch: json.default_branch };
  }

  async function persistContentJs(commitMsg) {
    const cfg = loadGhConfig();
    if (isGhReady(cfg)) {
      const content = `window.FROSTMOSS_DATA = ${JSON.stringify(app.getData(), null, 2)};\n`;
      await ghPutFile(cfg, "data/content.js", content, commitMsg, false);
      showToast("已直接提交到 GitHub（约 1 分钟后 Pages 自动更新）", false);
      return "github";
    }
    saveLocalDraft();
    showToast("已在本地管理模式生效（连接 GitHub 后可一键同步到线上）", false);
    return "local";
  }

  async function persistImportedShelfJs(items, commitMsg) {
    const cfg = loadGhConfig();
    if (!isGhReady(cfg)) {
      showToast("请先在「内容管理 → GitHub 设置」中连接仓库", true);
      openDialog(settingsDialog);
      return false;
    }
    const content = `// Generated via All about Frostmoss Web Admin\nwindow.FROSTMOSS_IMPORTED_SHELF = ${JSON.stringify(items, null, 2)};\n`;
    await ghPutFile(cfg, "data/imported-shelf.js", content, commitMsg, false);
    showToast(`已推送 ${items.length} 条书影音到 data/imported-shelf.js`, false);
    return true;
  }

  // ==================== Content Formatters ====================
  function textToHtml(raw) {
    const blocks = String(raw || "")
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);

    return blocks
      .map((block) => {
        if (block.startsWith("## ")) {
          return `<h2>${esc(block.slice(3).trim())}</h2>`;
        }
        if (block.startsWith(">")) {
          const lines = block
            .split("\n")
            .map((l) => l.replace(/^>\s?/, "").trim())
            .filter(Boolean);
          return `<blockquote>${lines.map((l) => `<p>${esc(l)}</p>`).join("")}</blockquote>`;
        }
        return `<p>${esc(block).replace(/\n/g, "<br />")}</p>`;
      })
      .join("\n        ");
  }

  function parseAiTurns(raw) {
    const lines = String(raw || "").replace(/\r\n/g, "\n").split("\n");
    const turns = [];
    let current = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const userMatch = line.match(/^(?:我|Frostmoss)\s*[：:]\s*(.*)$/i);
      const aiMatch = line.match(/^(?:AI|GPT|Gemini|第二个自己|AI\s*·\s*第二个自己)\s*[：:]\s*(.*)$/i);

      if (userMatch) {
        current = { role: "user", speaker: "Frostmoss", paragraphs: [] };
        if (userMatch[1]) current.paragraphs.push(userMatch[1]);
        turns.push(current);
      } else if (aiMatch) {
        current = { role: "ai", speaker: "AI · 第二个自己", paragraphs: [] };
        if (aiMatch[1]) current.paragraphs.push(aiMatch[1]);
        turns.push(current);
      } else {
        if (!current) {
          current = { role: "user", speaker: "Frostmoss", paragraphs: [] };
          turns.push(current);
        }
        current.paragraphs.push(line);
      }
    }
    return turns;
  }

  // ==================== Image Resize & Compress ====================
  function compressImageToJpeg(file, maxEdge, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("读取图片失败"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("无法解析该图片格式"));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxEdge || h > maxEdge) {
            if (w >= h) {
              h = Math.round((h * maxEdge) / w);
              w = maxEdge;
            } else {
              w = Math.round((w * maxEdge) / h);
              h = maxEdge;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          const base64 = dataUrl.split(",")[1];
          resolve({ dataUrl, base64, width: w, height: h });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function extractVideoSrc(input) {
    const raw = String(input || "").trim();
    if (!raw) return null;

    // 1. Bilibili URL or BV code (also works when pasted with share title text)
    const bvMatch = raw.match(/\b(BV[0-9A-Za-z]{10,})\b/);
    const iframeMatch = raw.match(/src=["']([^"']+)["']/i);
    if (iframeMatch) {
      let url = iframeMatch[1].trim();
      if (url.startsWith("//")) url = `https:${url}`;
      const isDirect = /\.(mp4|webm|ogg)(\?|$)/i.test(url);
      return {
        url,
        externalUrl: bvMatch ? `https://www.bilibili.com/video/${bvMatch[1]}` : "",
        isDirect,
      };
    }

    if (bvMatch) {
      const bvid = bvMatch[1];
      return {
        url: `https://player.bilibili.com/player.html?bvid=${bvid}&page=1&high_quality=1&danmaku=0&autoplay=0`,
        externalUrl: `https://www.bilibili.com/video/${bvid}`,
        isDirect: false,
      };
    }

    // 2. Direct URL (mp4/webm/ogg or generic embed URL)
    let url = raw;
    if (url.startsWith("//")) url = `https:${url}`;
    if (!/^https?:\/\//i.test(url)) return null;
    const isDirect = /\.(mp4|webm|ogg)(\?|$)/i.test(url);
    return { url, externalUrl: "", isDirect };
  }

  // ==================== Dialog Helpers ====================
  function openDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
  }

  function todayStr() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function slugId(prefix) {
    return `${prefix}-${Date.now().toString(36)}`;
  }

  // ==================== DOM References ====================
  const adminBar = document.getElementById("admin-bar");
  const adminBarBadge = document.getElementById("admin-bar-badge");
  const openAdminBtn = document.getElementById("open-admin");

  const settingsDialog = document.getElementById("admin-settings-dialog");
  const postDialog = document.getElementById("admin-post-dialog");
  const mediaDialog = document.getElementById("admin-media-dialog");
  const shelfDialog = document.getElementById("admin-shelf-dialog");

  function updateAdminBadge() {
    const cfg = loadGhConfig();
    if (!adminBarBadge) return;
    if (isGhReady(cfg)) {
      adminBarBadge.textContent = `已连接 GitHub：${cfg.owner}/${cfg.repo}`;
      adminBarBadge.classList.add("is-connected");
    } else {
      adminBarBadge.textContent = "本地试用管理模式（刷新保留草稿）";
      adminBarBadge.classList.remove("is-connected");
    }
  }

  function enterAdminMode() {
    app.setAdminMode(true);
    if (adminBar) adminBar.classList.remove("is-hidden");
    updateAdminBadge();
  }

  function exitAdminMode() {
    app.setAdminMode(false);
    if (adminBar) adminBar.classList.add("is-hidden");
    showToast("已退出管理模式，恢复访客视图", false);
  }

  // Open admin console from sidebar link
  if (openAdminBtn) {
    openAdminBtn.addEventListener("click", () => {
      const cfg = loadGhConfig();
      fillSettingsForm(cfg);
      if (app.isAdminMode()) {
        openDialog(settingsDialog);
      } else if (isGhReady(cfg)) {
        enterAdminMode();
        showToast("已进入 GitHub 内容管理模式", false);
      } else {
        openDialog(settingsDialog);
      }
    });
  }

  // Admin toolbar buttons
  const bindClick = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  };

  bindClick("admin-btn-post", () => {
    const dateInput = document.getElementById("post-date");
    if (dateInput && !dateInput.value) dateInput.value = todayStr();
    const st = document.getElementById("post-status");
    if (st) st.textContent = "";
    openDialog(postDialog);
  });

  bindClick("admin-btn-media", () => {
    const dateInput = document.getElementById("media-date");
    if (dateInput && !dateInput.value) dateInput.value = todayStr();
    const st = document.getElementById("media-status");
    if (st) st.textContent = "";
    openDialog(mediaDialog);
  });

  bindClick("admin-btn-shelf", () => {
    const st = document.getElementById("shelf-admin-status");
    if (st) st.textContent = "";
    openDialog(shelfDialog);
  });

  bindClick("admin-btn-settings", () => {
    fillSettingsForm(loadGhConfig());
    const st = document.getElementById("gh-status");
    if (st) st.textContent = "";
    openDialog(settingsDialog);
  });

  bindClick("admin-btn-exit", exitAdminMode);

  bindClick("admin-btn-push-shelf", async () => {
    const shelfState = app.getActiveShelf();
    try {
      await persistImportedShelfJs(
        shelfState.items,
        `chore: sync ${shelfState.items.length} shelf items via web admin`
      );
    } catch (err) {
      showToast(err.message || "推送书影音失败", true);
    }
  });

  bindClick("push-imported-gh-btn", async () => {
    const st = document.getElementById("import-status");
    const shelfState = app.getActiveShelf();
    try {
      const ok = await persistImportedShelfJs(
        shelfState.items,
        `chore: sync ${shelfState.items.length} shelf items via web admin`
      );
      if (ok && st) {
        st.textContent = `已直接推送 ${shelfState.items.length} 条记录到 GitHub data/imported-shelf.js。`;
        st.classList.remove("is-error");
      }
    } catch (err) {
      if (st) {
        st.textContent = `推送失败：${err.message || err}`;
        st.classList.add("is-error");
      }
    }
  });

  // ==================== Settings Dialog Logic ====================
  function fillSettingsForm(cfg) {
    const ownerEl = document.getElementById("gh-owner");
    const repoEl = document.getElementById("gh-repo");
    const branchEl = document.getElementById("gh-branch");
    const tokenEl = document.getElementById("gh-token");
    if (ownerEl) ownerEl.value = cfg.owner || "";
    if (repoEl) repoEl.value = cfg.repo || "";
    if (branchEl) branchEl.value = cfg.branch || "main";
    if (tokenEl) tokenEl.value = cfg.token || "";
  }

  bindClick("gh-local-mode-btn", () => {
    enterAdminMode();
    if (settingsDialog && settingsDialog.open) settingsDialog.close();
    showToast("已开启本地管理模式，可直接测试发布/删除", false);
  });

  bindClick("gh-save-btn", async () => {
    const st = document.getElementById("gh-status");
    const cfg = {
      owner: (document.getElementById("gh-owner")?.value || "").trim(),
      repo: (document.getElementById("gh-repo")?.value || "").trim(),
      branch: (document.getElementById("gh-branch")?.value || "main").trim() || "main",
      token: (document.getElementById("gh-token")?.value || "").trim(),
    };
    if (!isGhReady(cfg)) {
      if (st) {
        st.textContent = "请填写完整的 GitHub 用户名、仓库名和 Token。";
        st.classList.add("is-error");
      }
      return;
    }
    if (st) {
      st.textContent = "正在校验仓库连接……";
      st.classList.remove("is-error");
    }
    try {
      const info = await ghTestConnection(cfg);
      saveGhConfig(cfg);
      enterAdminMode();
      if (st) {
        st.textContent = info.canPush
          ? `连接成功：${info.fullName}（具备写入权限）`
          : `已连接到 ${info.fullName}，但 Token 缺少写入权限（请勾选 Contents: Read and write）。`;
        st.classList.toggle("is-error", !info.canPush);
      }
      if (info.canPush) {
        setTimeout(() => {
          if (settingsDialog && settingsDialog.open) settingsDialog.close();
        }, 700);
      }
    } catch (err) {
      if (st) {
        st.textContent = err.message || String(err);
        st.classList.add("is-error");
      }
    }
  });

  bindClick("gh-clear-btn", () => {
    try {
      localStorage.removeItem(GH_CONFIG_KEY);
    } catch {
      // ignore
    }
    fillSettingsForm({ owner: "", repo: "", branch: "main", token: "" });
    updateAdminBadge();
    const st = document.getElementById("gh-status");
    if (st) {
      st.textContent = "已清除本机保存的 GitHub Token。";
      st.classList.remove("is-error");
    }
  });

  // ==================== Create Post Dialog ====================
  const postSubmitBtn = document.getElementById("post-submit-btn");
  if (postSubmitBtn) {
    postSubmitBtn.addEventListener("click", async () => {
      const st = document.getElementById("post-status");
      const category = document.getElementById("post-category")?.value || "essays";
      const title = (document.getElementById("post-title")?.value || "").trim();
      const date = (document.getElementById("post-date")?.value || todayStr()).trim();
      const location = (document.getElementById("post-location")?.value || "北京").trim();
      const excerpt = (document.getElementById("post-excerpt")?.value || "").trim();
      const tagsRaw = (document.getElementById("post-tags")?.value || "").trim();
      const bodyRaw = (document.getElementById("post-body")?.value || "").trim();

      if (!title || !bodyRaw) {
        if (st) {
          st.textContent = "请至少填写标题和正文内容。";
          st.classList.add("is-error");
        }
        return;
      }

      const tags = tagsRaw
        ? tagsRaw.split(/[,，\s]+/).map((t) => t.trim()).filter(Boolean)
        : [];
      const newPost = {
        id: slugId(category),
        category,
        title,
        date,
        location,
        readTime: category === "ai" ? "对话摘录" : "随笔",
        excerpt: excerpt || bodyRaw.slice(0, 64).replace(/\n+/g, " "),
        tags,
      };

      if (category === "ai") {
        newPost.modelLabel = "Ether Dialogue";
        newPost.turns = parseAiTurns(bodyRaw);
      } else {
        newPost.html = textToHtml(bodyRaw);
      }

      postSubmitBtn.disabled = true;
      try {
        app.getData().articles.unshift(newPost);
        app.rerenderAll();
        await persistContentJs(`feat: add post "${title}"`);
        if (document.getElementById("post-title")) document.getElementById("post-title").value = "";
        if (document.getElementById("post-excerpt")) document.getElementById("post-excerpt").value = "";
        if (document.getElementById("post-tags")) document.getElementById("post-tags").value = "";
        if (document.getElementById("post-body")) document.getElementById("post-body").value = "";
        if (postDialog && postDialog.open) postDialog.close();
      } catch (err) {
        app.getData().articles.shift();
        app.rerenderAll();
        if (st) {
          st.textContent = err.message || String(err);
          st.classList.add("is-error");
        }
      } finally {
        postSubmitBtn.disabled = false;
      }
    });
  }

  // ==================== Upload Photo / Add Video Dialog ====================
  const mediaTabs = document.querySelectorAll("[data-media-tab]");
  const mediaPanePhoto = document.getElementById("media-pane-photo");
  const mediaPaneVideo = document.getElementById("media-pane-video");
  let activeMediaTab = "photo";

  mediaTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      activeMediaTab = tab.dataset.mediaTab;
      mediaTabs.forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      if (mediaPanePhoto) mediaPanePhoto.classList.toggle("is-hidden", activeMediaTab !== "photo");
      if (mediaPaneVideo) mediaPaneVideo.classList.toggle("is-hidden", activeMediaTab !== "video");
    });
  });

  const mediaSubmitBtn = document.getElementById("media-submit-btn");
  if (mediaSubmitBtn) {
    mediaSubmitBtn.addEventListener("click", async () => {
      const st = document.getElementById("media-status");
      const title = (document.getElementById("media-title")?.value || "").trim();
      const date = (document.getElementById("media-date")?.value || todayStr()).trim();
      const location = (document.getElementById("media-location")?.value || "北京").trim();
      const caption = (document.getElementById("media-caption")?.value || "").trim();

      if (!title) {
        if (st) {
          st.textContent = "请填写标题。";
          st.classList.add("is-error");
        }
        return;
      }

      mediaSubmitBtn.disabled = true;
      if (st) {
        st.textContent = "处理中……";
        st.classList.remove("is-error");
      }

      const cfg = loadGhConfig();
      try {
        let entry = null;
        if (activeMediaTab === "photo") {
          const fileInput = document.getElementById("media-photo-file");
          const file = fileInput && fileInput.files && fileInput.files[0];
          if (!file) throw new Error("请选择一张照片文件。");

          const compressed = await compressImageToJpeg(file, 1600, 0.82);
          if (isGhReady(cfg)) {
            const repoPath = `assets/media/${Date.now()}.jpg`;
            await ghPutFile(cfg, repoPath, compressed.base64, `feat: upload photo "${title}"`, true);
            entry = {
              id: slugId("life"),
              type: "photo",
              date,
              location,
              title,
              caption: caption || title,
              image: repoPath,
              repoPath,
            };
          } else {
            entry = {
              id: slugId("life"),
              type: "photo",
              date,
              location,
              title,
              caption: caption || title,
              image: compressed.dataUrl,
            };
          }
        } else {
          const rawUrl = document.getElementById("media-video-url")?.value || "";
          const parsed = extractVideoSrc(rawUrl);
          if (!parsed || !/^https?:\/\//i.test(parsed.url)) {
            throw new Error("请粘贴有效的 B 站视频链接、BV 号、嵌入代码（iframe）或视频直链（.mp4）。");
          }
          entry = {
            id: slugId("life"),
            type: "video",
            date,
            location,
            title,
            caption: caption || title,
            tone: "tone-ridge",
            posterText: title.slice(0, 14),
            posterSub: `${location} · ${date}`,
          };
          if (parsed.isDirect) entry.videoUrl = parsed.url;
          else entry.embedUrl = parsed.url;
          if (parsed.externalUrl) entry.externalUrl = parsed.externalUrl;
        }

        app.getData().lifeLogs.unshift(entry);
        app.rerenderAll();
        await persistContentJs(`feat: add life log "${title}"`);
        if (document.getElementById("media-title")) document.getElementById("media-title").value = "";
        if (document.getElementById("media-caption")) document.getElementById("media-caption").value = "";
        if (document.getElementById("media-video-url")) document.getElementById("media-video-url").value = "";
        if (document.getElementById("media-photo-file")) document.getElementById("media-photo-file").value = "";
        if (mediaDialog && mediaDialog.open) mediaDialog.close();
      } catch (err) {
        if (st) {
          st.textContent = err.message || String(err);
          st.classList.add("is-error");
        }
      } finally {
        mediaSubmitBtn.disabled = false;
      }
    });
  }

  // ==================== Add Shelf Item Dialog ====================
  const shelfSubmitBtn = document.getElementById("shelf-admin-submit-btn");
  if (shelfSubmitBtn) {
    shelfSubmitBtn.addEventListener("click", async () => {
      const st = document.getElementById("shelf-admin-status");
      const type = document.getElementById("shelf-type")?.value || "anime";
      const title = (document.getElementById("shelf-title")?.value || "").trim();
      const creator = (document.getElementById("shelf-creator")?.value || "").trim();
      const rating = (document.getElementById("shelf-rating")?.value || "").trim() || "未评分";
      const status = (document.getElementById("shelf-status")?.value || "").trim() || "已看";
      const cover = (document.getElementById("shelf-cover")?.value || "").trim();
      const externalUrl = (document.getElementById("shelf-url")?.value || "").trim();
      const note = (document.getElementById("shelf-note")?.value || "").trim();

      if (!title) {
        if (st) {
          st.textContent = "请填写作品标题。";
          st.classList.add("is-error");
        }
        return;
      }

      const gradients = {
        book: "linear-gradient(135deg, #1b3a4b 0%, #2b5c6e 100%)",
        movie: "linear-gradient(135deg, #0d3b52 0%, #21738f 100%)",
        anime: "linear-gradient(135deg, #0b4a69 0%, #2b8fb3 100%)",
      };

      const item = {
        type,
        title,
        creator,
        rating,
        status,
        cover,
        gradient: gradients[type] || gradients.anime,
        note,
        externalUrl,
      };

      shelfSubmitBtn.disabled = true;
      try {
        const shelfState = app.getActiveShelf();
        const isDefaultShelf = shelfState.items === app.getData().shelf;
        if (isDefaultShelf) {
          app.getData().shelf.unshift(item);
          app.rerenderAll();
          await persistContentJs(`feat: add shelf item "${title}"`);
        } else {
          const next = [item].concat(shelfState.items);
          app.setActiveShelf(next, shelfState.sourceLabel);
          const cfg = loadGhConfig();
          if (isGhReady(cfg)) {
            await persistImportedShelfJs(next, `feat: add shelf item "${title}"`);
          } else {
            showToast("已在本地管理模式添加书影音条目", false);
          }
        }
        ["shelf-title", "shelf-creator", "shelf-rating", "shelf-cover", "shelf-url", "shelf-note"].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.value = "";
        });
        if (shelfDialog && shelfDialog.open) shelfDialog.close();
      } catch (err) {
        if (st) {
          st.textContent = err.message || String(err);
          st.classList.add("is-error");
        }
      } finally {
        shelfSubmitBtn.disabled = false;
      }
    });
  }

  // ==================== One-Click Delete ====================
  async function deleteItem(kind, idOrIndex) {
    const data = app.getData();
    const cfg = loadGhConfig();

    if (kind === "article") {
      const idx = data.articles.findIndex((a) => a.id === idOrIndex);
      if (idx === -1) return;
      const target = data.articles[idx];
      if (!window.confirm(`确定要删除札记「${target.title}」吗？`)) return;
      data.articles.splice(idx, 1);
      app.rerenderAll();
      try {
        await persistContentJs(`chore: delete post "${target.title}"`);
      } catch (err) {
        data.articles.splice(idx, 0, target);
        app.rerenderAll();
        showToast(err.message || "删除失败", true);
      }
      return;
    }

    if (kind === "life") {
      const idx = data.lifeLogs.findIndex((l) => l.id === idOrIndex);
      if (idx === -1) return;
      const target = data.lifeLogs[idx];
      if (!window.confirm(`确定要删除光影记录「${target.title}」吗？`)) return;
      data.lifeLogs.splice(idx, 1);
      app.rerenderAll();
      try {
        if (isGhReady(cfg) && target.repoPath && target.repoPath.startsWith("assets/media/")) {
          await ghDeleteFile(cfg, target.repoPath, `chore: delete media ${target.repoPath}`).catch(() => {});
        }
        await persistContentJs(`chore: delete life log "${target.title}"`);
      } catch (err) {
        data.lifeLogs.splice(idx, 0, target);
        app.rerenderAll();
        showToast(err.message || "删除失败", true);
      }
      return;
    }

    if (kind === "shelf") {
      const shelfState = app.getActiveShelf();
      const idx = Number(idOrIndex);
      if (Number.isNaN(idx) || idx < 0 || idx >= shelfState.items.length) return;
      const target = shelfState.items[idx];
      if (!window.confirm(`确定要删除书影音条目「${target.title}」吗？`)) return;

      const isDefaultShelf = shelfState.items === data.shelf;
      if (isDefaultShelf) {
        data.shelf.splice(idx, 1);
        app.rerenderAll();
        try {
          await persistContentJs(`chore: delete shelf item "${target.title}"`);
        } catch (err) {
          data.shelf.splice(idx, 0, target);
          app.rerenderAll();
          showToast(err.message || "删除失败", true);
        }
      } else {
        const next = shelfState.items.slice();
        next.splice(idx, 1);
        app.setActiveShelf(next, shelfState.sourceLabel);
        try {
          if (isGhReady(cfg)) {
            await persistImportedShelfJs(next, `chore: delete shelf item "${target.title}"`);
          } else {
            showToast("已在本地管理模式删除该条目", false);
          }
        } catch (err) {
          showToast(err.message || "删除失败", true);
        }
      }
    }
  }

  window.FROSTMOSS_ADMIN = {
    deleteItem,
    enterAdminMode,
    exitAdminMode,
    isGhConnected: () => isGhReady(loadGhConfig()),
    getGhConfig: () => loadGhConfig(),
    openSettings: () => {
      fillSettingsForm(loadGhConfig());
      openDialog(settingsDialog);
    },
    putTextFile: async (repoPath, text, commitMsg) => {
      const cfg = loadGhConfig();
      if (!isGhReady(cfg)) {
        openDialog(settingsDialog);
        throw new Error("请先在「内容管理 → GitHub 设置」连接仓库。");
      }
      return ghPutFile(cfg, repoPath, text, commitMsg, false);
    },
    dispatchWorkflow: async (workflowFile) => {
      const cfg = loadGhConfig();
      if (!isGhReady(cfg)) {
        openDialog(settingsDialog);
        throw new Error("请先在「内容管理 → GitHub 设置」连接仓库（Token 需含 Actions: Read and write）。");
      }
      const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`;
      const resp = await fetch(url, {
        method: "POST",
        headers: ghHeaders(cfg, true),
        body: JSON.stringify({ ref: cfg.branch || "main" }),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        throw new Error(`触发云端同步失败 (HTTP ${resp.status})，请确认 Token 已勾选 Actions: Read and write。${errText.slice(0, 120)}`);
      }
      return true;
    },
    getLatestWorkflowRun: async (workflowFile) => {
      const cfg = loadGhConfig();
      if (!isGhReady(cfg)) return null;
      const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/actions/workflows/${encodeURIComponent(workflowFile)}/runs?per_page=1`;
      const resp = await fetch(url, { headers: ghHeaders(cfg, false) });
      if (!resp.ok) return null;
      const json = await resp.json();
      return (json.workflow_runs && json.workflow_runs[0]) || null;
    },
    showToast,
  };
})();
