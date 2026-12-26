(function () {
  "use strict";

  var SILENT_WAV = "data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA";

  var ANIMALS = [];
  var buffers = {};
  var rawBytes = {};
  var blobUrls = {};
  var ctx = null;
  var currentSource = null;
  var currentId = null;
  var playToken = 0;
  var ready = false;
  var unlocked = false;
  var lastPlayAt = 0;
  var playStarts = 0;
  var lastPlayMode = "none";
  var htmlAudio = null;
  var htmlUnlocked = false;
  var htmlGeneration = 0;
  var decodeStarted = false;

  var readyEl = document.getElementById("ready");
  var unlockEl = document.getElementById("unlock");
  var unlockBtn = document.getElementById("unlock-btn");

  function setReady(state, text) {
    readyEl.dataset.state = state;
    readyEl.textContent = text;
  }

  function setPlaybackSession() {
    if (navigator.audioSession) {
      try { navigator.audioSession.type = "playback"; } catch (e) {}
    }
  }

  function ensureHtmlAudio() {
    if (htmlAudio) return htmlAudio;
    htmlAudio = document.createElement("audio");
    htmlAudio.setAttribute("playsinline", "true");
    htmlAudio.setAttribute("webkit-playsinline", "true");
    htmlAudio.playsInline = true;
    htmlAudio.preload = "auto";
    htmlAudio.setAttribute("preload", "auto");
    htmlAudio.style.display = "none";
    document.body.appendChild(htmlAudio);
    return htmlAudio;
  }

  function ensureContext() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended" || ctx.state === "interrupted") {
      try { ctx.resume(); } catch (e) {}
    }
    return ctx;
  }

  function unlockHtmlAudio() {
    var audio = ensureHtmlAudio();
    var gen = ++htmlGeneration;
    try {
      audio.pause();
      audio.src = SILENT_WAV;
      audio.currentTime = 0;
      var playPromise = audio.play();
      htmlUnlocked = true;
      if (playPromise && playPromise.then) {
        playPromise.then(function () {
          if (gen !== htmlGeneration) return;
          try { audio.pause(); audio.currentTime = 0; } catch (e) {}
        }).catch(function () {});
      }
    } catch (e) {}
  }

  function unlockFromGesture() {
    setPlaybackSession();
    var audioCtx = ensureContext();
    if (audioCtx) {
      try {
        var buffer = audioCtx.createBuffer(1, 1, 22050);
        var source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(audioCtx.destination);
        source.start(0);
      } catch (e) {}
    }
    unlockHtmlAudio();
    unlocked = true;
  }

  function stopHtmlAudio() {
    if (!htmlAudio) return;
    try {
      htmlAudio.onended = null;
      htmlAudio.onerror = null;
      htmlAudio.pause();
      htmlAudio.currentTime = 0;
    } catch (e) {}
  }

  function stopCurrent() {
    playToken += 1;
    if (currentSource) {
      try { currentSource.onended = null; currentSource.stop(0); } catch (err) {}
      try { currentSource.disconnect(); } catch (err2) {}
      currentSource = null;
    }
    stopHtmlAudio();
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

  function markPlaying(animal, card) {
    currentId = animal.id;
    card.classList.add("playing");
    lastPlayAt = performance.now();
    playStarts += 1;
  }

  function playBuffer(animal, card) {
    var audioCtx = ensureContext();
    var buffer = buffers[animal.id];
    if (!audioCtx || audioCtx.state !== "running" || !buffer) return false;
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
    markPlaying(animal, card);
    lastPlayMode = "webaudio";
    source.start(0);
    return true;
  }

  function playHtmlFallback(animal, card) {
    var url = blobUrls[animal.id] || animal.audio;
    if (!url) return false;
    stopCurrent();
    htmlGeneration += 1;
    var audio = ensureHtmlAudio();
    var token = playToken;
    audio.onended = function () {
      if (token !== playToken) return;
      card.classList.remove("playing");
      if (currentId === animal.id) currentId = null;
    };
    audio.onerror = function () {
      if (token !== playToken) return;
      card.classList.remove("playing");
      if (currentId === animal.id) currentId = null;
    };
    try {
      audio.src = url;
      audio.currentTime = 0;
    } catch (e) {}
    var playPromise = audio.play();
    if (playPromise && playPromise.catch) playPromise.catch(function () {});
    markPlaying(animal, card);
    lastPlayMode = "html";
    currentSource = {
      stop: function () { stopHtmlAudio(); },
      disconnect: function () {}
    };
    return true;
  }

  function onCardTap(animal, card) {
    if (!unlocked) {
      unlockFromGesture();
      decodeAll();
    } else {
      setPlaybackSession();
      ensureContext();
    }
    if (currentId === animal.id) {
      squish(card);
      return;
    }
    var audioCtx = ctx;
    var state = audioCtx ? audioCtx.state : "none";
    if (audioCtx && (state === "suspended" || state === "interrupted")) {
      try { audioCtx.resume(); } catch (e) {}
      playHtmlFallback(animal, card);
      return;
    }
    if (audioCtx && state === "running" && buffers[animal.id]) {
      if (playBuffer(animal, card)) return;
    }
    playHtmlFallback(animal, card);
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
      card.addEventListener("click", function () {
        onCardTap(animal, card);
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

  function storeClip(animal, bytes) {
    rawBytes[animal.id] = bytes;
    if (blobUrls[animal.id]) {
      try { URL.revokeObjectURL(blobUrls[animal.id]); } catch (e) {}
    }
    blobUrls[animal.id] = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  }

  function decodeBytes(audioCtx, bytes) {
    return new Promise(function (resolve, reject) {
      var copy = bytes.slice(0);
      var ok = false;
      function succeed(buffer) {
        if (ok) return;
        ok = true;
        resolve(buffer);
      }
      function fail(err) {
        if (ok) return;
        ok = true;
        reject(err || new Error("decode"));
      }
      try {
        var ret = audioCtx.decodeAudioData(copy, succeed, fail);
        if (ret && typeof ret.then === "function") ret.then(succeed, fail);
      } catch (err) {
        fail(err);
      }
    });
  }

  function decodeOne(animal) {
    var audioCtx = ensureContext();
    var bytes = rawBytes[animal.id];
    if (!audioCtx || !bytes) return Promise.reject(new Error("missing audio"));
    if (buffers[animal.id]) return Promise.resolve(buffers[animal.id]);
    return decodeBytes(audioCtx, bytes).then(function (buffer) {
      buffers[animal.id] = buffer;
      return buffer;
    });
  }

  function allBlobsReady() {
    return ANIMALS.length > 0 && ANIMALS.every(function (animal) { return !!blobUrls[animal.id]; });
  }

  function markReadyIfDecoded() {
    ready = Object.keys(buffers).length === ANIMALS.length && ANIMALS.length > 0;
    if (ready) setReady("ready", "10 sons prontos");
    else if (allBlobsReady() && unlocked) setReady("loading", "Preparando sons…");
  }

  function decodeAll() {
    if (!unlocked || !allBlobsReady()) return Promise.resolve();
    decodeStarted = true;
    return Promise.all(ANIMALS.map(decodeOne)).then(function () {
      markReadyIfDecoded();
    }).catch(function () {
      if (allBlobsReady()) {
        ready = true;
        setReady("ready", "10 sons prontos");
      } else {
        setReady("error", "Falha ao decodificar");
      }
    });
  }

  function preloadAll() {
    setReady("loading", "Carregando 10 sons…");
    return Promise.all(ANIMALS.map(function (animal) {
      return fetchBytes(animal.audio).then(function (bytes) {
        storeClip(animal, bytes);
      });
    })).then(function () {
      if (!unlocked) {
        setReady("loading", "Toque para ativar");
        return;
      }
      return decodeAll();
    }).catch(function () {
      setReady("error", "Falha ao carregar");
    });
  }

  function finishUnlock() {
    if (unlocked && unlockEl.hidden) return;
    unlockFromGesture();
    unlockEl.hidden = true;
    if (allBlobsReady()) decodeAll();
    else preloadAll();
  }

  function onReturnToPage() {
    setPlaybackSession();
    if (ctx && (ctx.state === "suspended" || ctx.state === "interrupted")) {
      try { ctx.resume(); } catch (e) {}
    }
  }

  window.LabAnimais = {
    isReady: function () { return ready; },
    isUnlocked: function () { return unlocked; },
    decodedCount: function () { return Object.keys(buffers).length; },
    blobCount: function () { return Object.keys(blobUrls).length; },
    getActiveId: function () { return currentId; },
    getPlayStarts: function () { return playStarts; },
    getLastPlayAt: function () { return lastPlayAt; },
    getLastPlayMode: function () { return lastPlayMode; },
    getContextState: function () { return ctx ? ctx.state : "none"; },
    getAudioSessionType: function () {
      try { return navigator.audioSession ? navigator.audioSession.type : "unsupported"; }
      catch (e) { return "error"; }
    },
    getBlobUrl: function (id) { return blobUrls[id] || ""; },
    isHtmlUnlocked: function () { return htmlUnlocked; },
    getHtmlSrc: function () { return htmlAudio ? String(htmlAudio.src || htmlAudio.currentSrc || "") : ""; },
    isHtmlPaused: function () { return !htmlAudio || htmlAudio.paused; },
    suspendContext: function () {
      if (!ctx) return Promise.resolve("none");
      return ctx.suspend().then(function () { return ctx.state; });
    },
    decodeClip: function (id) {
      var animal = ANIMALS.filter(function (item) { return item.id === id; })[0];
      if (!animal) return Promise.reject(new Error("unknown"));
      return decodeOne(animal).then(function (buffer) {
        return { duration: buffer.duration, length: buffer.length, sampleRate: buffer.sampleRate };
      });
    }
  };

  fetch("data/animals.json")
    .then(function (response) {
      if (!response.ok) throw new Error("catalog");
      return response.json();
    })
    .then(function (data) {
      ANIMALS = data.animals || [];
      ensureHtmlAudio();
      renderCards();
      return preloadAll();
    })
    .catch(function () {
      setReady("error", "Falha ao abrir o lab");
    });

  function onUnlockClick(event) {
    if (event) event.preventDefault();
    finishUnlock();
  }

  unlockEl.addEventListener("click", onUnlockClick);
  if (unlockBtn) unlockBtn.addEventListener("click", onUnlockClick);

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") onReturnToPage();
  });
  window.addEventListener("pageshow", onReturnToPage);
})();
