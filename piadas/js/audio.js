(function (global) {
  "use strict";

  var SILENT_WAV = "data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA";

  var player = null;
  var unlocked = false;
  var htmlUnlocked = false;
  var htmlGeneration = 0;
  var playToken = 0;
  var currentId = null;
  var playStarts = 0;
  var activeChannels = 0;
  var blobUrls = {};
  var readyClips = {};
  var preparePromises = {};
  var listeners = [];
  var lastPlayMode = "none";
  var clockTimer = null;
  var holdingSession = false;

  function emit(event) {
    listeners.forEach(function (fn) {
      try { fn(event); } catch (e) {}
    });
  }

  function setPlaybackSession() {
    if (global.navigator && global.navigator.audioSession) {
      try { global.navigator.audioSession.type = "playback"; } catch (e) {}
    }
  }

  function getPlayer() {
    if (player) return player;
    player = global.document.getElementById("narration") || new Audio();
    player.preload = "auto";
    player.playsInline = true;
    player.setAttribute("playsinline", "true");
    player.setAttribute("webkit-playsinline", "true");
    player.setAttribute("preload", "auto");
    return player;
  }

  function unlockHtmlAudio() {
    var a = getPlayer();
    var gen = ++htmlGeneration;
    try {
      a.muted = true;
      a.src = SILENT_WAV;
      a.currentTime = 0;
      var p = a.play();
      htmlUnlocked = true;
      if (p && p.then) {
        p.then(function () {
          if (gen !== htmlGeneration) return;
          try { a.pause(); a.currentTime = 0; } catch (e) {}
          a.muted = false;
        }).catch(function () {
          a.muted = false;
        });
      } else {
        a.muted = false;
      }
    } catch (e) {
      a.muted = false;
    }
  }

  function unlock() {
    setPlaybackSession();
    var Ctor = global.AudioContext || global.webkitAudioContext;
    if (Ctor) {
      try {
        if (!unlock.ctx) unlock.ctx = new Ctor();
        if (unlock.ctx.state === "suspended" || unlock.ctx.state === "interrupted") {
          unlock.ctx.resume();
        }
        var buf = unlock.ctx.createBuffer(1, 1, 22050);
        var src = unlock.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(unlock.ctx.destination);
        src.start(0);
      } catch (e) {}
    }
    if (!unlocked) {
      unlockHtmlAudio();
      unlocked = true;
    }
  }

  function stopClock() {
    if (clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
  }

  function emitTime(a) {
    if (!currentId) return;
    emit({
      type: "time",
      id: currentId,
      currentTime: a.currentTime || 0,
      duration: a.duration && isFinite(a.duration) ? a.duration : 0
    });
  }

  function startClock(token) {
    stopClock();
    clockTimer = setInterval(function () {
      if (token !== playToken) return;
      var a = getPlayer();
      if (!a || a.paused || a.ended || holdingSession) return;
      emitTime(a);
    }, 100);
  }

  function stopInternal() {
    var a = getPlayer();
    stopClock();
    holdingSession = false;
    try {
      a.onended = null;
      a.onerror = null;
      a.ontimeupdate = null;
      a.loop = false;
      a.pause();
      a.currentTime = 0;
    } catch (e) {}
    activeChannels = 0;
    currentId = null;
  }

  function stop() {
    playToken += 1;
    htmlGeneration += 1;
    stopInternal();
    emit({ type: "stopped" });
  }

  function clipUrl(joke) {
    return blobUrls[joke.id] || joke.audio;
  }

  function playJoke(joke) {
    unlock();
    stopInternal();
    var token = ++playToken;
    htmlGeneration += 1;
    var a = getPlayer();
    a.muted = false;
    a.loop = false;
    a.src = clipUrl(joke);
    try { a.currentTime = 0; } catch (e) {}
    currentId = joke.id;
    activeChannels = 1;
    playStarts += 1;
    lastPlayMode = "html";
    emit({ type: "start", id: joke.id, playStarts: playStarts });

    a.onended = function () {
      if (token !== playToken) return;
      stopClock();
      activeChannels = 0;
      emit({ type: "ended", id: joke.id });
    };
    a.onerror = function () {
      if (token !== playToken) return;
      stopClock();
      activeChannels = 0;
      emit({ type: "error", id: joke.id });
    };
    a.ontimeupdate = function () {
      if (token !== playToken || holdingSession) return;
      emitTime(a);
    };
    startClock(token);
    var p = a.play();
    if (p && p.catch) {
      p.catch(function () {
        if (token !== playToken) return;
        stopClock();
        activeChannels = 0;
        emit({ type: "blocked", id: joke.id });
      });
    }
    return token;
  }

  function holdSession() {
    var a = getPlayer();
    var token = playToken;
    holdingSession = true;
    stopClock();
    try {
      a.onended = null;
      a.loop = true;
      a.muted = false;
      a.src = SILENT_WAV;
      var p = a.play();
      if (p && p.catch) {
        p.catch(function () {
          if (token !== playToken) return;
          holdingSession = false;
        });
      }
    } catch (e) {
      holdingSession = false;
    }
  }

  function pause() {
    var a = getPlayer();
    stopClock();
    try { a.pause(); } catch (e) {}
    emit({ type: "paused", id: currentId });
  }

  function resume() {
    unlock();
    var a = getPlayer();
    var token = playToken;
    var p = a.play();
    if (p && p.then) {
      p.then(function () {
        if (token !== playToken) return;
        startClock(token);
      }).catch(function () {
        if (token !== playToken) return;
        emit({ type: "blocked", id: currentId });
      });
    } else {
      startClock(token);
    }
    emit({ type: "resumed", id: currentId });
  }

  function replay(joke) {
    return playJoke(joke);
  }

  function isPaused() {
    var a = getPlayer();
    return !a || a.paused;
  }

  function currentTime() {
    return getPlayer().currentTime || 0;
  }

  function preloadOne(joke) {
    if (!joke || blobUrls[joke.id]) return Promise.resolve();
    return fetch(joke.audio).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status + " " + joke.audio);
      return res.arrayBuffer();
    }).then(function (bytes) {
      blobUrls[joke.id] = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
    }).catch(function () { return null; });
  }

  function probeReady(url) {
    return new Promise(function (resolve) {
      var probe = new Audio();
      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        try {
          probe.removeAttribute("src");
          probe.load();
        } catch (e) {}
        resolve(!!ok);
      }
      probe.preload = "auto";
      probe.addEventListener("canplay", function () { finish(true); });
      probe.addEventListener("loadeddata", function () { finish(true); });
      probe.addEventListener("error", function () { finish(false); });
      try {
        probe.src = url;
        probe.load();
      } catch (e) {
        finish(false);
        return;
      }
      global.setTimeout(function () { finish(probe.readyState >= 2); }, 8000);
    });
  }

  function prepareJoke(joke) {
    if (!joke) return Promise.resolve(false);
    if (readyClips[joke.id]) return Promise.resolve(true);
    if (preparePromises[joke.id]) return preparePromises[joke.id];
    preparePromises[joke.id] = preloadOne(joke).then(function () {
      return probeReady(clipUrl(joke));
    }).then(function (ok) {
      if (ok) readyClips[joke.id] = true;
      else delete preparePromises[joke.id];
      return !!ok;
    }).catch(function () {
      delete preparePromises[joke.id];
      return false;
    });
    return preparePromises[joke.id];
  }

  function preload(jokes) {
    return Promise.all((jokes || []).map(prepareJoke));
  }

  function onReturnToPage() {
    setPlaybackSession();
    if (unlock.ctx && (unlock.ctx.state === "suspended" || unlock.ctx.state === "interrupted")) {
      try { unlock.ctx.resume(); } catch (e) {}
    }
  }

  global.document.addEventListener("visibilitychange", function () {
    if (global.document.visibilityState === "visible") onReturnToPage();
  });
  global.addEventListener("pageshow", onReturnToPage);

  global.Piadas = global.Piadas || {};
  global.Piadas.audio = {
    unlock: unlock,
    playJoke: playJoke,
    pause: pause,
    resume: resume,
    replay: replay,
    stop: stop,
    holdSession: holdSession,
    preload: preload,
    preloadOne: prepareJoke,
    prepareJoke: prepareJoke,
    isClipReady: function (joke) { return !!(joke && readyClips[joke.id]); },
    isHoldingSession: function () { return holdingSession; },
    isPaused: isPaused,
    currentTime: currentTime,
    getPlayer: getPlayer,
    getCurrentId: function () { return currentId; },
    getPlayStarts: function () { return playStarts; },
    getActiveChannels: function () { return activeChannels; },
    isUnlocked: function () { return unlocked; },
    isHtmlUnlocked: function () { return htmlUnlocked; },
    getLastPlayMode: function () { return lastPlayMode; },
    blobCount: function () { return Object.keys(blobUrls).length; },
    getAudioSessionType: function () {
      try { return global.navigator.audioSession ? global.navigator.audioSession.type : "unsupported"; }
      catch (e) { return "error"; }
    },
    on: function (fn) { listeners.push(fn); }
  };
})(window);
