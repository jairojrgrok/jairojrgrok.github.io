(function () {
  "use strict";

  var AUTO_KEY = "piadas-auto-advance";
  var catalog = { jokes: [], palette: [], speakers: {}, narrator: "Narradora", autoAdvanceMs: 1800 };
  var jokes = [];
  var currentIndex = -1;
  var revealedPunch = false;
  var autoAdvance = true;
  var advanceTimer = null;
  var userHoldScroll = false;
  var holdTimer = null;
  var lastActive = -1;
  var HOLD_MS = 2800;

  var homeEl = document.getElementById("home");
  var playerEl = document.getElementById("player");
  var gridEl = document.getElementById("grid");
  var heroEl = document.getElementById("hero");
  var leadEl = document.getElementById("lead");
  var titleEl = document.getElementById("joke-title");
  var imageEl = document.getElementById("joke-image");
  var transcriptEl = document.getElementById("transcript");
  var punchWaitEl = document.getElementById("punch-wait");
  var statusEl = document.getElementById("status");
  var counterEl = document.getElementById("counter");
  var progressEl = document.getElementById("progress-bar");
  var pauseBtn = document.getElementById("btn-pause");
  var autoBtn = document.getElementById("btn-auto");
  var continueBtn = document.getElementById("btn-continue");
  var pendingContinue = -1;

  function jokeById(id) {
    for (var i = 0; i < jokes.length; i++) {
      if (jokes[i].id === id) return i;
    }
    return -1;
  }

  function parseHash() {
    return String(location.hash || "").replace(/^#\/?/, "") || "";
  }

  function setHash(id, replace) {
    var next = id ? "#/" + id : "#/";
    if (location.hash === next) return;
    if (replace) history.replaceState({ id: id || "" }, "", next);
    else history.pushState({ id: id || "" }, "", next);
  }

  function hashName(name) {
    var hash = 0;
    for (var i = 0; i < name.length; i++) {
      hash = ((hash << 5) - hash) + name.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }

  function qualityWord(stars) {
    if (stars < 3) return "Precisa melhorar";
    if (stars < 4) return "Mais ou menos";
    if (stars < 4.5) return "Boa";
    if (stars < 5) return "Top";
    return "Ótima";
  }

  function starText(stars) {
    var full = Math.floor(stars);
    var half = stars - full >= 0.5;
    var out = "";
    for (var i = 0; i < 5; i++) {
      if (i < full) out += "★";
      else if (i === full && half) out += "½";
      else out += "☆";
    }
    return out;
  }

  function fillQuality(el, joke) {
    var stars = joke && joke.quality ? Number(joke.quality.stars) : NaN;
    if (!el) return;
    if (!isFinite(stars)) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    var label = "Qualidade do áudio: " + String(stars).replace(".", ",") + " de 5. " + qualityWord(stars);
    el.hidden = false;
    el.setAttribute("aria-label", label);
    el.textContent = "Qualidade do áudio " + starText(stars) + " " + qualityWord(stars);
  }

  function addedTime(joke) {
    if (!joke || joke.addedAt == null || joke.addedAt === "") return null;
    var time = Date.parse(String(joke.addedAt));
    return isFinite(time) ? time : null;
  }

  function newForDays() {
    var days = Number(catalog.newForDays);
    if (!isFinite(days) || days < 0) return 7;
    return days;
  }

  function isNewJoke(joke, now) {
    if (!joke) return false;
    if (joke.new === true) return true;
    if (joke.new === false) return false;
    var time = addedTime(joke);
    if (time == null) return false;
    var age = (now == null ? Date.now() : now) - time;
    return age < newForDays() * 24 * 60 * 60 * 1000;
  }

  function sortJokes(list) {
    return (list || []).map(function (joke, index) {
      return { joke: joke, index: index, time: addedTime(joke) };
    }).sort(function (a, b) {
      var aDated = a.time != null;
      var bDated = b.time != null;
      if (aDated && bDated && a.time !== b.time) return b.time - a.time;
      if (aDated !== bDated) return aDated ? -1 : 1;
      return a.index - b.index;
    }).map(function (item) {
      return item.joke;
    });
  }

  function makeNewBadge(testid) {
    var badge = document.createElement("span");
    badge.className = "new-badge";
    badge.dataset.testid = testid;
    badge.textContent = "Nova piada";
    return badge;
  }

  function jokeGenres(joke) {
    var raw = joke && joke.genres;
    if (!raw) return [];
    if (typeof raw === "string") raw = [raw];
    if (!Array.isArray(raw)) return [];
    var out = [];
    raw.forEach(function (id) {
      id = String(id || "").trim().toLowerCase();
      if (id && out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }

  function genreLabel(id) {
    var labels = catalog.genreLabels || {};
    if (labels[id]) return String(labels[id]);
    return id.charAt(0).toUpperCase() + id.slice(1);
  }

  function makeGenreTag(id, testid) {
    var tag = document.createElement("span");
    tag.className = "genre-tag";
    tag.dataset.testid = testid;
    tag.dataset.genre = id;
    tag.textContent = genreLabel(id);
    return tag;
  }

  function fillPlayerGenres(joke) {
    var host = titleEl.parentNode;
    if (!host) return;
    var old = host.querySelectorAll(".genre-tag");
    for (var i = 0; i < old.length; i++) old[i].remove();
    jokeGenres(joke).forEach(function (id, index) {
      var tag = makeGenreTag(id, index === 0 ? "player-genre" : "player-genre-" + id);
      host.insertBefore(tag, titleEl);
    });
  }

  function fillPlayerNewBadge(joke) {
    var host = titleEl.parentNode;
    if (!host) return;
    var current = host.querySelector(".new-badge");
    if (current) current.remove();
    if (isNewJoke(joke)) host.insertBefore(makeNewBadge("player-new-badge"), titleEl);
  }

  function paintFor(joke, speaker) {
    var narrator = catalog.narrator || "Narradora";
    if (speaker === narrator && catalog.speakers && catalog.speakers[narrator]) {
      return catalog.speakers[narrator];
    }
    if (joke.speakers && joke.speakers[speaker]) return joke.speakers[speaker];
    if (catalog.speakers && catalog.speakers[speaker]) return catalog.speakers[speaker];
    var palette = catalog.palette || [];
    if (!palette.length) {
      return {
        background: "#f4efe6",
        color: "#2c2118",
        activeBackground: "#ead9b8",
        activeColor: "#2c2118"
      };
    }
    return palette[hashName(speaker) % palette.length];
  }

  function applyPaint(el, paint, active) {
    el.style.background = active ? paint.activeBackground : paint.background;
    el.style.color = active ? paint.activeColor : paint.color;
    el.style.borderColor = active ? paint.activeColor : "transparent";
  }

  function readAutoAdvance() {
    try {
      var stored = localStorage.getItem(AUTO_KEY);
      if (stored === "0") return false;
      if (stored === "1") return true;
    } catch (e) {}
    return true;
  }

  function writeAutoAdvance(on) {
    autoAdvance = !!on;
    try { localStorage.setItem(AUTO_KEY, autoAdvance ? "1" : "0"); } catch (e) {}
    autoBtn.setAttribute("aria-pressed", autoAdvance ? "true" : "false");
    autoBtn.textContent = autoAdvance ? "Avanço automático: ligado" : "Avanço automático: desligado";
  }

  function cancelAdvance() {
    if (advanceTimer) {
      clearTimeout(advanceTimer);
      advanceTimer = null;
    }
    if (Piadas.audio.isHoldingSession && Piadas.audio.isHoldingSession()) {
      Piadas.audio.pause();
    }
  }

  function renderGrid() {
    gridEl.innerHTML = "";
    jokes.forEach(function (joke, index) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "card";
      btn.dataset.testid = "card-" + joke.id;
      btn.dataset.id = joke.id;
      var fresh = isNewJoke(joke);
      var genres = jokeGenres(joke);
      var genreNames = genres.map(genreLabel).join(", ");
      btn.setAttribute("aria-label", "Ouvir a piada " + joke.title + (genreNames ? ". " + genreNames : "") + (fresh ? ". Nova piada" : ""));
      btn.innerHTML = '<img alt="" loading="lazy" decoding="async"><strong></strong><span class="blurb"></span><em class="quality" hidden></em>';
      btn.querySelector("img").src = joke.image;
      btn.querySelector("img").alt = joke.imageAlt || joke.title;
      btn.querySelector("strong").textContent = joke.title;
      btn.querySelector(".blurb").textContent = joke.blurb;
      fillQuality(btn.querySelector(".quality"), joke);
      genres.forEach(function (id) {
        btn.insertBefore(makeGenreTag(id, "genre-" + joke.id + "-" + id), btn.querySelector("strong"));
      });
      if (fresh) btn.insertBefore(makeNewBadge("new-badge-" + joke.id), btn.querySelector("strong"));
      btn.addEventListener("click", function () {
        openJoke(index, true);
      });
      gridEl.appendChild(btn);
    });
  }

  function showHome(updateHash) {
    cancelAdvance();
    Piadas.audio.stop();
    currentIndex = -1;
    revealedPunch = false;
    lastActive = -1;
    hideContinue();
    homeEl.hidden = false;
    playerEl.hidden = true;
    heroEl.hidden = false;
    document.body.dataset.screen = "home";
    if (updateHash) setHash("", false);
    var first = gridEl.querySelector(".card");
    if (first) first.focus();
  }

  function lineEl(joke, line, index) {
    var p = document.createElement("p");
    p.className = "line" + (line.punch ? " punch" : "");
    p.dataset.index = String(index);
    p.dataset.punch = line.punch ? "true" : "false";
    p.dataset.speaker = line.speaker;
    p.innerHTML = '<span class="who"></span><span class="txt"></span>';
    p.querySelector(".who").textContent = line.speaker;
    p.querySelector(".txt").textContent = line.text;
    if (line.punch) p.hidden = true;
    applyPaint(p, paintFor(joke, line.speaker), false);
    return p;
  }

  function buildTranscript(joke) {
    transcriptEl.innerHTML = "";
    joke.lines.forEach(function (line, index) {
      transcriptEl.appendChild(lineEl(joke, line, index));
    });
    transcriptEl.scrollTop = 0;
    clearHold();
    lastActive = -1;
  }

  function clearHold() {
    userHoldScroll = false;
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function activeLine() {
    var nodes = transcriptEl.querySelectorAll(".line");
    if (lastActive < 0 || !nodes[lastActive]) return null;
    return nodes[lastActive];
  }

  function holdFollow() {
    userHoldScroll = true;
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = setTimeout(function () {
      holdTimer = null;
      userHoldScroll = false;
      followActive(activeLine());
    }, HOLD_MS);
  }

  function followActive(activeEl) {
    if (!activeEl || userHoldScroll) return;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var top = activeEl.offsetTop - (transcriptEl.clientHeight / 2) + (activeEl.offsetHeight / 2);
    if (transcriptEl.scrollTo) {
      transcriptEl.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
    } else {
      transcriptEl.scrollTop = Math.max(0, top);
    }
  }

  function renderTranscript(joke, time) {
    var punchAt = joke.punchAt || 0;
    revealedPunch = time + 0.02 >= punchAt;
    var active = -1;
    var nodes = transcriptEl.querySelectorAll(".line");
    joke.lines.forEach(function (line, index) {
      var el = nodes[index];
      if (!el) return;
      if (line.punch) el.hidden = !revealedPunch;
      var isNow = time >= line.start && time < line.end + 0.05;
      el.classList.toggle("now", isNow);
      applyPaint(el, paintFor(joke, line.speaker), isNow);
      if (isNow) active = index;
    });
    punchWaitEl.hidden = revealedPunch;
    if (active !== lastActive) {
      lastActive = active;
      if (active >= 0) followActive(nodes[active]);
    }
  }

  function updatePauseLabel() {
    var paused = Piadas.audio.isPaused();
    pauseBtn.textContent = paused ? "Continuar" : "Pausar";
    pauseBtn.setAttribute("aria-pressed", paused ? "true" : "false");
  }

  function hideContinue() {
    pendingContinue = -1;
    if (continueBtn) continueBtn.hidden = true;
  }

  function showContinue(index, message) {
    pendingContinue = index;
    statusEl.textContent = message || "Toque para continuar";
    if (continueBtn) {
      continueBtn.hidden = false;
      continueBtn.focus();
    }
  }

  function preloadAround(index) {
    var next = jokes[index + 1];
    if (next) Piadas.audio.prepareJoke(next);
  }

  function openJoke(index, fromUser) {
    if (index < 0 || index >= jokes.length) return;
    cancelAdvance();
    hideContinue();
    var joke = jokes[index];
    currentIndex = index;
    revealedPunch = false;
    homeEl.hidden = true;
    playerEl.hidden = false;
    heroEl.hidden = true;
    document.body.dataset.screen = "player";
    titleEl.textContent = joke.title;
    fillPlayerNewBadge(joke);
    fillPlayerGenres(joke);
    fillQuality(document.getElementById("player-quality"), joke);
    imageEl.src = joke.image;
    imageEl.alt = joke.imageAlt || joke.title;
    counterEl.textContent = (index + 1) + " de " + jokes.length;
    statusEl.textContent = "Ouvindo a piada…";
    progressEl.style.width = "0%";
    buildTranscript(joke);
    renderTranscript(joke, 0);
    if (fromUser) setHash(joke.id, false);
    Piadas.audio.playJoke(joke);
    preloadAround(index);
    pauseBtn.textContent = "Pausar";
    pauseBtn.setAttribute("aria-pressed", "false");
    document.getElementById("btn-back").focus();
  }

  function currentJoke() {
    return currentIndex >= 0 ? jokes[currentIndex] : null;
  }

  function go(delta) {
    if (!jokes.length) return;
    cancelAdvance();
    var next = currentIndex < 0 ? 0 : (currentIndex + delta + jokes.length) % jokes.length;
    openJoke(next, true);
  }

  function scheduleAdvance() {
    cancelAdvance();
    if (!autoAdvance) {
      statusEl.textContent = "Fim da piada. Pode rir.";
      return;
    }
    if (currentIndex >= jokes.length - 1) {
      statusEl.textContent = "Fim das piadas. Pode rir.";
      return;
    }
    statusEl.textContent = "Próxima piada em instantes…";
    var nextJoke = jokes[currentIndex + 1];
    Piadas.audio.prepareJoke(nextJoke);
    Piadas.audio.holdSession();
    var wait = Number(catalog.autoAdvanceMs) || 1800;
    var from = currentIndex;
    advanceTimer = setTimeout(function () {
      advanceTimer = null;
      if (currentIndex !== from) return;
      if (document.body.dataset.screen !== "player") return;
      if (!Piadas.audio.isClipReady(nextJoke)) {
        if (Piadas.audio.isHoldingSession()) Piadas.audio.pause();
        showContinue(from + 1, "Toque para continuar");
        return;
      }
      openJoke(from + 1, true);
    }, wait);
  }

  Piadas.audio.on(function (event) {
    var joke = currentJoke();
    if (!joke) return;
    if (event.type === "time" && event.id === joke.id) {
      var dur = event.duration || joke.duration || 1;
      progressEl.style.width = Math.max(0, Math.min(100, (event.currentTime / dur) * 100)) + "%";
      renderTranscript(joke, event.currentTime);
      updatePauseLabel();
    }
    if (event.type === "ended" && event.id === joke.id) {
      renderTranscript(joke, joke.duration || 999);
      pauseBtn.textContent = "Continuar";
      progressEl.style.width = "100%";
      scheduleAdvance();
    }
    if (event.type === "blocked") {
      showContinue(currentIndex, "Toque para continuar");
    }
    if (event.type === "error") {
      statusEl.textContent = "Não deu para tocar esta narração.";
    }
  });

  transcriptEl.addEventListener("wheel", holdFollow, { passive: true });
  transcriptEl.addEventListener("touchstart", holdFollow, { passive: true });
  transcriptEl.addEventListener("touchmove", holdFollow, { passive: true });
  transcriptEl.addEventListener("keydown", function (event) {
    var key = event.key;
    if (key === "ArrowUp" || key === "ArrowDown" || key === "PageUp" || key === "PageDown" || key === "Home" || key === "End") {
      holdFollow();
      event.stopPropagation();
    }
  });

  continueBtn.addEventListener("click", function () {
    var index = pendingContinue >= 0 ? pendingContinue : currentIndex;
    hideContinue();
    if (index < 0) return;
    if (index !== currentIndex) {
      openJoke(index, true);
      return;
    }
    var joke = currentJoke();
    if (!joke) return;
    if (Piadas.audio.getPlayer().ended || Piadas.audio.currentTime() < 0.05) Piadas.audio.playJoke(joke);
    else Piadas.audio.resume();
    statusEl.textContent = "Ouvindo a piada…";
    updatePauseLabel();
  });
  document.getElementById("btn-back").addEventListener("click", function () {
    showHome(true);
  });
  pauseBtn.addEventListener("click", function () {
    if (!currentJoke()) return;
    cancelAdvance();
    if (Piadas.audio.isPaused()) Piadas.audio.resume();
    else Piadas.audio.pause();
    statusEl.textContent = Piadas.audio.isPaused() ? "Narração pausada." : "Ouvindo a piada…";
    updatePauseLabel();
  });
  document.getElementById("btn-replay").addEventListener("click", function () {
    var joke = currentJoke();
    if (!joke) return;
    cancelAdvance();
    revealedPunch = false;
    Piadas.audio.replay(joke);
    statusEl.textContent = "Ouvindo a piada…";
    buildTranscript(joke);
    renderTranscript(joke, 0);
    updatePauseLabel();
  });
  document.getElementById("btn-prev").addEventListener("click", function () { go(-1); });
  document.getElementById("btn-next").addEventListener("click", function () { go(1); });
  autoBtn.addEventListener("click", function () {
    writeAutoAdvance(!autoAdvance);
    if (!autoAdvance) cancelAdvance();
  });

  document.addEventListener("keydown", function (event) {
    if (event.target && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA")) return;
    if (document.body.dataset.screen === "player") {
      if (event.key === "Escape") {
        event.preventDefault();
        showHome(true);
      } else if (event.key === " " || event.key === "k") {
        event.preventDefault();
        pauseBtn.click();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        go(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(-1);
      } else if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        document.getElementById("btn-replay").click();
      }
    }
  });

  window.addEventListener("popstate", function () {
    var id = parseHash();
    if (!id) {
      if (currentIndex >= 0) showHome(false);
      return;
    }
    var index = jokeById(id);
    if (index >= 0 && index !== currentIndex) openJoke(index, false);
    else if (index < 0) showHome(false);
  });

  window.Piadas = window.Piadas || {};
  window.Piadas.app = {
    getJokes: function () { return jokes.slice(); },
    getCatalog: function () { return catalog; },
    isNewJoke: isNewJoke,
    sortJokes: sortJokes,
    getCurrentIndex: function () { return currentIndex; },
    isPunchRevealed: function () { return revealedPunch; },
    getScreen: function () { return document.body.dataset.screen || "home"; },
    isAutoAdvance: function () { return autoAdvance; },
    hasPendingAdvance: function () { return !!advanceTimer; },
    isHoldingScroll: function () { return userHoldScroll; },
    paintFor: paintFor
  };

  writeAutoAdvance(readAutoAdvance());

  function start(data) {
    catalog = data || {};
    jokes = sortJokes(catalog.jokes || []);
    if (catalog.lead) leadEl.textContent = catalog.lead;
    if (catalog.title) document.title = catalog.title;
    renderGrid();
    document.body.dataset.ready = "true";
    var id = parseHash();
    var index = jokeById(id);
    if (index >= 0) openJoke(index, false);
    else {
      if (id) setHash("", true);
      document.body.dataset.screen = "home";
    }
  }

  if (window.PIADAS_CATALOG) {
    start(window.PIADAS_CATALOG);
  } else {
    fetch("data/jokes.json")
      .then(function (res) {
        if (!res.ok) throw new Error("catalog");
        return res.json();
      })
      .then(start)
      .catch(function () {
        gridEl.textContent = "Não deu para abrir as piadas agora.";
      });
  }
})();
