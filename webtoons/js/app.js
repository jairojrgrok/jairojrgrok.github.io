(() => {
  const STORAGE = {
    theme: "webtoons:theme",
    font: "webtoons:fontSize",
    progress: (id) => `webtoons:progress:${id}`,
  };
  const FONT_MIN = 16;
  const FONT_MAX = 24;
  const FONT_STEP = 1;
  const NEW_MS = 7 * 24 * 60 * 60 * 1000;
  const WORDS_PER_MIN = 200;

  const els = {
    library: document.getElementById("view-library"),
    series: document.getElementById("view-series"),
    chapter: document.getElementById("view-chapter"),
    error: document.getElementById("view-error"),
    back: document.getElementById("btn-back"),
    settingsBtn: document.getElementById("btn-settings"),
    settings: document.getElementById("settings-panel"),
    topbar: document.getElementById("topbar"),
    topbarTitle: document.getElementById("topbar-title"),
    jumpWrap: document.getElementById("chapter-jump-wrap"),
    jump: document.getElementById("chapter-jump"),
    readerNav: document.getElementById("reader-nav"),
    prev: document.getElementById("btn-prev"),
    next: document.getElementById("btn-next"),
    navMeta: document.getElementById("reader-nav-meta"),
    progress: document.getElementById("progress"),
    progressBar: document.getElementById("progress-bar"),
    fontDown: document.getElementById("btn-font-down"),
    fontUp: document.getElementById("btn-font-up"),
    fontLabel: document.getElementById("font-size-label"),
  };

  const state = {
    library: null,
    seriesCache: new Map(),
    chapterCache: new Map(),
    route: { view: "library" },
    theme: "dark",
    fontSize: 18,
    lastScrollY: 0,
    chromeVisible: true,
    ticking: false,
    saveTimer: 0,
    currentSeries: null,
    currentChapterMeta: null,
    materializeObserver: null,
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeRelPath(path) {
    const raw = String(path || "").replace(/\\/g, "/").trim();
    if (!raw || raw.startsWith("/") || raw.includes("://") || raw.split("/").includes("..")) {
      return "";
    }
    return raw;
  }

  function joinPath(...parts) {
    return parts
      .map((part) => String(part || "").replace(/^\/+|\/+$/g, ""))
      .filter(Boolean)
      .join("/");
  }

  async function fetchJson(path) {
    const safe = safeRelPath(path);
    if (!safe) throw new Error("Caminho inválido");
    const res = await fetch(safe, { cache: "no-cache" });
    if (!res.ok) throw new Error(`Não foi possível carregar ${safe}`);
    return res.json();
  }

  function parseHash() {
    const hash = (location.hash || "#/").replace(/^#/, "");
    const parts = hash.split("/").filter(Boolean).map(decodeURIComponent);
    if (parts.length === 0) return { view: "library" };
    if (parts.length === 1) return { view: "series", seriesId: parts[0] };
    return { view: "chapter", seriesId: parts[0], chapterKey: parts[1] };
  }

  function seriesHref(id) {
    return `#/${encodeURIComponent(id)}`;
  }

  function chapterHref(id, number) {
    return `#/${encodeURIComponent(id)}/${encodeURIComponent(String(number))}`;
  }

  function loadPrefs() {
    const theme = localStorage.getItem(STORAGE.theme);
    const rawFont = localStorage.getItem(STORAGE.font);
    const font = rawFont == null || rawFont === "" ? NaN : Number(rawFont);
    state.theme = ["dark", "sepia", "light"].includes(theme) ? theme : "dark";
    state.fontSize = Number.isFinite(font) ? Math.min(FONT_MAX, Math.max(FONT_MIN, font)) : 18;
    applyPrefs();
  }

  function applyPrefs() {
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.style.setProperty("--read-size", `${state.fontSize}px`);
    els.fontLabel.textContent = String(state.fontSize);
    document.querySelectorAll("[data-theme-set]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.themeSet === state.theme);
    });
    const themeColor = { dark: "#0c0a09", sepia: "#efe4cf", light: "#f6f1ea" }[state.theme];
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", themeColor);
  }

  function setTheme(theme) {
    state.theme = theme;
    localStorage.setItem(STORAGE.theme, theme);
    applyPrefs();
  }

  function setFont(size) {
    state.fontSize = Math.min(FONT_MAX, Math.max(FONT_MIN, size));
    localStorage.setItem(STORAGE.font, String(state.fontSize));
    applyPrefs();
  }

  function readProgress(seriesId) {
    try {
      return JSON.parse(localStorage.getItem(STORAGE.progress(seriesId)) || "null");
    } catch {
      return null;
    }
  }

  function writeProgress(seriesId, payload) {
    localStorage.setItem(STORAGE.progress(seriesId), JSON.stringify(payload));
  }

  function hideAllViews() {
    els.library.hidden = true;
    els.series.hidden = true;
    els.chapter.hidden = true;
    els.error.hidden = true;
  }

  function showError(title, message) {
    hideAllViews();
    els.error.hidden = false;
    els.error.innerHTML = `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p><a class="btn btn-primary" href="#/">Voltar à biblioteca</a></p>`;
    document.title = "Webtoons";
    setChromeMode("browse");
  }

  function setChromeMode(mode) {
    const reading = mode === "read";
    document.body.classList.toggle("is-reading", reading);
    els.back.hidden = mode === "browse";
    els.readerNav.hidden = !reading;
    els.progress.hidden = !reading;
    els.jumpWrap.hidden = !reading;
    if (!reading) {
      setChromeVisible(true);
      els.topbarTitle.textContent = "";
    }
  }

  function setChromeVisible(visible) {
    state.chromeVisible = visible;
    els.topbar.classList.toggle("is-hidden", !visible);
    els.readerNav.classList.toggle("is-hidden", !visible);
    if (!visible) {
      els.settings.hidden = true;
      els.settingsBtn.setAttribute("aria-expanded", "false");
    }
  }

  function formatDate(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(date);
  }

  function isNew(iso) {
    if (!iso) return false;
    const time = new Date(iso).getTime();
    if (Number.isNaN(time)) return false;
    return Date.now() - time < NEW_MS;
  }

  function latestChapter(series) {
    const chapters = Array.isArray(series?.chapters) ? series.chapters.slice() : [];
    chapters.sort((a, b) => Number(a.number) - Number(b.number));
    return chapters[chapters.length - 1] || null;
  }

  function findChapter(series, key) {
    const chapters = Array.isArray(series?.chapters) ? series.chapters : [];
    return (
      chapters.find((ch) => String(ch.number) === String(key)) ||
      chapters.find((ch) => String(ch.id) === String(key)) ||
      null
    );
  }

  function resolveCover(seriesEntry, seriesData) {
    const fromLibrary = safeRelPath(seriesEntry?.cover);
    if (fromLibrary) return fromLibrary;
    const cover = safeRelPath(seriesData?.cover);
    if (!cover) return "";
    if (cover.startsWith("series/")) return cover;
    return joinPath("series", seriesEntry.id, cover);
  }

  async function loadLibrary() {
    if (!state.library) state.library = await fetchJson("data/library.json");
    return state.library;
  }

  async function loadSeries(entry) {
    if (state.seriesCache.has(entry.id)) return state.seriesCache.get(entry.id);
    const data = await fetchJson(entry.index);
    state.seriesCache.set(entry.id, data);
    return data;
  }

  async function loadChapter(seriesId, chapterMeta) {
    const key = `${seriesId}:${chapterMeta.id || chapterMeta.number}`;
    if (state.chapterCache.has(key)) return state.chapterCache.get(key);
    const file = safeRelPath(chapterMeta.file);
    const data = await fetchJson(joinPath("series", seriesId, file));
    state.chapterCache.set(key, data);
    return data;
  }

  function estimateMinutes(chapter) {
    const blocks = Array.isArray(chapter?.blocks) ? chapter.blocks : [];
    let words = 0;
    let images = 0;
    for (const block of blocks) {
      if (!block || typeof block !== "object") continue;
      if (block.type === "image") images += 1;
      if (block.type === "status") images += 1;
      if (typeof block.text === "string") words += block.text.trim().split(/\s+/).filter(Boolean).length;
      if (block.type === "status") {
        const rows = Array.isArray(block.rows) ? block.rows : [];
        for (const row of rows) {
          const chunk = `${row?.label || ""} ${row?.value || ""}`.trim();
          if (chunk) words += chunk.split(/\s+/).length;
        }
      }
    }
    const minutes = Math.max(1, Math.round(words / WORDS_PER_MIN + images * 0.12));
    return minutes;
  }

  function bindLazyImages(root) {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.querySelectorAll("img.lazy").forEach((img) => {
      const done = () => img.classList.add("is-loaded");
      if (reduce || img.complete) done();
      else {
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
      }
    });
  }

  async function renderLibrary() {
    const library = await loadLibrary();
    const seriesList = Array.isArray(library.series) ? library.series : [];
    const cards = [];
    for (const entry of seriesList) {
      let seriesData = null;
      try {
        seriesData = await loadSeries(entry);
      } catch {
        seriesData = { chapters: [] };
      }
      const latest = latestChapter(seriesData);
      const count = Array.isArray(seriesData.chapters) ? seriesData.chapters.length : 0;
      const cover = resolveCover(entry, seriesData);
      const genres = Array.isArray(entry.genres) ? entry.genres : [];
      cards.push(`
        <a class="card" href="${seriesHref(entry.id)}" data-testid="series-card" data-series="${escapeHtml(entry.id)}">
          <div class="card-cover">
            ${cover ? `<img src="${escapeHtml(cover)}" alt="${escapeHtml(entry.title)}" loading="lazy">` : ""}
            ${isNew(latest?.publishedAt) ? `<span class="badge-new" data-testid="badge-new">Novo</span>` : ""}
          </div>
          <div class="card-body">
            <h2>${escapeHtml(entry.title)}</h2>
            <p class="subtitle">${escapeHtml(entry.subtitle || "")}</p>
            <div class="meta-row">
              ${genres.map((g) => `<span class="chip">${escapeHtml(g)}</span>`).join("")}
              <span class="chip">${escapeHtml(entry.status || "")}</span>
              <span class="chip">${count} ${count === 1 ? "capítulo" : "capítulos"}</span>
            </div>
          </div>
        </a>
      `);
    }

    hideAllViews();
    els.library.hidden = false;
    els.library.innerHTML = `
      <header class="library-hero">
        <p class="kicker">Leitura vertical</p>
        <h1>Histórias para o escuro</h1>
        <p class="lead">Abra um volume, continue de onde parou e leia no celular ou no computador. Novos capítulos entram só com arquivos de dados.</p>
      </header>
      <div class="grid" data-testid="series-grid">
        ${cards.join("") || `<div class="empty"><h1>Nenhuma série ainda</h1><p>Adicione uma entrada em data/library.json.</p></div>`}
      </div>
    `;
    document.title = "Webtoons";
    setChromeMode("browse");
    window.scrollTo(0, 0);
  }

  async function renderSeries(seriesId) {
    const library = await loadLibrary();
    const entry = (library.series || []).find((item) => item.id === seriesId);
    if (!entry) {
      showError("Série não encontrada", "Essa história ainda não está na biblioteca.");
      return;
    }
    const series = await loadSeries(entry);
    const chapters = (series.chapters || []).slice().sort((a, b) => Number(b.number) - Number(a.number));
    const latest = latestChapter(series);
    const first = (series.chapters || []).slice().sort((a, b) => Number(a.number) - Number(b.number))[0];
    const progress = readProgress(seriesId);
    const continueChapter = progress?.chapter
      ? findChapter(series, progress.chapter)
      : null;
    const cover = resolveCover(entry, series);
    const startHref = continueChapter
      ? chapterHref(seriesId, continueChapter.number)
      : first
        ? chapterHref(seriesId, first.number)
        : seriesHref(seriesId);
    const startLabel = continueChapter ? "Continuar" : "Começar a ler";

    hideAllViews();
    els.series.hidden = false;
    els.series.innerHTML = `
      <header class="series-hero">
        <div class="series-hero-bg" style="${cover ? `background-image:url('${escapeHtml(cover)}')` : ""}"></div>
        <div class="series-hero-inner">
          <div class="series-cover">
            ${cover ? `<img src="${escapeHtml(cover)}" alt="${escapeHtml(series.title || entry.title)}">` : ""}
          </div>
          <div class="series-copy">
            <p class="kicker">${escapeHtml(entry.status || series.status || "")}</p>
            <h1 data-testid="series-title">${escapeHtml(series.title || entry.title)}</h1>
            <p class="subtitle">${escapeHtml(series.subtitle || entry.subtitle || "")}</p>
            <div class="meta-row">
              ${(entry.genres || []).map((g) => `<span class="chip">${escapeHtml(g)}</span>`).join("")}
              <span class="chip">${chapters.length} ${chapters.length === 1 ? "capítulo" : "capítulos"}</span>
            </div>
            <p class="synopsis">${escapeHtml(series.synopsis || entry.synopsis || "")}</p>
            <div class="series-actions">
              <a class="btn btn-primary" href="${startHref}" data-testid="start-reading">${startLabel}</a>
              ${latest ? `<a class="btn btn-ghost" href="${chapterHref(seriesId, latest.number)}" data-testid="latest-chapter">Capítulo mais recente</a>` : ""}
            </div>
          </div>
        </div>
      </header>
      <div class="chapter-list">
        <h2>Capítulos</h2>
        ${chapters
          .map((ch) => {
            const latestMark = latest && Number(ch.number) === Number(latest.number);
            return `
              <a class="chapter-item${latestMark ? " is-latest" : ""}" href="${chapterHref(seriesId, ch.number)}" data-testid="chapter-link" data-chapter="${escapeHtml(ch.number)}">
                <div>
                  <strong>${escapeHtml(ch.number)}. ${escapeHtml(ch.title || `Capítulo ${ch.number}`)}</strong>
                  <span>${escapeHtml(formatDate(ch.publishedAt))}</span>
                </div>
                ${latestMark ? `<span class="latest-pill">Mais recente</span>` : ""}
              </a>
            `;
          })
          .join("")}
      </div>
    `;
    document.title = `${series.title || entry.title} · Webtoons`;
    els.topbarTitle.textContent = series.title || entry.title;
    setChromeMode("series");
    window.scrollTo(0, 0);
  }

  function renderBlock(block, seriesId, chapterMeta) {
    if (!block || typeof block !== "object") return "";
    const type = block.type;
    if (type === "text") {
      return `<p class="block-text" data-testid="block-text">${escapeHtml(block.text || "")}</p>`;
    }
    if (type === "dialogue") {
      return `<p class="block-dialogue" data-testid="block-dialogue">${escapeHtml(block.text || "")}</p>`;
    }
    if (type === "emphasis") {
      return `<p class="block-emphasis" data-testid="block-emphasis">${escapeHtml(block.text || "")}</p>`;
    }
    if (type === "break") {
      return `<div class="block-break" data-testid="block-break" aria-hidden="true">❖</div>`;
    }
    if (type === "end") {
      return `<p class="block-end" data-testid="block-end">${escapeHtml(block.text || "Fim do capítulo")}</p>`;
    }
    if (type === "image") {
      const src = safeRelPath(block.src);
      if (!src) return "";
      const layout = ["hero", "full", "panel", "tall"].includes(block.layout) ? block.layout : "full";
      const chapterDir = safeRelPath(chapterMeta.file).split("/").slice(0, -1).join("/") || chapterMeta.id;
      const url = joinPath("series", seriesId, chapterDir, src);
      const caption = block.caption
        ? `<figcaption class="block-caption">${escapeHtml(block.caption)}</figcaption>`
        : "";
      const loading = layout === "hero" ? "eager" : "lazy";
      return `
        <figure class="block-figure layout-${layout}" data-testid="block-image">
          <img class="lazy" src="${escapeHtml(url)}" alt="${escapeHtml(block.alt || "")}" loading="${loading}" decoding="async">
          ${caption}
        </figure>
      `;
    }
    if (type === "system") {
      const text = String(block.text || "").trim();
      if (!text) return "";
      return `
        <div class="system-toast" data-testid="block-system" data-materialize>
          <span class="system-toast-mark" aria-hidden="true">!</span>
          <p>${escapeHtml(text)}</p>
        </div>
      `;
    }
    if (type === "status") {
      return renderStatus(block);
    }
    return "";
  }

  function clampBar(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return null;
    return Math.min(1, Math.max(0, num));
  }

  function highlightSet(block) {
    const list = Array.isArray(block.highlight) ? block.highlight : [];
    return new Set(list.map((item) => String(item)));
  }

  function renderStatus(block) {
    const title = String(block.title || "STATUS");
    const rows = Array.isArray(block.rows) ? block.rows : [];
    const sections = Array.isArray(block.sections) ? block.sections : [];
    const highlights = highlightSet(block);
    const note = typeof block.note === "string" ? block.note.trim() : "";
    const rowHtml = rows
      .map((row, index) => {
        if (!row || typeof row !== "object") return "";
        const label = String(row.label ?? "");
        const value = String(row.value ?? "");
        if (!label && !value) return "";
        const bar = clampBar(row.bar);
        const flagged = highlights.has(label) || highlights.has(value);
        const barHtml =
          bar == null
            ? ""
            : `<span class="status-bar" aria-hidden="true"><span style="--bar:${(bar * 100).toFixed(1)}%"></span></span>`;
        return `
          <div class="status-row${flagged ? " is-highlight" : ""}" style="--i:${index}" data-testid="status-row"${flagged ? ' data-highlight="true"' : ""}>
            <dt>${escapeHtml(label)}</dt>
            <dd>${escapeHtml(value)}${barHtml}</dd>
          </div>
        `;
      })
      .join("");
    const sectionHtml = sections
      .map((section) => {
        if (!section || typeof section !== "object") return "";
        const items = Array.isArray(section.items) ? section.items : [];
        return `
          <section class="status-section" data-testid="status-section">
            <h3>${escapeHtml(section.title || "")}</h3>
            <ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
          </section>
        `;
      })
      .join("");
    return `
      <aside class="status-window" data-testid="block-status" data-materialize>
        <span class="status-grid" aria-hidden="true"></span>
        <span class="status-scan" aria-hidden="true"></span>
        <span class="status-corner tl" aria-hidden="true"></span>
        <span class="status-corner tr" aria-hidden="true"></span>
        <span class="status-corner bl" aria-hidden="true"></span>
        <span class="status-corner br" aria-hidden="true"></span>
        <header class="status-head">
          <span class="status-kicker">SYSTEM</span>
          <h2 class="status-title">${escapeHtml(title)}</h2>
        </header>
        <dl class="status-rows">${rowHtml}</dl>
        ${sectionHtml}
        ${note ? `<p class="status-note">${escapeHtml(note)}</p>` : ""}
      </aside>
    `;
  }

  function materialize(el) {
    if (!el || el.classList.contains("is-visible")) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.classList.add("is-visible");
    if (reduce) {
      el.classList.add("is-live");
      return;
    }
    el.classList.add("is-glitch");
    window.setTimeout(() => {
      el.classList.remove("is-glitch");
      el.classList.add("is-live");
    }, 460);
  }

  function bindMaterialize(root) {
    if (state.materializeObserver) {
      state.materializeObserver.disconnect();
      state.materializeObserver = null;
    }
    const nodes = [...root.querySelectorAll("[data-materialize]")];
    if (!nodes.length) return;
    if (!("IntersectionObserver" in window)) {
      nodes.forEach(materialize);
      return;
    }
    state.materializeObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            materialize(entry.target);
            state.materializeObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.28, rootMargin: "0px 0px -8% 0px" }
    );
    nodes.forEach((node) => state.materializeObserver.observe(node));
  }

  function fillChapterJump(series, current) {
    const chapters = (series.chapters || []).slice().sort((a, b) => Number(a.number) - Number(b.number));
    els.jump.innerHTML = chapters
      .map(
        (ch) =>
          `<option value="${escapeHtml(ch.number)}"${Number(ch.number) === Number(current.number) ? " selected" : ""}>${escapeHtml(ch.number)}. ${escapeHtml(ch.title || "")}</option>`
      )
      .join("");
  }

  async function renderChapter(seriesId, chapterKey) {
    const library = await loadLibrary();
    const entry = (library.series || []).find((item) => item.id === seriesId);
    if (!entry) {
      showError("Série não encontrada", "Essa história ainda não está na biblioteca.");
      return;
    }
    const series = await loadSeries(entry);
    const meta = findChapter(series, chapterKey);
    if (!meta) {
      showError("Capítulo não encontrado", "Esse capítulo ainda não foi publicado.");
      return;
    }
    const chapter = await loadChapter(seriesId, meta);
    const chapters = (series.chapters || []).slice().sort((a, b) => Number(a.number) - Number(b.number));
    const index = chapters.findIndex((ch) => Number(ch.number) === Number(meta.number));
    const prev = index > 0 ? chapters[index - 1] : null;
    const next = index >= 0 && index < chapters.length - 1 ? chapters[index + 1] : null;
    const minutes = estimateMinutes(chapter);
    const blocks = Array.isArray(chapter.blocks) ? chapter.blocks : [];

    state.currentSeries = series;
    state.currentChapterMeta = meta;

    hideAllViews();
    els.chapter.hidden = false;
    els.chapter.innerHTML = `
      <header class="chapter-head">
        <p class="kicker">${escapeHtml(series.title || entry.title)} · Capítulo ${escapeHtml(meta.number)}</p>
        <h1 data-testid="chapter-title">${escapeHtml(chapter.title || meta.title || "")}</h1>
        <p class="read-time" data-testid="read-time">${minutes} min de leitura</p>
      </header>
      <article class="reader" data-testid="reader">
        ${blocks.map((block) => renderBlock(block, seriesId, meta)).join("")}
      </article>
    `;
    bindLazyImages(els.chapter);
    bindMaterialize(els.chapter);
    fillChapterJump(series, meta);
    els.prev.disabled = !prev;
    els.next.disabled = !next;
    els.prev.dataset.href = prev ? chapterHref(seriesId, prev.number) : "";
    els.next.dataset.href = next ? chapterHref(seriesId, next.number) : "";
    els.navMeta.textContent = `${meta.number} / ${chapters.length}`;
    document.title = `${chapter.title || meta.title} · ${series.title || entry.title}`;
    els.topbarTitle.textContent = `${series.title || entry.title} · ${meta.number}`;
    setChromeMode("read");
    setChromeVisible(true);

    const progress = readProgress(seriesId);
    const restore = progress && String(progress.chapter) === String(meta.number) ? Number(progress.scrollY) || 0 : 0;
    requestAnimationFrame(() => {
      window.scrollTo(0, restore);
      updateProgressBar();
    });
    writeProgress(seriesId, {
      chapter: meta.number,
      scrollY: restore,
      updatedAt: new Date().toISOString(),
    });
  }

  function updateProgressBar() {
    const doc = document.documentElement;
    const max = Math.max(1, doc.scrollHeight - window.innerHeight);
    const ratio = Math.min(1, Math.max(0, window.scrollY / max));
    els.progressBar.style.width = `${(ratio * 100).toFixed(2)}%`;
  }

  function scheduleSaveProgress() {
    if (state.route.view !== "chapter" || !state.route.seriesId || !state.currentChapterMeta) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => {
      writeProgress(state.route.seriesId, {
        chapter: state.currentChapterMeta.number,
        scrollY: window.scrollY,
        updatedAt: new Date().toISOString(),
      });
    }, 120);
  }

  async function renderRoute() {
    state.route = parseHash();
    try {
      if (state.route.view === "library") await renderLibrary();
      else if (state.route.view === "series") await renderSeries(state.route.seriesId);
      else await renderChapter(state.route.seriesId, state.route.chapterKey);
    } catch (err) {
      console.error(err);
      showError("Não foi possível abrir", "Tente de novo em instantes.");
    }
  }

  function onScroll() {
    if (state.ticking) return;
    state.ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      if (state.route.view === "chapter") {
        updateProgressBar();
        scheduleSaveProgress();
        const delta = y - state.lastScrollY;
        if (!els.settings.hidden) {
          setChromeVisible(true);
        } else if (y < 24) {
          setChromeVisible(true);
        } else if (delta > 8) {
          setChromeVisible(false);
        } else if (delta < -8) {
          setChromeVisible(true);
        }
      }
      state.lastScrollY = y;
      state.ticking = false;
    });
  }

  function bindUi() {
    els.back.addEventListener("click", () => {
      if (state.route.view === "chapter") location.hash = seriesHref(state.route.seriesId);
      else location.hash = "#/";
    });
    els.settingsBtn.addEventListener("click", () => {
      const open = els.settings.hidden;
      els.settings.hidden = !open;
      els.settingsBtn.setAttribute("aria-expanded", String(open));
      setChromeVisible(true);
    });
    document.querySelectorAll("[data-theme-set]").forEach((btn) => {
      btn.addEventListener("click", () => setTheme(btn.dataset.themeSet));
    });
    els.fontDown.addEventListener("click", () => setFont(state.fontSize - FONT_STEP));
    els.fontUp.addEventListener("click", () => setFont(state.fontSize + FONT_STEP));
    els.jump.addEventListener("change", () => {
      if (state.route.seriesId) location.hash = chapterHref(state.route.seriesId, els.jump.value);
    });
    els.prev.addEventListener("click", () => {
      if (els.prev.dataset.href) location.hash = els.prev.dataset.href;
    });
    els.next.addEventListener("click", () => {
      if (els.next.dataset.href) location.hash = els.next.dataset.href;
    });
    document.getElementById("conteudo").addEventListener("click", (event) => {
      if (state.route.view !== "chapter") return;
      if (event.target.closest("a, button, select, summary")) return;
      setChromeVisible(!state.chromeVisible);
    });
    window.addEventListener("hashchange", renderRoute);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", updateProgressBar);
  }

  loadPrefs();
  bindUi();
  renderRoute();
})();
