(function () {
  "use strict";

  var jokes = [];
  var currentIndex = -1;
  var revealedPunch = false;

  var homeEl = document.getElementById("home");
  var playerEl = document.getElementById("player");
  var gridEl = document.getElementById("grid");
  var heroEl = document.getElementById("hero");
  var titleEl = document.getElementById("joke-title");
  var imageEl = document.getElementById("joke-image");
  var transcriptEl = document.getElementById("transcript");
  var punchWaitEl = document.getElementById("punch-wait");
  var statusEl = document.getElementById("status");
  var counterEl = document.getElementById("counter");
  var progressEl = document.getElementById("progress-bar");
  var pauseBtn = document.getElementById("btn-pause");

  function jokeById(id) {
    for (var i = 0; i < jokes.length; i++) {
      if (jokes[i].id === id) return i;
    }
    return -1;
  }

  function parseHash() {
    var hash = String(location.hash || "").replace(/^#\/?/, "");
    return hash || "";
  }

  function setHash(id) {
    var next = id ? "#/" + id : "#/";
    if (location.hash !== next) history.pushState({ id: id || "" }, "", next);
  }

  function renderGrid() {
    gridEl.innerHTML = "";
    jokes.forEach(function (joke, index) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "card";
      btn.dataset.testid = "card-" + joke.id;
      btn.dataset.id = joke.id;
      btn.setAttribute("aria-label", "Ouvir a piada " + joke.title);
      btn.innerHTML = '<img src="' + joke.image + '" alt=""><strong></strong><span></span>';
      btn.querySelector("img").alt = joke.imageAlt || joke.title;
      btn.querySelector("strong").textContent = joke.title;
      btn.querySelector("span").textContent = joke.blurb;
      btn.addEventListener("click", function () {
        openJoke(index, true);
      });
      gridEl.appendChild(btn);
    });
  }

  function showHome(updateHash) {
    Piadas.audio.stop();
    currentIndex = -1;
    revealedPunch = false;
    homeEl.hidden = false;
    playerEl.hidden = true;
    heroEl.hidden = false;
    document.body.dataset.screen = "home";
    if (updateHash) setHash("");
    var first = gridEl.querySelector(".card");
    if (first) first.focus();
  }

  function lineEl(line, index) {
    var p = document.createElement("p");
    p.className = "line" + (line.punch ? " punch" : "");
    p.dataset.index = String(index);
    p.dataset.punch = line.punch ? "true" : "false";
    p.innerHTML = '<span class="who"></span><span class="txt"></span>';
    p.querySelector(".who").textContent = line.speaker;
    p.querySelector(".txt").textContent = line.text;
    return p;
  }

  function renderTranscript(joke, time) {
    var punchAt = joke.punchAt || 0;
    revealedPunch = time + 0.02 >= punchAt;
    transcriptEl.innerHTML = "";
    joke.lines.forEach(function (line, index) {
      if (line.punch && !revealedPunch) return;
      var el = lineEl(line, index);
      if (time >= line.start && time < line.end + 0.05) el.classList.add("now");
      transcriptEl.appendChild(el);
    });
    punchWaitEl.hidden = revealedPunch;
  }

  function updatePauseLabel() {
    var paused = Piadas.audio.isPaused();
    pauseBtn.textContent = paused ? "Continuar" : "Pausar";
    pauseBtn.setAttribute("aria-pressed", paused ? "true" : "false");
  }

  function openJoke(index, fromUser) {
    if (index < 0 || index >= jokes.length) return;
    var joke = jokes[index];
    currentIndex = index;
    revealedPunch = false;
    homeEl.hidden = true;
    playerEl.hidden = false;
    heroEl.hidden = true;
    document.body.dataset.screen = "player";
    titleEl.textContent = joke.title;
    imageEl.src = joke.image;
    imageEl.alt = joke.imageAlt || joke.title;
    counterEl.textContent = (index + 1) + " de " + jokes.length;
    statusEl.textContent = "Ouvindo a piada…";
    progressEl.style.width = "0%";
    renderTranscript(joke, 0);
    if (fromUser) setHash(joke.id);
    Piadas.audio.playJoke(joke);
    pauseBtn.textContent = "Pausar";
    pauseBtn.setAttribute("aria-pressed", "false");
    document.getElementById("btn-back").focus();
  }

  function currentJoke() {
    return currentIndex >= 0 ? jokes[currentIndex] : null;
  }

  function go(delta) {
    if (!jokes.length) return;
    var next = currentIndex < 0 ? 0 : (currentIndex + delta + jokes.length) % jokes.length;
    openJoke(next, true);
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
      statusEl.textContent = "Fim da piada. Pode rir.";
      pauseBtn.textContent = "Continuar";
      progressEl.style.width = "100%";
    }
    if (event.type === "blocked") {
      statusEl.textContent = "Toque em Ouvir de novo para começar o som.";
    }
    if (event.type === "error") {
      statusEl.textContent = "Não deu para tocar esta narração.";
    }
  });

  document.getElementById("btn-back").addEventListener("click", function () {
    showHome(true);
  });
  pauseBtn.addEventListener("click", function () {
    if (!currentJoke()) return;
    if (Piadas.audio.isPaused()) Piadas.audio.resume();
    else Piadas.audio.pause();
    statusEl.textContent = Piadas.audio.isPaused() ? "Narração pausada." : "Ouvindo a piada…";
    updatePauseLabel();
  });
  document.getElementById("btn-replay").addEventListener("click", function () {
    var joke = currentJoke();
    if (!joke) return;
    revealedPunch = false;
    Piadas.audio.replay(joke);
    statusEl.textContent = "Ouvindo a piada…";
    renderTranscript(joke, 0);
    updatePauseLabel();
  });
  document.getElementById("btn-prev").addEventListener("click", function () { go(-1); });
  document.getElementById("btn-next").addEventListener("click", function () { go(1); });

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
  });

  window.Piadas = window.Piadas || {};
  window.Piadas.app = {
    getJokes: function () { return jokes.slice(); },
    getCurrentIndex: function () { return currentIndex; },
    isPunchRevealed: function () { return revealedPunch; },
    getScreen: function () { return document.body.dataset.screen || "home"; }
  };

  fetch("data/jokes.json")
    .then(function (res) {
      if (!res.ok) throw new Error("catalog");
      return res.json();
    })
    .then(function (data) {
      jokes = data.jokes || [];
      if (jokes.length !== 15) throw new Error("expected 15 jokes");
      renderGrid();
      document.body.dataset.ready = "true";
      Piadas.audio.preload(jokes);
      var id = parseHash();
      var index = jokeById(id);
      if (index >= 0) openJoke(index, false);
      else document.body.dataset.screen = "home";
    })
    .catch(function () {
      gridEl.textContent = "Não deu para abrir as piadas agora.";
    });
})();
