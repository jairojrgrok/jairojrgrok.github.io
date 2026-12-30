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
  var listeners = [];
  var lastPlayMode = "none";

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

  function stopInternal() {
    var a = getPlayer();
    try {
      a.onended = null;
      a.onerror = null;
      a.ontimeupdate = null;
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
    a.src = clipUrl(joke);
    try { a.currentTime = 0; } catch (e) {}
    currentId = joke.id;
    activeChannels = 1;
    playStarts += 1;
    lastPlayMode = "html";
    emit({ type: "start", id: joke.id, playStarts: playStarts });

    a.onended = function () {
      if (token !== playToken) return;
      activeChannels = 0;
      emit({ type: "ended", id: joke.id });
    };
    a.onerror = function () {
      if (token !== playToken) return;
      activeChannels = 0;
      emit({ type: "error", id: joke.id });
    };
    a.ontimeupdate = function () {
      if (token !== playToken) return;
      emit({
        type: "time",
        id: joke.id,
        currentTime: a.currentTime || 0,
        duration: a.duration && isFinite(a.duration) ? a.duration : 0
      });
    };
    var p = a.play();
    if (p && p.catch) {
      p.catch(function () {
        if (token !== playToken) return;
        emit({ type: "blocked", id: joke.id });
      });
    }
    return token;
  }

  function pause() {
    var a = getPlayer();
    try { a.pause(); } catch (e) {}
    emit({ type: "paused", id: currentId });
  }

  function resume() {
    unlock();
    var a = getPlayer();
    var p = a.play();
    if (p && p.catch) p.catch(function () {});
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

  function preload(jokes) {
    return Promise.all((jokes || []).map(preloadOne));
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
    preload: preload,
    preloadOne: preloadOne,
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
