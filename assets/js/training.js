(function () {
  const TRAINING_CACHE_KEY = "frostmoss_training_cache_v1";
  const DEFAULT_MONTHLY_OVERRIDES = {
    "2026-09": 168.3,
  };
  const SPORT_LABELS = {
    running: "跑步",
    cycling: "骑行",
    strength: "力量素质",
    other: "其他",
  };

  const esc = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function loadTrainingData() {
    try {
      const cached = JSON.parse(localStorage.getItem(TRAINING_CACHE_KEY) || "null");
      if (cached && Array.isArray(cached.activities) && cached.activities.length) {
        const base = window.FROSTMOSS_TRAINING;
        // Prefer repo file if repo file is newer than local cache
        if (!base || (cached.updatedAt || "") > (base.updatedAt || "")) {
          return cached;
        }
      }
    } catch {
      // ignore
    }
    return window.FROSTMOSS_TRAINING || {
      source: "Garmin Connect CN",
      updatedAt: "",
      latestDate: "",
      summary: { totalActivities: 0, totalRuns: 0, totalRunKm: 0, last30dKm: 0, last30dRuns: 0, last30dAvgHr: null },
      pbs: [],
      monthly: [],
      weekly: [],
      activities: [],
    };
  }

  let training = loadTrainingData();
  window.FROSTMOSS_TRAINING = training;

  let currentSport = "all";
  let visibleCount = 15;

  const summaryEl = document.getElementById("training-summary");
  const chartsEl = document.getElementById("training-charts");
  const listEl = document.getElementById("training-list");
  const moreWrapEl = document.getElementById("training-more-wrap");
  const filterBtns = document.querySelectorAll("#training-filters .filter-tab");

  function renderSummary() {
    if (!summaryEl) return;
    const s = training.summary || {};
    const pbs = training.pbs || [];
    summaryEl.innerHTML = `
      <div class="training-stat">
        <div class="training-stat-label">累计跑量</div>
        <div class="training-stat-value">${esc(s.totalRunKm ?? 0)} <small style="font-size:13px;font-weight:400;">km</small></div>
        <div class="training-stat-sub">近期同步 ${esc(s.totalRuns ?? 0)} 次跑步（${esc(s.syncedRunKm ?? s.totalRunKm ?? 0)} km）</div>
      </div>
      <div class="training-stat">
        <div class="training-stat-label">近 30 天</div>
        <div class="training-stat-value">${esc(s.last30dKm ?? 0)} <small style="font-size:13px;font-weight:400;">km</small></div>
        <div class="training-stat-sub">${esc(s.last30dRuns ?? 0)} 次跑步${s.last30dAvgHr ? ` · 均心率 ${esc(s.last30dAvgHr)} bpm` : ""}</div>
      </div>
      <div class="training-stat">
        <div class="training-stat-label">标杆成绩 PB</div>
        <div class="training-pb-row">
          ${pbs.map((pb) => `<span class="pb-chip">${esc(pb.label)} ${esc(pb.value)}</span>`).join("")}
        </div>
      </div>
      <div class="training-stat">
        <div class="training-stat-label">数据来源</div>
        <div class="training-stat-value" style="font-size:17px;">${esc(training.latestDate || "--")}</div>
        <div class="training-stat-sub">Garmin Connect CN</div>
      </div>
    `;
  }

  function buildRollingMonths(monthlyList, latestDate, monthlyOverrides, count = 4, nowDate = new Date()) {
    const overrides = Object.assign({}, DEFAULT_MONTHLY_OVERRIDES, monthlyOverrides || {});
    const byMonth = {};
    for (const m of monthlyList || []) {
      if (m && m.month) byMonth[m.month] = m;
    }
    const todayYm = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}`;
    const latestCandidates = [todayYm];
    if (latestDate && latestDate.length >= 7) latestCandidates.push(latestDate.slice(0, 7));
    const dataMonths = Object.keys(byMonth).sort();
    if (dataMonths.length) latestCandidates.push(dataMonths[dataMonths.length - 1]);
    const anchorYm = latestCandidates.filter(Boolean).sort().pop();
    const [year, month] = anchorYm.split("-").map(Number);

    const result = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(year, month - 1 - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const existing = byMonth[ym];
      const km = overrides[ym] !== undefined ? Number(overrides[ym]) : existing ? Number(existing.km) || 0 : 0;
      result.push({
        month: ym,
        km: Math.round(km * 10) / 10,
        runs: existing ? existing.runs || 0 : 0,
        avgHr: existing ? (existing.avgHr ?? null) : null,
      });
    }
    return result;
  }

  function renderCharts() {
    if (!chartsEl) return;
    const weekly = (training.weekly || []).slice(-8);
    const monthly = buildRollingMonths(
      training.monthly || [],
      training.latestDate,
      training.monthlyOverrides,
      4
    );
    const maxWeek = Math.max(10, ...weekly.map((w) => Number(w.km) || 0));
    const maxMonth = Math.max(10, ...monthly.map((m) => Number(m.km) || 0));

    chartsEl.innerHTML = `
      <div class="chart-card">
        <h3 class="chart-title">近 8 周跑量 <span>km / week</span></h3>
        <div class="vbar-grid">
          ${weekly
            .map((w) => {
              const pct = Math.max(3, Math.round(((Number(w.km) || 0) / maxWeek) * 100));
              return `
              <div class="vbar-col" title="${esc(w.startDate)} 周：${esc(w.km)} km（${esc(w.runs)} 次）">
                <span class="vbar-val">${esc(Math.round(Number(w.km) || 0))}</span>
                <div class="vbar-track"><div class="vbar-fill" style="height:${pct}%"></div></div>
                <span class="vbar-lbl">${esc(w.label)}</span>
              </div>`;
            })
            .join("")}
        </div>
      </div>
      <div class="chart-card">
        <h3 class="chart-title">近 4 月跑量 <span>km / month</span></h3>
        <div class="hbar-list">
          ${monthly
            .map((m) => {
              const pct = Math.max(3, Math.round(((Number(m.km) || 0) / maxMonth) * 100));
              const tip = m.runs
                ? `${m.month}：${m.runs} 次${m.avgHr ? `，均心率 ${m.avgHr}` : ""}`
                : `${m.month}：${m.km} km`;
              return `
              <div class="hbar-row" title="${esc(tip)}">
                <span class="hbar-lbl">${esc(m.month)}</span>
                <div class="hbar-track"><div class="hbar-fill" style="width:${pct}%"></div></div>
                <span class="hbar-val">${esc(m.km)} km</span>
              </div>`;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function renderList() {
    if (!listEl) return;
    const allActs = training.activities || [];
    const filtered =
      currentSport === "all"
        ? allActs
        : allActs.filter((a) => a.sport === currentSport);

    const shown = filtered.slice(0, visibleCount);
    if (!shown.length) {
      listEl.innerHTML = `<div class="empty-state">当前分类下暂无训练记录。</div>`;
      if (moreWrapEl) moreWrapEl.innerHTML = "";
      return;
    }

    const head = `
      <div class="training-row training-head">
        <span>日期</span>
        <span>类型</span>
        <span>名称</span>
        <span class="training-num">距离</span>
        <span class="training-num">时长</span>
        <span class="training-num">配速</span>
        <span class="training-num">心率 / 负荷</span>
      </div>`;

    const rows = shown
      .map((a) => {
        const dist = a.distanceKm > 0 ? `<strong>${esc(a.distanceKm.toFixed(2))}</strong> km` : "—";
        const pace = a.paceText ? `${esc(a.paceText)}` : "—";
        const hrLoad = a.avgHr
          ? `${esc(a.avgHr)}${a.load ? ` / ${esc(Math.round(a.load))}` : ""}`
          : a.load
          ? `— / ${esc(Math.round(a.load))}`
          : "—";
        return `
        <div class="training-row">
          <span class="training-date">${esc(a.date)}</span>
          <span class="sport-pill ${esc(a.sport)}">${esc(SPORT_LABELS[a.sport] || a.sport)}</span>
          <span class="training-name" title="${esc(a.name)}">${esc(a.name)}</span>
          <span class="training-num">${dist}</span>
          <span class="training-num">${esc(a.durationText || "—")}</span>
          <span class="training-num">${pace}</span>
          <span class="training-num">${hrLoad}</span>
        </div>`;
      })
      .join("");

    listEl.innerHTML = head + rows;

    if (moreWrapEl) {
      if (filtered.length > visibleCount) {
        const remain = filtered.length - visibleCount;
        moreWrapEl.innerHTML = `<button class="btn-secondary" type="button" id="training-load-more">展开更多（剩余 ${remain} 条）</button>`;
        const btn = document.getElementById("training-load-more");
        if (btn) {
          btn.addEventListener("click", () => {
            visibleCount += 25;
            renderList();
          });
        }
      } else {
        moreWrapEl.innerHTML = "";
      }
    }
  }

  function rerenderTraining() {
    window.FROSTMOSS_TRAINING = training;
    renderSummary();
    renderCharts();
    renderList();
    if (window.FROSTMOSS_APP && window.FROSTMOSS_APP.refreshCounts) {
      window.FROSTMOSS_APP.refreshCounts();
    }
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      currentSport = btn.dataset.trainingFilter || "all";
      visibleCount = 15;
      filterBtns.forEach((b) =>
        b.setAttribute("aria-pressed", String(b === btn))
      );
      renderList();
    });
  });

  rerenderTraining();

  // ==================== Recompute Summary (for CSV/JSON import) ====================
  function recomputeTraining(activities) {
    const sorted = activities
      .slice()
      .sort((a, b) => (b.datetime || b.date || "").localeCompare(a.datetime || a.date || ""));
    const runs = sorted.filter((a) => a.sport === "running");
    const syncedRunKm = Math.round(runs.reduce((sum, a) => sum + (Number(a.distanceKm) || 0), 0) * 10) / 10;
    const baseRunKm = Number.isFinite(Number(training.baseRunKm)) ? Number(training.baseRunKm) : 2144.0;
    const totalRunKm = Math.round((baseRunKm + syncedRunKm) * 10) / 10;
    const latestDate = sorted[0] ? sorted[0].date : "";

    const anchor = latestDate ? new Date(`${latestDate}T00:00:00`) : new Date();
    const cutoff = new Date(anchor.getTime() - 29 * 86400 * 1000);
    const recentRuns = runs.filter((a) => a.date && new Date(`${a.date}T00:00:00`) >= cutoff);
    const last30dKm = Math.round(recentRuns.reduce((sum, a) => sum + (Number(a.distanceKm) || 0), 0) * 10) / 10;
    const hrRuns = recentRuns.filter((a) => a.avgHr);
    const last30dAvgHr = hrRuns.length
      ? Math.round(hrRuns.reduce((sum, a) => sum + Number(a.avgHr), 0) / hrRuns.length)
      : null;

    const monthlyMap = {};
    const weeklyMap = {};
    for (const a of runs) {
      if (!a.date || a.date.length < 10) continue;
      const ym = a.date.slice(0, 7);
      if (!monthlyMap[ym]) monthlyMap[ym] = { km: 0, runs: 0, hrSum: 0, hrN: 0 };
      monthlyMap[ym].km += Number(a.distanceKm) || 0;
      monthlyMap[ym].runs += 1;
      if (a.avgHr) {
        monthlyMap[ym].hrSum += Number(a.avgHr);
        monthlyMap[ym].hrN += 1;
      }

      const d = new Date(`${a.date}T00:00:00`);
      const dayOffset = (d.getDay() + 6) % 7;
      const mon = new Date(d.getTime() - dayOffset * 86400 * 1000);
      const wkKey = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, "0")}-${String(mon.getDate()).padStart(2, "0")}`;
      if (!weeklyMap[wkKey]) weeklyMap[wkKey] = { km: 0, runs: 0 };
      weeklyMap[wkKey].km += Number(a.distanceKm) || 0;
      weeklyMap[wkKey].runs += 1;
    }

    const monthlyOverrides = Object.assign({}, DEFAULT_MONTHLY_OVERRIDES, training.monthlyOverrides || {});
    const allMonthKeys = Array.from(new Set([...Object.keys(monthlyMap), ...Object.keys(monthlyOverrides)])).sort();
    const monthly = allMonthKeys.map((ym) => {
      const entry = monthlyMap[ym] || { km: 0, runs: 0, hrSum: 0, hrN: 0 };
      const km = monthlyOverrides[ym] !== undefined ? Number(monthlyOverrides[ym]) : entry.km;
      return {
        month: ym,
        km: Math.round(km * 10) / 10,
        runs: entry.runs,
        avgHr: entry.hrN ? Math.round(entry.hrSum / entry.hrN) : null,
      };
    });

    const dayOffset = (anchor.getDay() + 6) % 7;
    const thisMon = new Date(anchor.getTime() - dayOffset * 86400 * 1000);
    const weekly = [];
    for (let i = 7; i >= 0; i--) {
      const mon = new Date(thisMon.getTime() - i * 7 * 86400 * 1000);
      const m = String(mon.getMonth() + 1).padStart(2, "0");
      const day = String(mon.getDate()).padStart(2, "0");
      const key = `${mon.getFullYear()}-${m}-${day}`;
      const entry = weeklyMap[key] || { km: 0, runs: 0 };
      weekly.push({
        label: `${m}/${day}`,
        startDate: key,
        km: Math.round(entry.km * 10) / 10,
        runs: entry.runs,
      });
    }

    const now = new Date();
    const updatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    return {
      source: "Garmin Connect CN",
      updatedAt,
      latestDate,
      baseRunKm: Math.round(baseRunKm * 10) / 10,
      monthlyOverrides,
      summary: {
        totalActivities: sorted.length,
        totalRuns: runs.length,
        syncedRunKm,
        totalRunKm,
        last30dKm,
        last30dRuns: recentRuns.length,
        last30dAvgHr,
      },
      pbs: training.pbs || [],
      monthly,
      weekly,
      activities: sorted,
    };
  }

  // ==================== Sync / Update Modal ====================
  const syncDialog = document.getElementById("training-sync-dialog");
  const openSyncBtn = document.getElementById("open-training-sync");
  const syncTabs = document.querySelectorAll("[data-training-tab]");
  const paneCloud = document.getElementById("training-pane-cloud");
  const paneFile = document.getElementById("training-pane-file");
  const syncStatus = document.getElementById("training-sync-status");

  function setStatus(msg, isError) {
    if (!syncStatus) return;
    syncStatus.textContent = msg;
    syncStatus.classList.toggle("is-error", Boolean(isError));
  }

  if (openSyncBtn && syncDialog) {
    openSyncBtn.addEventListener("click", () => {
      setStatus("");
      if (typeof syncDialog.showModal === "function") syncDialog.showModal();
      else syncDialog.setAttribute("open", "");
    });
  }

  syncTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.trainingTab;
      syncTabs.forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      if (paneCloud) paneCloud.classList.toggle("is-hidden", target !== "cloud");
      if (paneFile) paneFile.classList.toggle("is-hidden", target !== "file");
      setStatus("");
    });
  });

  const dispatchBtn = document.getElementById("training-dispatch-btn");
  if (dispatchBtn) {
    dispatchBtn.addEventListener("click", async () => {
      if (!window.FROSTMOSS_ADMIN) return;
      dispatchBtn.disabled = true;
      setStatus("正在触发 GitHub Actions 云端同步……", false);
      try {
        await window.FROSTMOSS_ADMIN.dispatchWorkflow("sync-garmin.yml");
        setStatus("已成功触发佳明中国云端同步！约 1–2 分钟后刷新页面即可看到最新训练记录。", false);
      } catch (err) {
        setStatus(err.message || String(err), true);
      } finally {
        dispatchBtn.disabled = false;
      }
    });
  }

  const checkRunBtn = document.getElementById("training-check-run-btn");
  if (checkRunBtn) {
    checkRunBtn.addEventListener("click", async () => {
      if (!window.FROSTMOSS_ADMIN) return;
      setStatus("正在查询最近一次同步任务状态……", false);
      const run = await window.FROSTMOSS_ADMIN.getLatestWorkflowRun("sync-garmin.yml");
      if (!run) {
        setStatus("暂未查到运行记录（确认已在 GitHub 仓库连接 Token，且已至少运行过一次同步）。", true);
        return;
      }
      const st = run.conclusion || run.status;
      const when = (run.created_at || "").replace("T", " ").slice(0, 16);
      setStatus(`最近一次运行：${st}（${when} UTC）`, st === "failure");
    });
  }

  function parseCsvRows(text) {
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
    return rows.slice(1).map((r) => {
      const o = {};
      headers.forEach((h, idx) => (o[h] = (r[idx] || "").trim()));
      return o;
    });
  }

  function pick(obj, keys) {
    for (const k of keys) {
      if (obj[k] !== undefined && String(obj[k]).trim() !== "" && obj[k] !== "--") {
        return String(obj[k]).trim();
      }
    }
    return "";
  }

  function normSport(raw) {
    const s = String(raw || "").toLowerCase();
    if (/run|跑/.test(s)) return "running";
    if (/cycl|bike|骑/.test(s)) return "cycling";
    if (/strength|fitness|力量|素质|核心|训练/.test(s)) return "strength";
    return "other";
  }

  function toSec(raw) {
    const parts = String(raw || "").trim().split(":");
    if (parts.length === 3) return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
    if (parts.length === 2) return Number(parts[0]) * 60 + Number(parts[1]);
    return Number(raw) || 0;
  }

  function fmtDur(sec) {
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
  }

  const importBtn = document.getElementById("training-import-btn");
  if (importBtn) {
    importBtn.addEventListener("click", async () => {
      const fileInput = document.getElementById("training-file-input");
      const file = fileInput && fileInput.files && fileInput.files[0];
      if (!file) {
        setStatus("请先选择 Garmin 导出的 CSV 或 JSON 文件。", true);
        return;
      }
      try {
        const text = await file.text();
        let incoming = [];
        if (file.name.toLowerCase().endsWith(".json")) {
          const parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
          const arr = Array.isArray(parsed) ? parsed : parsed.activities || parsed.data || [];
          incoming = arr
            .filter((x) => x && (x.date || x.startTimeLocal))
            .map((x) => ({
              id: String(x.id || x.activityId || `${x.date || x.startTimeLocal}-${x.name || ""}`),
              date: String(x.date || x.startTimeLocal).slice(0, 10),
              datetime: String(x.datetime || x.startTimeLocal || x.date).slice(0, 16).replace("T", " "),
              name: String(x.name || x.activityName || "运动"),
              sport: normSport(x.sport || (x.activityType && x.activityType.typeKey) || x.name),
              distanceKm: Number(x.distanceKm !== undefined ? x.distanceKm : (Number(x.distance || 0) / 1000).toFixed(2)),
              durationSec: Math.round(Number(x.durationSec || x.duration || 0)),
              durationText: x.durationText || fmtDur(Number(x.durationSec || x.duration || 0)),
              paceText: x.paceText || "",
              avgHr: x.avgHr || x.averageHR || null,
              maxHr: x.maxHr || x.maxHR || null,
              cadenceSpm: x.cadenceSpm || null,
              load: x.load || x.activityTrainingLoad || null,
              ascentM: x.ascentM || 0,
              calories: x.calories || null,
            }));
        } else {
          const rows = parseCsvRows(text);
          incoming = rows
            .map((row) => {
              const dt = pick(row, ["日期", "Date", "date", "start_time"]);
              if (!dt) return null;
              const date = dt.slice(0, 10);
              const name = pick(row, ["标题", "Title", "name", "名称"]) || "运动";
              const sport = normSport(pick(row, ["活动类型", "Activity Type", "sport", "类型"]) || name);
              const dist = parseFloat(pick(row, ["距离", "Distance", "distance"])) || 0;
              const durSec = toSec(pick(row, ["时间", "Time", "duration"]));
              const pace = pick(row, ["平均配速", "Avg Pace", "pace"]);
              const avgHr = parseInt(pick(row, ["平均心率", "Avg HR", "avg_hr"]), 10) || null;
              const maxHr = parseInt(pick(row, ["最大心率", "Max HR", "max_hr"]), 10) || null;
              return {
                id: `csv-${date}-${name}-${dist}`,
                date,
                datetime: dt.slice(0, 16),
                name,
                sport,
                distanceKm: Math.round(dist * 100) / 100,
                durationSec: Math.round(durSec),
                durationText: fmtDur(durSec),
                paceText: sport === "running" ? pace : "",
                avgHr,
                maxHr,
                cadenceSpm: null,
                load: null,
                ascentM: 0,
                calories: parseInt(pick(row, ["卡路里", "Calories"]), 10) || null,
              };
            })
            .filter(Boolean);
        }

        if (!incoming.length) {
          setStatus("未能解析出有效训练记录，请检查文件格式。", true);
          return;
        }

        const mergedMap = {};
        for (const a of training.activities || []) mergedMap[String(a.id)] = a;
        for (const a of incoming) mergedMap[String(a.id)] = a;
        training = recomputeTraining(Object.values(mergedMap));
        try {
          localStorage.setItem(TRAINING_CACHE_KEY, JSON.stringify(training));
        } catch {
          // ignore
        }
        rerenderTraining();
        setStatus(`已合并导入 ${incoming.length} 条记录，当前共 ${training.summary.totalActivities} 条。可推送到 GitHub 永久生效。`, false);
      } catch (err) {
        setStatus(`解析失败：${err.message || err}`, true);
      }
    });
  }

  const pushTrainingBtn = document.getElementById("training-push-gh-btn");
  if (pushTrainingBtn) {
    pushTrainingBtn.addEventListener("click", async () => {
      if (!window.FROSTMOSS_ADMIN) return;
      pushTrainingBtn.disabled = true;
      try {
        const text = `window.FROSTMOSS_TRAINING = ${JSON.stringify(training, null, 2)};\n`;
        await window.FROSTMOSS_ADMIN.putTextFile(
          "data/training-data.js",
          text,
          `chore: update training data (${training.latestDate || "manual"})`
        );
        setStatus("已推送到 GitHub data/training-data.js（约 1 分钟后线上生效）。", false);
      } catch (err) {
        setStatus(err.message || String(err), true);
      } finally {
        pushTrainingBtn.disabled = false;
      }
    });
  }

  const downloadBtn = document.getElementById("training-download-btn");
  if (downloadBtn) {
    downloadBtn.addEventListener("click", () => {
      const text = `window.FROSTMOSS_TRAINING = ${JSON.stringify(training, null, 2)};\n`;
      const blob = new Blob([text], { type: "application/javascript;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "training-data.js";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus("已下载 training-data.js。", false);
    });
  }
})();
