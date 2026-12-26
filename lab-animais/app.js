(function () {
  "use strict";

  var ANIMALS = [];
  var buffers = {};
  var rawBytes = {};
  var ctx = null;
  var currentSource = null;
  var currentId = null;
  var playToken = 0;
  var ready = false;
  var unlocked = false;
  var lastPlayAt = 0;
  var playStarts = 0;

  var readyEl = document.getElementById("ready");
  var unlockEl = document.getElementById("unlock");

  function setReady(state, text) {
    readyEl.dataset.state = state;
    readyEl.textContent = text;
  }

  function ensureContext() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") {
      ctx.resume();
    }
    return ctx;
  }

  function unlockFromGesture() {
    var audioCtx = ensureContext();
    if (!audioCtx) return;
    // iOS Safari needs a silent tick inside the gesture to fully unlock audio.
    var buffer = audioCtx.createBuffer(1, 1, 22050);
    var source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(audioCtx.destination);
    source.start(0);
    unlocked = true;
  }

  function stopCurrent() {
    playToken += 1;
    if (currentSource) {
      try { currentSource.onended = null; currentSource.stop(0); } catch (err) {}
      try { currentSource.disconnect(); } catch (err2) {}
      currentSource = null;
    }
    if (currentId) {
      var prev = document.querySelector('[data-id="' + currentId + '"]');
      if (prev) prev.classList.remove("playing");
    }
    currentId = null;
  }

  function squish(card) {
    card.classList.remove("squish");
    void card.offsetWidth;
    card.classList.add("squish");
  }

  function playBuffer(animal, card) {
    var audioCtx = ensureContext();
    var buffer = buffers[animal.id];
    if (!audioCtx || !buffer) return false;
    stopCurrent();
    var token = playToken;
    var source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(audioCtx.destination);
    source.onended = function () {
      if (token !== playToken) return;
      card.classList.remove("playing");
      if (currentId === animal.id) {
        currentId = null;
        currentSource = null;
      }
    };
    currentSource = source;
    currentId = animal.id;
    card.classList.add("playing");
    source.start(0);
    lastPlayAt = performance.now();
    playStarts += 1;
    return true;
  }

  function playHtmlFallback(animal, card) {
    stopCurrent();
    var audio = new Audio(animal.audio);
    audio.preload = "auto";
    currentId = animal.id;
    card.classList.add("playing");
    audio.onended = function () {
      card.classList.remove("playing");
      if (currentId === animal.id) currentId = null;
    };
    var playPromise = audio.play();
    if (playPromise && playPromise.catch) playPromise.catch(function () {});
    lastPlayAt = performance.now();
    playStarts += 1;
    currentSource = {
      stop: function () { audio.pause(); audio.currentTime = 0; },
      disconnect: function () {}
    };
    return true;
  }

  function onCardTap(animal, card, event) {
    if (event && event.isPrimary === false) return;
    if (!unlocked) return;
    if (currentId === animal.id) {
      squish(card);
      return;
    }
    if (!playBuffer(animal, card)) {
      playHtmlFallback(animal, card);
    }
  }

  function renderCards() {
    var common = document.getElementById("grid-common");
    var rare = document.getElementById("grid-rare");
    ANIMALS.forEach(function (animal) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "card";
      card.dataset.id = animal.id;
      card.dataset.testid = "card-" + animal.id;
      card.setAttribute("aria-label", animal.name);
      card.innerHTML = '<img src="' + animal.photo + '" alt=""><span class="name">' + animal.name + "</span>";
      card.addEventListener("pointerdown", function (event) {
        onCardTap(animal, card, event);
      });
      (animal.group === "rare" ? rare : common).appendChild(card);
    });
  }

  function fetchBytes(url) {
    return fetch(url).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status + " " + url);
      return response.arrayBuffer();
    });
  }

  function decodeOne(animal) {
    var audioCtx = ensureContext();
    var bytes = rawBytes[animal.id];
    if (!audioCtx || !bytes) return Promise.reject(new Error("missing audio"));
    return audioCtx.decodeAudioData(bytes.slice(0)).then(function (buffer) {
      buffers[animal.id] = buffer;
    });
  }

  function preloadAll() {
    setReady("loading", "Carregando 10 sons…");
    return Promise.all(ANIMALS.map(function (animal) {
      return fetchBytes(animal.audio).then(function (bytes) {
        rawBytes[animal.id] = bytes;
      });
    })).then(function () {
      if (!unlocked) {
        setReady("loading", "Toque para ativar");
        return;
      }
      return Promise.all(ANIMALS.map(decodeOne)).then(function () {
        ready = Object.keys(buffers).length === ANIMALS.length;
        setReady(ready ? "ready" : "error", ready ? "10 sons prontos" : "Falha no áudio");
      });
    }).catch(function () {
      setReady("error", "Falha ao carregar");
    });
  }

  function finishUnlock() {
    unlockFromGesture();
    unlockEl.hidden = true;
    if (Object.keys(rawBytes).length === ANIMALS.length) {
      Promise.all(ANIMALS.map(decodeOne)).then(function () {
        ready = Object.keys(buffers).length === ANIMALS.length;
        setReady(ready ? "ready" : "error", ready ? "10 sons prontos" : "Falha no áudio");
      }).catch(function () {
        setReady("error", "Falha ao decodificar");
      });
    } else {
      preloadAll();
    }
  }

  window.LabAnimais = {
    isReady: function () { return ready; },
    isUnlocked: function () { return unlocked; },
    decodedCount: function () { return Object.keys(buffers).length; },
    getActiveId: function () { return currentId; },
    getPlayStarts: function () { return playStarts; },
    getLastPlayAt: function () { return lastPlayAt; },
    getContextState: function () { return ctx ? ctx.state : "none"; }
  };

  fetch("data/animals.json")
    .then(function (response) {
      if (!response.ok) throw new Error("catalog");
      return response.json();
    })
    .then(function (data) {
      ANIMALS = data.animals || [];
      renderCards();
      return preloadAll();
    })
    .catch(function () {
      setReady("error", "Falha ao abrir o lab");
    });

  unlockEl.addEventListener("pointerdown", function (event) {
    if (event.isPrimary === false) return;
    finishUnlock();
  });
})();
