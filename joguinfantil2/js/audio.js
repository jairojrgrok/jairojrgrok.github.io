(function (global) {
  "use strict";

  var SILENT_WAV = "data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA";

  var ctx = null;
  var master = null;
  var unlocked = false;
  var muted = false;
  var player = null;
  var htmlGeneration = 0;
  var speakToken = 0;
  var sequenceToken = 0;
  var playToken = 0;
  var activeAnimalId = null;
  var sequenceBusy = false;
  var speaking = false;
  var triggerCount = 0;
  var activeChannels = 0;
  var listeners = [];
  var buffers = {};
  var rawBytes = {};
  var blobUrls = {};
  var currentSource = null;
  var playStartedAt = 0;
  var playDuration = 0;
  var lastPlayAt = 0;
  var lastPlayMode = "none";
  var htmlUnlocked = false;

  function AudioCtx() {
    return global.AudioContext || global.webkitAudioContext;
  }

  function setPlaybackSession() {
    if (global.navigator && global.navigator.audioSession) {
      try { global.navigator.audioSession.type = "playback"; } catch (e) {}
    }
  }

  function ensure() {
    var Ctor = AudioCtx();
    if (!Ctor) return null;
    if (!ctx) {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended" || ctx.state === "interrupted") {
      try { ctx.resume(); } catch (e) {}
    }
    return ctx;
  }

  function getPlayer() {
    if (!player) {
      player = new Audio();
      player.preload = "auto";
      player.playsInline = true;
      player.setAttribute("playsinline", "true");
      player.setAttribute("webkit-playsinline", "true");
      player.setAttribute("preload", "auto");
    }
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
          a.muted = muted;
        }).catch(function () {
          a.muted = muted;
        });
      } else {
        a.muted = muted;
      }
    } catch (e) {
      a.muted = muted;
    }
  }

  function unlock() {
    setPlaybackSession();
    var c = ensure();
    if (!unlocked) {
      try {
        if (c) {
          var buf = c.createBuffer(1, 1, 22050);
          var src = c.createBufferSource();
          src.buffer = buf;
          src.connect(c.destination);
          src.start(0);
        }
      } catch (e) {}
      unlockHtmlAudio();
      unlocked = true;
      decodeKnown();
    }
    try {
      if (global.speechSynthesis) global.speechSynthesis.getVoices();
    } catch (e) {}
  }

  function setMuted(value) {
    muted = !!value;
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.02);
    if (player) player.muted = muted;
    if (muted) stopAll();
  }

  function isMuted() {
    return muted;
  }

  function now() {
    return ctx ? ctx.currentTime : 0;
  }

  function envGain(start, peak, attack, hold, release) {
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), start + attack);
    g.gain.setValueAtTime(Math.max(peak, 0.0002), start + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, start + attack + hold + release);
    g.connect(master);
    return g;
  }

  function tone(freq, start, dur, type, peak, slideTo) {
    if (!ctx || muted) return;
    var osc = ctx.createOscillator();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 20), start + dur);
    var g = envGain(start, peak == null ? 0.12 : peak, 0.012, Math.max(dur * 0.35, 0.02), Math.max(dur * 0.55, 0.04));
    osc.connect(g);
    osc.start(start);
    osc.stop(start + dur + 0.08);
  }

  function emit(event) {
    listeners.forEach(function (fn) {
      try { fn(event); } catch (e) {}
    });
  }

  function on(fn) {
    listeners.push(fn);
  }

  function pickVoice() {
    try {
      var voices = global.speechSynthesis ? global.speechSynthesis.getVoices() : [];
      var ranked = [];
      voices.forEach(function (voice) {
        var lang = String(voice.lang || "");
        var name = String(voice.name || "");
        var score = 0;
        if (/pt[-_]?BR/i.test(lang)) score += 50;
        else if (/^pt/i.test(lang)) score += 20;
        if (/luciana|francisca|maria|brasil|brazil/i.test(name)) score += 12;
        if (voice.localService) score += 3;
        if (score) ranked.push({ voice: voice, score: score });
      });
      ranked.sort(function (a, b) { return b.score - a.score; });
      return ranked.length ? ranked[0].voice : null;
    } catch (e) {
      return null;
    }
  }

  function stopSpeech() {
    speakToken += 1;
    speaking = false;
    try {
      if (global.speechSynthesis) global.speechSynthesis.cancel();
    } catch (e) {}
  }

  function speakName(name) {
    return new Promise(function (resolve) {
      if (muted) {
        resolve(false);
        return;
      }
      try {
        if (!global.speechSynthesis || !global.SpeechSynthesisUtterance) {
          resolve(false);
          return;
        }
        stopSpeech();
        var token = speakToken;
        var spoken = String(name || "").trim();
        if (!spoken) {
          resolve(false);
          return;
        }

        function startUtterance() {
          if (token !== speakToken) {
            resolve(false);
            return;
          }
          try {
            if (global.speechSynthesis.paused) global.speechSynthesis.resume();
          } catch (e) {}
          var u = new SpeechSynthesisUtterance(spoken);
          u.lang = "pt-BR";
          u.rate = 0.94;
          u.pitch = 1.16;
          u.volume = 1;
          var voice = pickVoice();
          if (voice) u.voice = voice;
          var done = false;
          function finish(ok) {
            if (done) return;
            done = true;
            if (token === speakToken) speaking = false;
            resolve(!!ok && token === speakToken);
          }
          u.onend = function () { finish(true); };
          u.onerror = function () { finish(false); };
          try {
            speaking = true;
            global.speechSynthesis.speak(u);
          } catch (e) {
            speaking = false;
            finish(false);
            return;
          }
          var timeoutMs = Math.min(4200, Math.max(1800, 900 + spoken.length * 220));
          global.setTimeout(function () {
            if (done || token !== speakToken) return;
            try { global.speechSynthesis.cancel(); } catch (e) {}
            global.setTimeout(function () { finish(true); }, 40);
          }, timeoutMs);
        }

        var voices = [];
        try { voices = global.speechSynthesis.getVoices() || []; } catch (e) {}
        var delayMs = 40;
        if (!voices.length) {
          var waited = false;
          var onVoices = function () {
            if (waited) return;
            waited = true;
            try { global.speechSynthesis.removeEventListener("voiceschanged", onVoices); } catch (e) {}
            global.setTimeout(startUtterance, delayMs);
          };
          try { global.speechSynthesis.addEventListener("voiceschanged", onVoices); } catch (e) {}
          global.setTimeout(onVoices, 220);
          return;
        }
        global.setTimeout(startUtterance, delayMs);
      } catch (e) {
        resolve(false);
      }
    });
  }

  function stopHtml() {
    if (!player) {
      activeChannels = 0;
      return;
    }
    try {
      player.onended = null;
      player.onerror = null;
      player.onloadedmetadata = null;
      player.pause();
      player.currentTime = 0;
    } catch (e) {}
    activeChannels = 0;
  }

  function stopBufferSource() {
    if (!currentSource) return;
    try { currentSource.onended = null; currentSource.stop(0); } catch (e) {}
    try { currentSource.disconnect(); } catch (e2) {}
    currentSource = null;
  }

  function stopAnimalSound() {
    playToken += 1;
    stopBufferSource();
    stopHtml();
    playDuration = 0;
    playStartedAt = 0;
  }

  function clipUrl(animal) {
    if (!animal) return "";
    return blobUrls[animal.id] || animal.audio || animal.sound || "";
  }

  function decodeBytes(audioCtx, bytes) {
    return new Promise(function (resolve, reject) {
      var copy = bytes.slice(0);
      var settled = false;
      function succeed(buffer) {
        if (settled) return;
        settled = true;
        resolve(buffer);
      }
      function fail(err) {
        if (settled) return;
        settled = true;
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

  function decodeOne(id) {
    var audioCtx = ensure();
    var bytes = rawBytes[id];
    if (!audioCtx || !bytes) return Promise.reject(new Error("missing audio"));
    if (buffers[id]) return Promise.resolve(buffers[id]);
    return decodeBytes(audioCtx, bytes).then(function (buffer) {
      buffers[id] = buffer;
      return buffer;
    });
  }

  function decodeKnown() {
    if (!unlocked) return Promise.resolve();
    var ids = Object.keys(rawBytes);
    if (!ids.length) return Promise.resolve();
    return Promise.all(ids.map(function (id) {
      return decodeOne(id).catch(function () { return null; });
    }));
  }

  function storeClip(id, bytes) {
    rawBytes[id] = bytes;
    if (blobUrls[id]) {
      try { URL.revokeObjectURL(blobUrls[id]); } catch (e) {}
    }
    blobUrls[id] = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  }

  function fetchClip(animal) {
    var url = animal && (animal.audio || animal.sound);
    if (!animal || !url) return Promise.resolve(null);
    if (rawBytes[animal.id] && blobUrls[animal.id]) {
      if (unlocked) return decodeOne(animal.id).catch(function () { return null; });
      return Promise.resolve(null);
    }
    return fetch(url).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status + " " + url);
      return response.arrayBuffer();
    }).then(function (bytes) {
      storeClip(animal.id, bytes);
      if (unlocked) return decodeOne(animal.id).catch(function () { return null; });
      return null;
    });
  }

  function preloadAnimals(list) {
    var animals = (list || []).filter(Boolean);
    return Promise.all(animals.map(function (animal) {
      return fetchClip(animal).catch(function () { return null; });
    }));
  }

  function playHtmlClip(animal, token, onDone) {
    var url = clipUrl(animal);
    if (!url) {
      onDone({ duration: 0 });
      return false;
    }
    htmlGeneration += 1;
    var a = getPlayer();
    a.muted = muted;
    a.src = url;
    try { a.currentTime = 0; } catch (e) {}
    activeChannels = 1;
    lastPlayMode = "html";
    lastPlayAt = global.performance.now();
    playStartedAt = lastPlayAt;
    var finished = false;
    function done() {
      if (finished || token !== playToken) return;
      finished = true;
      activeChannels = 0;
      a.onended = null;
      a.onerror = null;
      a.onloadedmetadata = null;
      onDone({ duration: a.duration || playDuration || 0 });
    }
    a.onended = done;
    a.onerror = done;
    a.onloadedmetadata = function () {
      if (token !== playToken) return;
      if (a.duration && isFinite(a.duration)) {
        playDuration = a.duration;
        global.setTimeout(done, Math.ceil(a.duration * 1000) + 120);
      }
    };
    var playPromise = a.play();
    if (playPromise && playPromise.catch) playPromise.catch(done);
    global.setTimeout(done, 5200);
    return true;
  }

  function playBufferClip(animal, token, onDone) {
    var audioCtx = ctx;
    var buffer = buffers[animal.id];
    if (!audioCtx || audioCtx.state !== "running" || !buffer || muted) return false;
    stopHtml();
    var source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(master || audioCtx.destination);
    source.onended = function () {
      if (token !== playToken) return;
      activeChannels = 0;
      currentSource = null;
      onDone({ duration: buffer.duration || 0 });
    };
    currentSource = source;
    activeChannels = 1;
    playDuration = buffer.duration || 0;
    lastPlayMode = "webaudio";
    lastPlayAt = global.performance.now();
    playStartedAt = lastPlayAt;
    source.start(0);
    return true;
  }

  function playCombined(animal) {
    return new Promise(function (resolve) {
      if (muted) {
        resolve({ duration: 0 });
        return;
      }
      stopAnimalSound();
      var token = playToken;
      var audioCtx = ctx;
      var state = audioCtx ? audioCtx.state : "none";
      if (audioCtx && (state === "suspended" || state === "interrupted")) {
        try { audioCtx.resume(); } catch (e) {}
        playHtmlClip(animal, token, resolve);
        return;
      }
      if (playBufferClip(animal, token, resolve)) return;
      playHtmlClip(animal, token, resolve);
    });
  }

  function playMp3(url) {
    return new Promise(function (resolve) {
      if (muted || !url) {
        resolve({ duration: 0 });
        return;
      }
      stopAnimalSound();
      var token = playToken;
      playHtmlClip({ id: "_tmp", audio: url }, token, resolve);
    });
  }

  function stopAll() {
    sequenceToken += 1;
    sequenceBusy = false;
    activeAnimalId = null;
    stopSpeech();
    stopAnimalSound();
    if (global.Bichinhos.cards && global.Bichinhos.cards.clearLocks) {
      global.Bichinhos.cards.clearLocks();
    }
    emit({ type: "stopped" });
  }

  function finishSequence(token, animal, hooks) {
    if (token !== sequenceToken) {
      if (hooks.onCancel) hooks.onCancel();
      return;
    }
    sequenceBusy = false;
    activeAnimalId = null;
    emit({ type: "sequence-end", id: animal.id });
    if (hooks.onComplete) hooks.onComplete();
  }

  function playCardSequence(animal, hooks) {
    unlock();
    hooks = hooks || {};
    var token = ++sequenceToken;
    sequenceBusy = true;
    activeAnimalId = animal.id;
    stopSpeech();
    stopAnimalSound();
    triggerCount += 1;
    emit({ type: "sequence-start", id: animal.id, triggerCount: triggerCount });
    if (hooks.onStart) hooks.onStart();

    function stillActive() {
      return token === sequenceToken;
    }

    var combined = animal.audio || blobUrls[animal.id] || buffers[animal.id];
    if (combined) {
      if (!muted) emit({ type: "name-start", id: animal.id });
      if (hooks.onNameEnd) hooks.onNameEnd(true);
      if (!muted) {
        if (hooks.onSoundStart) hooks.onSoundStart();
        emit({ type: "sound-start", id: animal.id });
      }
      function afterPlay(info) {
        if (!stillActive()) {
          if (hooks.onCancel) hooks.onCancel();
          return;
        }
        if (hooks.onSoundEnd) hooks.onSoundEnd(info || { duration: 0 });
        finishSequence(token, animal, hooks);
      }
      if (!rawBytes[animal.id]) fetchClip(animal).catch(function () { return null; });
      return playCombined(animal).then(afterPlay);
    }

    function playSound() {
      if (!stillActive()) return Promise.resolve();
      stopSpeech();
      if (speaking) speaking = false;
      if (hooks.onSoundStart) hooks.onSoundStart();
      emit({ type: "sound-start", id: animal.id });
      return playMp3(animal.sound).then(function (info) {
        if (!stillActive()) return;
        if (hooks.onSoundEnd) hooks.onSoundEnd(info);
      });
    }

    if (!muted) emit({ type: "name-start", id: animal.id });
    var start = muted ? Promise.resolve(false) : speakName(animal.name);
    return start.then(function (spoke) {
      if (!stillActive()) return;
      if (hooks.onNameEnd) hooks.onNameEnd(spoke);
      try { if (global.speechSynthesis) global.speechSynthesis.cancel(); } catch (e) {}
      var gap = (!muted && spoke) ? 40 : 0;
      return new Promise(function (resolve) {
        global.setTimeout(resolve, gap);
      }).then(playSound);
    }).then(function () {
      if (!stillActive()) {
        if (hooks.onCancel) hooks.onCancel();
        return;
      }
      finishSequence(token, animal, hooks);
    });
  }

  function mismatch() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    var t = now();
    tone(320, t, 0.16, "sine", 0.08, 190);
    tone(240, t + 0.1, 0.14, "triangle", 0.05, 150);
  }

  function flip() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    tone(540, now(), 0.07, "triangle", 0.06, 760);
  }

  function tap() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    tone(640, now(), 0.05, "sine", 0.05);
  }

  function star() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    var t = now();
    tone(1318, t, 0.07, "sine", 0.08);
    tone(1760, t + 0.05, 0.1, "triangle", 0.06);
  }

  function victory() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    var t = now();
    [523, 659, 784, 1046].forEach(function (note, i) {
      tone(note, t + i * 0.13, 0.15, i % 2 ? "triangle" : "sine", 0.1);
    });
  }

  function getPlaybackProgress() {
    if (!sequenceBusy) return 0;
    if (player && player.duration && isFinite(player.duration) && !player.paused && player.currentTime > 0) {
      return player.currentTime / player.duration;
    }
    if (playDuration > 0 && playStartedAt) {
      return Math.max(0, Math.min(1, (global.performance.now() - playStartedAt) / (playDuration * 1000)));
    }
    return 0.18;
  }

  function onReturnToPage() {
    setPlaybackSession();
    if (ctx && (ctx.state === "suspended" || ctx.state === "interrupted")) {
      try { ctx.resume(); } catch (e) {}
    }
  }

  if (global.speechSynthesis) {
    try {
      global.speechSynthesis.getVoices();
      global.speechSynthesis.addEventListener("voiceschanged", function () {});
    } catch (e) {}
  }

  global.document.addEventListener("visibilitychange", function () {
    if (global.document.visibilityState === "visible") onReturnToPage();
  });
  global.addEventListener("pageshow", onReturnToPage);

  global.Bichinhos = global.Bichinhos || {};
  global.Bichinhos.audio = {
    unlock: unlock,
    setMuted: setMuted,
    isMuted: isMuted,
    playCardSequence: playCardSequence,
    preloadAnimals: preloadAnimals,
    stopAll: stopAll,
    mismatch: mismatch,
    flip: flip,
    tap: tap,
    star: star,
    victory: victory,
    on: on,
    getTriggerCount: function () { return triggerCount; },
    getActiveChannels: function () { return activeChannels; },
    isSpeaking: function () { return speaking; },
    isSequenceBusy: function () { return sequenceBusy; },
    getActiveAnimalId: function () { return activeAnimalId; },
    getPlayer: getPlayer,
    getPlaybackProgress: getPlaybackProgress,
    getLastPlayAt: function () { return lastPlayAt; },
    getLastPlayMode: function () { return lastPlayMode; },
    getContextState: function () { return ctx ? ctx.state : "none"; },
    decodedCount: function () { return Object.keys(buffers).length; },
    blobCount: function () { return Object.keys(blobUrls).length; },
    isUnlocked: function () { return unlocked; },
    isHtmlUnlocked: function () { return htmlUnlocked; },
    getAudioSessionType: function () {
      try { return global.navigator.audioSession ? global.navigator.audioSession.type : "unsupported"; }
      catch (e) { return "error"; }
    }
  };
})(window);
